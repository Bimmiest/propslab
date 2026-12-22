import { METADATA_FIELD_NAMES, getMetadataField } from 'propslab-engine';
import { fieldsWritten, type TraceStep, type ViewEvent } from '../../../../utils/viewResult';
import { fieldCollator, type FieldStats } from '../../../../utils/fieldStats';
import type { WindowSegment } from '../../../../hooks/useWindowedRows';
import type { PhaseFilter, SortDir, SortKey } from './data';

/** The source a default field (host, source, sourcetype, index) is credited to. */
export const METADATA_SOURCE = 'metadata';

/** One field, summarised across every event that has it. */
export interface AggregatedField {
  name: string;
  values: Set<string>;
  count: number;
  sources: Set<string>;
  phases: Set<'index-time' | 'search-time'>;
  aliases: string[];
  /** Steps that rewrote _raw and changed this field's extracted value. */
  maskedBy: Set<string>;
}

/** A table row: a field, placed in the dotted-name tree. */
export type FieldRow = AggregatedField & { isParent: boolean; depth: number; parentName: string | null };

/**
 * Alias mapping (target → source), read as data off the FIELDALIAS steps
 * rather than parsed out of `trace.description`, which is display text.
 */
export function buildAliasMap(events: readonly ViewEvent[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const event of events) {
    for (const trace of event.processingTrace) {
      for (const { target, source } of trace.fieldAliases ?? []) {
        map.set(target, source);
      }
    }
  }
  return map;
}

/** One (field, step) pair of a trace: the step added the field, or devalued it. */
interface Credit {
  name: string;
  step: TraceStep;
  masked: boolean;
}

function creditsOf(trace: readonly TraceStep[]): Credit[] {
  const credits: Credit[] = [];
  for (const step of trace) {
    for (const name of fieldsWritten(step)) credits.push({ name, step, masked: false });
    // The field extracts fine but an index-time rewrite destroyed its
    // value. Without this the row looks like a working extraction, and a
    // blank-looking value reads as "the extraction is wrong".
    if (step.phase === 'search-time') continue;
    for (const name of step.fieldsModified ?? []) credits.push({ name, step, masked: true });
  }
  return credits;
}

/**
 * Name each alias on the row of its source. The alias keeps a row of its own
 * when the source has none, or when something else gives it a value too, as
 * an EVAL of the same name does: folded, that value would be on no row (#1034).
 */
function foldAliases(
  fields: Map<string, AggregatedField>,
  aliasMap: Map<string, string>,
  ownSource: ReadonlySet<string>,
): void {
  for (const [target, source] of aliasMap) {
    const sourceEntry = fields.get(source);
    if (!sourceEntry) continue;
    if (!sourceEntry.aliases.includes(target)) sourceEntry.aliases.push(target);
    if (!ownSource.has(target) && fields.get(target)?.aliases.length === 0) fields.delete(target);
  }
}

/**
 * Every field, summarised across `events`. `stats`, the run's field
 * statistics, supplies the rows and their counts when it covers these events.
 *
 * A step credits a field only in an event that has it. Events that share a
 * trace share its array (see `toViewResult`), so each trace's credits are
 * given once, by the first event that has the field, and later events with
 * that trace check only the credits still outstanding — usually none — rather
 * than walking the whole trace again.
 */
export function aggregateFields(
  events: readonly ViewEvent[],
  aliasMap: Map<string, string>,
  stats?: FieldStats,
): AggregatedField[] {
  const fields = new Map<string, AggregatedField>();
  const counted = stats !== undefined && stats.eventCount === events.length;
  const entryFor = (key: string): AggregatedField => {
    let entry = fields.get(key);
    if (!entry) {
      const count = counted ? (stats.counts.get(key) ?? 0) : 0;
      entry = {
        name: key,
        values: new Set(),
        count,
        sources: new Set(),
        phases: new Set(),
        aliases: [],
        maskedBy: new Set(),
      };
      fields.set(key, entry);
    }
    return entry;
  };
  if (counted) for (const name of stats.names) entryFor(name);
  /** Fields that something other than a FIELDALIAS gave a value. */
  const ownSource = new Set<string>();

  const outstanding = new Map<readonly TraceStep[], Credit[]>();
  for (const event of events) {
    for (const [key, value] of Object.entries(event.fields)) {
      const entry = entryFor(key);
      if (!counted) entry.count++;
      if (Array.isArray(value)) for (const v of value) entry.values.add(v);
      else entry.values.add(value);
    }

    const trace = event.processingTrace;
    const credits = outstanding.get(trace) ?? creditsOf(trace);
    if (credits.length === 0) continue;
    const left: Credit[] = [];
    for (const credit of credits) {
      if (!Object.hasOwn(event.fields, credit.name)) {
        left.push(credit);
        continue;
      }
      const entry = entryFor(credit.name);
      if (credit.masked) {
        entry.maskedBy.add(credit.step.processor);
      } else {
        entry.sources.add(credit.step.processor);
        entry.phases.add(credit.step.phase);
        if (!credit.step.fieldAliases?.some((alias) => alias.target === credit.name)) ownSource.add(credit.name);
      }
    }
    outstanding.set(trace, left);
  }

  // The default fields, from each event's metadata, as Splunk lists them. An
  // extracted field of the same name wins, as it does in getMetadataField. A
  // pass of its own, after the extracted fields, so the rows keep one order
  // whether or not `stats` supplied them.
  for (const event of events) {
    for (const name of METADATA_FIELD_NAMES) {
      const value = getMetadataField(event, name);
      if (!value || Object.hasOwn(event.fields, name)) continue;
      const entry = entryFor(name);
      entry.count++;
      entry.values.add(value);
      entry.sources.add(METADATA_SOURCE);
      entry.phases.add('index-time');
      ownSource.add(name);
    }
  }

  foldAliases(fields, aliasMap, ownSource);

  return Array.from(fields.values());
}

/** The first distinct value, without copying the whole set. */
const firstValue = (f: AggregatedField): string => f.values.values().next().value ?? '';

/** Sort comparator based on current sort settings. */
export function fieldComparator(
  sortKey: SortKey,
  sortDir: SortDir,
): (a: AggregatedField, b: AggregatedField) => number {
  const dir = sortDir === 'asc' ? 1 : -1;
  return (a, b) => {
    switch (sortKey) {
      case 'name':
        return dir * fieldCollator.compare(a.name, b.name);
      case 'count':
        return dir * (a.count - b.count);
      case 'distinct':
        return dir * (a.values.size - b.values.size);
      case 'source': {
        const aS = Array.from(a.sources).join(',');
        const bS = Array.from(b.sources).join(',');
        return dir * fieldCollator.compare(aS, bS);
      }
      case 'aliases':
        return dir * (a.aliases.length - b.aliases.length);
      case 'values':
        return dir * fieldCollator.compare(firstValue(a), firstValue(b));
      default:
        return 0;
    }
  };
}

/** Every field that has at least one child (another field prefixed with "field."). */
export function findParentFields(allNames: Set<string>): Set<string> {
  const parentFields = new Set<string>();
  for (const name of allNames) {
    // Walk up all ancestor prefixes, e.g. "a.b.c" checks "a.b" then "a"
    const parts = name.split('.');
    for (let i = 1; i < parts.length; i++) {
      const ancestor = parts.slice(0, i).join('.');
      if (allNames.has(ancestor)) {
        parentFields.add(ancestor);
      }
    }
  }
  return parentFields;
}

/** The nearest ancestor of `name` that exists as a field, or null. */
export function immediateParent(name: string, allNames: Set<string>): string | null {
  const lastDot = name.lastIndexOf('.');
  if (lastDot === -1) return null;
  const candidate = name.substring(0, lastDot);
  // Walk up until we find an ancestor that exists as a field
  if (allNames.has(candidate)) return candidate;
  // If intermediate doesn't exist as a field, try higher ancestors
  return immediateParent(candidate, allNames);
}

/**
 * Arrange fields as a tree by dotted name, flattened with each child after its
 * parent. Top-level rows sort by the chosen key; children always sort by name
 * within their parent.
 */
export function nestFields(
  entries: AggregatedField[],
  compare: (a: AggregatedField, b: AggregatedField) => number,
): FieldRow[] {
  const allNames = new Set(entries.map((e) => e.name));
  const parentFields = findParentFields(allNames);

  // Separate into top-level (no dot, or no existing parent field) and children
  const topLevel: AggregatedField[] = [];
  const childrenByParent = new Map<string, AggregatedField[]>();
  for (const entry of entries) {
    const immParent = immediateParent(entry.name, allNames);
    if (immParent === null) {
      topLevel.push(entry);
    } else {
      const siblings = childrenByParent.get(immParent) ?? [];
      siblings.push(entry);
      childrenByParent.set(immParent, siblings);
    }
  }

  topLevel.sort(compare);
  for (const children of childrenByParent.values()) {
    children.sort((a, b) => fieldCollator.compare(a.name, b.name));
  }

  // Flatten tree: recursively insert children after their parent
  const result: FieldRow[] = [];
  const insertWithChildren = (entry: AggregatedField, depth: number, parentName: string | null) => {
    result.push({ ...entry, isParent: parentFields.has(entry.name), depth, parentName });
    for (const child of childrenByParent.get(entry.name) ?? []) {
      insertWithChildren(child, depth + 1, entry.name);
    }
  };
  for (const entry of topLevel) {
    insertWithChildren(entry, 0, null);
  }
  return result;
}

/** The search, phase filter and sort that choose and order the table's rows. */
export interface BuildFieldRowsOptions {
  /** Matched against each field's name and aliases, case-insensitively. Empty keeps every field. */
  search: string;
  phaseFilter: PhaseFilter;
  sortKey: SortKey;
  sortDir: SortDir;
}

/** The rows the table shows for a search, phase filter and sort. */
export function buildFieldRows(
  aggregated: AggregatedField[],
  { search, phaseFilter, sortKey, sortDir }: BuildFieldRowsOptions,
): FieldRow[] {
  // Filtered into a new array; the aggregated entries themselves are shared
  // with later passes and never mutated here.
  let entries = aggregated;
  if (search) {
    const lower = search.toLowerCase();
    entries = entries.filter(
      (f) => f.name.toLowerCase().includes(lower) || f.aliases.some((a) => a.toLowerCase().includes(lower)),
    );
  }
  if (phaseFilter !== 'all') {
    entries = entries.filter((f) => f.phases.has(phaseFilter));
  }
  return nestFields(entries, fieldComparator(sortKey, sortDir));
}

/**
 * Row ids, so a parent's toggle can name the child rows it shows and hides
 * in `aria-controls`. By position rather than by name: a field name
 * may hold spaces, which would split an id reference list.
 */
export function buildRowIds(
  rows: FieldRow[],
  prefix: string,
): { rowIds: Map<string, string>; childRowIds: Map<string, string[]> } {
  const ids = new Map<string, string>();
  rows.forEach((f, i) => ids.set(f.name, `${prefix}-row-${i}`));
  const children = new Map<string, string[]>();
  for (const f of rows) {
    if (f.parentName === null) continue;
    const list = children.get(f.parentName) ?? [];
    list.push(ids.get(f.name) ?? '');
    children.set(f.parentName, list);
  }
  return { rowIds: ids, childRowIds: children };
}

/** Each parent's number of immediate children, for the collapsed "(n)" badge. */
export function countChildren(rows: FieldRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const f of rows) {
    if (f.parentName !== null) counts.set(f.parentName, (counts.get(f.parentName) ?? 0) + 1);
  }
  return counts;
}

/**
 * Ids of the rows a windowed table renders (#454): with only the rows near
 * the viewport in the DOM, a toggle's `aria-controls` may name only these.
 */
export function renderedRowIds(segments: WindowSegment[], rows: FieldRow[], rowIds: Map<string, string>): Set<string> {
  const ids = new Set<string>();
  for (const seg of segments) {
    const name = seg.kind === 'row' ? rows[seg.index]?.name : undefined;
    const id = name === undefined ? undefined : rowIds.get(name);
    if (id) ids.add(id);
  }
  return ids;
}

/**
 * A parent's `aria-controls`: its child rows that are rendered, or nothing
 * while collapsed (the child rows are not rendered at all then).
 */
export function controlledRowIds(
  childIds: string[] | undefined,
  collapsed: boolean,
  rendered: Set<string>,
): string | undefined {
  if (collapsed) return undefined;
  return childIds?.filter((id) => rendered.has(id)).join(' ') || undefined;
}

/**
 * How many fields are of each kind, for the count above the Fields table.
 * Each field counts once, so the kinds add up to `total`: a default field
 * (host, source, sourcetype, index) when metadata is its only source, else
 * an index-time field when any index-time step made it, else a search-time
 * field, else a field that no step is credited with (`noPhase`).
 */
export interface FieldKinds {
  total: number;
  default: number;
  indexTime: number;
  searchTime: number;
  noPhase: number;
}

export function countFieldKinds(aggregated: readonly AggregatedField[]): FieldKinds {
  const kinds: FieldKinds = { total: aggregated.length, default: 0, indexTime: 0, searchTime: 0, noPhase: 0 };
  for (const f of aggregated) {
    if (f.sources.size === 1 && f.sources.has(METADATA_SOURCE)) kinds.default++;
    else if (f.phases.has('index-time')) kinds.indexTime++;
    else if (f.phases.has('search-time')) kinds.searchTime++;
    else kinds.noPhase++;
  }
  return kinds;
}

/** "33 fields (4 default, 7 index-time, 22 search-time)", or "5 of 33 fields (...)" when a filter leaves `shown` rows. */
export function fieldCountLabel(shown: number, kinds: FieldKinds): string {
  const noun = `field${kinds.total === 1 ? '' : 's'}`;
  const head = shown === kinds.total ? `${kinds.total} ${noun}` : `${shown} of ${kinds.total} ${noun}`;
  const parts = [
    [kinds.default, 'default'],
    [kinds.indexTime, 'index-time'],
    [kinds.searchTime, 'search-time'],
    [kinds.noPhase, 'no phase'],
  ]
    .filter(([n]) => n !== 0)
    .map(([n, name]) => `${n} ${name}`);
  return parts.length === 0 ? head : `${head} (${parts.join(', ')})`;
}
