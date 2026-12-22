import { describe, it, expect } from 'vitest';
import type { ProcessingStep, SplunkEvent } from 'propslab-engine';
import {
  aggregateFields,
  buildAliasMap,
  buildFieldRows,
  buildRowIds,
  countFieldKinds,
  fieldCountLabel,
  controlledRowIds,
  countChildren,
  fieldComparator,
  findParentFields,
  immediateParent,
  nestFields,
  renderedRowIds,
  METADATA_SOURCE,
  type AggregatedField,
} from '../fieldRows';
import { makeEvent } from '../../../../../test/makeEvent';
import { toViewResult } from '../../../../../utils/viewResult';

function eventWith(fields: SplunkEvent['fields'], processingTrace: ProcessingStep[] = []): SplunkEvent {
  return makeEvent('', { fields, processingTrace });
}

function field(name: string, over: Partial<AggregatedField> = {}): AggregatedField {
  return {
    name,
    values: new Set(),
    count: 0,
    sources: new Set(),
    phases: new Set(),
    aliases: [],
    maskedBy: new Set(),
    ...over,
  };
}

describe('aggregateFields', () => {
  const events = [
    eventWith({ a: '1', b: ['x', 'y'], al: '1' }, [
      { processor: 'EXTRACT-a', phase: 'search-time', description: '', fieldsAdded: ['a', 'not_on_event'] },
      { processor: 'INDEXED_EXTRACTIONS', phase: 'index-time', description: '', fieldsAdded: ['b'] },
      { processor: 'SEDCMD-mask', phase: 'index-time', description: '', fieldsModified: ['a'] },
      {
        processor: 'FIELDALIAS-x',
        phase: 'search-time',
        description: '',
        fieldsAdded: ['al'],
        fieldAliases: [{ source: 'a', target: 'al' }],
      },
    ]),
    eventWith({ a: '1', b: 'z' }, [
      { processor: 'EXTRACT-b', phase: 'search-time', description: '', fieldsAdded: ['b'] },
    ]),
  ];
  const byName = new Map(aggregateFields(events, buildAliasMap(events)).map((f) => [f.name, f]));

  it('counts the events that have each field and collects its distinct values, multivalues spread', () => {
    expect(byName.get('a')).toMatchObject({ count: 2, values: new Set(['1']) });
    expect(byName.get('b')).toMatchObject({ count: 2, values: new Set(['x', 'y', 'z']) });
  });

  it('records which steps added a field, and in which phases, only for events that have it', () => {
    expect(byName.get('b')).toMatchObject({
      sources: new Set(['INDEXED_EXTRACTIONS', 'EXTRACT-b']),
      phases: new Set(['index-time', 'search-time']),
    });
    expect(byName.has('not_on_event')).toBe(false);
  });

  it('marks a field an index-time rewrite changed as masked by that step', () => {
    expect(byName.get('a')!.maskedBy).toEqual(new Set(['SEDCMD-mask']));
    expect(byName.get('b')!.maskedBy.size).toBe(0);
  });

  // #900: a search-time step that wrote over a field is where its value comes from.
  it('credits a field a search-time step wrote over as a source, not as masked', () => {
    const evs = [
      eventWith({ action: 'allowed' }, [
        { processor: 'REPORT-pan', phase: 'search-time', description: '', fieldsAdded: ['action'] },
        { processor: 'EVAL', phase: 'search-time', description: '', fieldsAdded: [], fieldsModified: ['action'] },
      ]),
    ];
    const [action] = aggregateFields(evs, new Map());
    expect(action?.sources).toEqual(new Set(['REPORT-pan', 'EVAL']));
    expect(action?.maskedBy.size).toBe(0);
  });

  it('folds an alias into its source field rather than giving it a row', () => {
    expect(buildAliasMap(events)).toEqual(new Map([['al', 'a']]));
    expect(byName.get('a')!.aliases).toEqual(['al']);
    expect(byName.has('al')).toBe(false);
  });

  const alias = (source: string, target: string): ProcessingStep => ({
    processor: `FIELDALIAS-${target}`,
    phase: 'search-time',
    description: '',
    fieldsAdded: [target],
    fieldAliases: [{ source, target }],
  });
  const rowsOf = (...evs: SplunkEvent[]) => new Map(aggregateFields(evs, buildAliasMap(evs)).map((f) => [f.name, f]));

  it('keeps the row of an alias target that another step also sets (#1034)', () => {
    const rows = rowsOf(
      eventWith({ username: 'ADMIN', user: 'admin' }, [
        { processor: 'EXTRACT-u', phase: 'search-time', description: '', fieldsAdded: ['username'] },
        alias('username', 'user'),
        { processor: 'EVAL', phase: 'search-time', description: '', fieldsAdded: [], fieldsModified: ['user'] },
      ]),
    );
    expect(rows.get('user')).toMatchObject({
      values: new Set(['admin']),
      sources: new Set(['FIELDALIAS-user', 'EVAL']),
    });
    expect(rows.get('username')?.aliases).toEqual(['user']);
  });

  it('keeps the row of an alias target that another event extracts (#1034)', () => {
    const rows = rowsOf(
      eventWith({ username: 'a', user: 'a' }, [
        { processor: 'EXTRACT-u', phase: 'search-time', description: '', fieldsAdded: ['username'] },
        alias('username', 'user'),
      ]),
      eventWith({ user: 'b' }, [
        { processor: 'EXTRACT-v', phase: 'search-time', description: '', fieldsAdded: ['user'] },
      ]),
    );
    expect(rows.get('user')).toMatchObject({ count: 2, values: new Set(['a', 'b']) });
  });

  it('keeps the row of an alias whose source has no row (#1034)', () => {
    const rows = rowsOf(eventWith({ user: 'a' }, [alias('gone', 'user')]));
    expect(rows.get('user')?.sources).toEqual(new Set(['FIELDALIAS-user']));
  });

  it('keeps an alias that is itself the source of an alias (#1034)', () => {
    const steps = [
      { processor: 'EXTRACT-a', phase: 'search-time' as const, description: '', fieldsAdded: ['a'] },
      alias('b', 'c'),
      alias('a', 'b'),
    ];
    const rows = rowsOf(eventWith({ a: '1', b: '1', c: '1' }, steps));
    expect(rows.get('b')?.aliases).toEqual(['c']);
  });
});

describe('aggregateFields — default fields (#741)', () => {
  const meta = (host: string, sourcetype = 'st') => ({ index: 'main', host, source: '', sourcetype });
  const events = [
    makeEvent('', { metadata: meta('web01') }),
    makeEvent('', { fields: { host: 'from_raw' }, metadata: meta('web02') }),
    makeEvent('', {
      metadata: meta('web01'),
      processingTrace: [
        {
          processor: 'FIELDALIAS-dvc',
          phase: 'search-time',
          description: '',
          fieldsAdded: ['dvc'],
          fieldAliases: [{ source: 'host', target: 'dvc' }],
        },
      ],
      fields: { dvc: 'web01' },
    }),
  ];
  const byName = new Map(aggregateFields(events, buildAliasMap(events)).map((f) => [f.name, f]));

  it('gives each metadata value a row, credited to the metadata at index time', () => {
    expect(byName.get('sourcetype')).toMatchObject({
      count: 3,
      values: new Set(['st']),
      sources: new Set([METADATA_SOURCE]),
      phases: new Set(['index-time']),
    });
    expect(byName.get('index')?.count).toBe(3);
  });

  it('lists the sourcetype an event is searched as after a rename (#757)', () => {
    const renamed = [makeEvent('', { metadata: meta('web01', 'orig'), renamedSourcetype: 'new' })];
    expect(aggregateFields(renamed, new Map()).find((f) => f.name === 'sourcetype')?.values).toEqual(new Set(['new']));
  });

  it('gives an empty metadata value no row', () => {
    expect(byName.has('source')).toBe(false);
  });

  it('lets an extracted field of the same name win in its event', () => {
    expect(byName.get('host')).toMatchObject({ count: 3, values: new Set(['from_raw', 'web01']) });
  });

  it('folds an alias of a default field into its row, rather than dropping it', () => {
    expect(byName.get('host')?.aliases).toEqual(['dvc']);
    expect(byName.has('dvc')).toBe(false);
  });

  it("gives the same rows with the run's statistics as without", () => {
    const view = toViewResult({ events, originalRaw: '', eventCount: 3, processingSteps: [], inputMetadata: meta('') });
    const rows = (stats?: typeof view.fieldStats) =>
      aggregateFields(view.events, buildAliasMap(view.events), stats).map((f) => [f.name, f.count, [...f.values]]);
    expect(rows(view.fieldStats)).toEqual(rows());
  });
});

// The run's statistics supply the rows and counts (#496), and events that share
// a trace array are credited once; neither may change what the table shows.
describe("aggregateFields with the run's statistics", () => {
  const extract = [{ processor: 'EXTRACT-a', phase: 'search-time' as const, description: '', fieldsAdded: ['a', 'b'] }];
  const kv = [
    {
      processor: 'KV_MODE',
      phase: 'search-time' as const,
      description: '',
      fieldsAdded: ['b', 'c'],
      fieldsModified: ['a'],
    },
  ];
  const raw = [
    eventWith({ a: '1' }, extract),
    eventWith({ a: '2', b: 'x' }, extract),
    eventWith({ c: '3', a: '1' }, kv),
    eventWith({ b: 'y' }, extract),
  ];
  const view = toViewResult({
    events: raw,
    originalRaw: '',
    eventCount: raw.length,
    processingSteps: [],
    inputMetadata: raw[0]!.metadata,
  });
  const plain = (fields: AggregatedField[]) =>
    fields.map((f) => ({
      ...f,
      values: [...f.values],
      sources: [...f.sources],
      phases: [...f.phases],
      maskedBy: [...f.maskedBy],
    }));

  it('shares trace arrays between events with the same steps, which is what the crediting relies on', () => {
    expect(view.events[0]!.processingTrace).toBe(view.events[1]!.processingTrace);
  });

  it('gives the same rows, in the same order, as a walk of the events', () => {
    const aliases = buildAliasMap(view.events);
    const walked = aggregateFields(view.events, aliases);
    expect(plain(aggregateFields(view.events, aliases, view.fieldStats))).toEqual(plain(walked));
    expect(plain(walked).find((f) => f.name === 'b')).toMatchObject({ count: 2, sources: ['EXTRACT-a'] });
    // A search-time step that modified `a` wrote over it: a source, not a mask (#900).
    expect(plain(walked).find((f) => f.name === 'a')).toMatchObject({
      count: 3,
      sources: ['EXTRACT-a', 'KV_MODE'],
      maskedBy: [],
    });
  });

  it("credits a trace's step to a field in a later event when the first event lacked it", () => {
    // `b` is not on the first EXTRACT-a event, only on later ones; KV_MODE's
    // step lists `b` too, but the one event it ran on has none.
    const b = aggregateFields(view.events, new Map()).find((f) => f.name === 'b');
    expect(b?.sources).toEqual(new Set(['EXTRACT-a']));
    expect(b?.phases).toEqual(new Set(['search-time']));
  });

  it('ignores statistics taken over other events', () => {
    const fewer = view.events.slice(0, 2);
    const rows = aggregateFields(fewer, new Map(), view.fieldStats);
    expect(rows.find((f) => f.name === 'a')?.count).toBe(2);
    expect(rows.some((f) => f.name === 'c')).toBe(false);
  });
});

describe('fieldComparator', () => {
  const a = field('a', { count: 3, values: new Set(['q', 'r']), sources: new Set(['Z']), aliases: ['x'] });
  const b = field('b', { count: 1, values: new Set(['p']), sources: new Set(['Y']), aliases: [] });
  const order = (key: Parameters<typeof fieldComparator>[0], dir: 'asc' | 'desc') =>
    [b, a]
      .sort(fieldComparator(key, dir))
      .map((f) => f.name)
      .join('');

  it.each([
    ['name', 'ab'],
    ['count', 'ba'],
    ['distinct', 'ba'],
    ['source', 'ba'],
    ['aliases', 'ba'],
    ['values', 'ba'],
  ] as const)('orders by %s, ascending and descending', (key, asc) => {
    expect(order(key, 'asc')).toBe(asc);
    expect(order(key, 'desc')).toBe(Array.from(asc).reverse().join(''));
  });
});

describe('the dotted-name tree', () => {
  const names = new Set(['a', 'a.b', 'a.b.c', 'x.y.z', 'x']);

  it('finds every field that has a descendant', () => {
    expect(findParentFields(names)).toEqual(new Set(['a', 'a.b', 'x']));
  });

  it('finds the nearest existing ancestor, skipping missing intermediates', () => {
    expect(immediateParent('a.b.c', names)).toBe('a.b');
    expect(immediateParent('x.y.z', names)).toBe('x');
    expect(immediateParent('a', names)).toBeNull();
    expect(immediateParent('q.r', names)).toBeNull();
  });

  it('places each child after its parent, sorting only the top level by the chosen key', () => {
    const entries = [field('z', { count: 1 }), field('a.c'), field('a', { count: 5 }), field('a.b'), field('a.b.d')];
    const rows = nestFields(entries, fieldComparator('count', 'desc'));
    expect(rows.map((r) => [r.name, r.depth, r.parentName, r.isParent])).toEqual([
      ['a', 0, null, true],
      ['a.b', 1, 'a', true],
      ['a.b.d', 2, 'a.b', false],
      ['a.c', 1, 'a', false],
      ['z', 0, null, false],
    ]);
    expect(countChildren(rows)).toEqual(
      new Map([
        ['a', 2],
        ['a.b', 1],
      ]),
    );
  });
});

describe('buildFieldRows', () => {
  const aggregated = [
    field('host', { phases: new Set(['index-time']) }),
    field('user', { phases: new Set(['search-time']), aliases: ['Account'] }),
  ];
  const names = (search: string, phase: 'all' | 'index-time' | 'search-time') =>
    buildFieldRows(aggregated, { search, phaseFilter: phase, sortKey: 'name', sortDir: 'asc' }).map((r) => r.name);

  it('filters by name or alias, case-insensitively', () => {
    expect(names('HOS', 'all')).toEqual(['host']);
    expect(names('account', 'all')).toEqual(['user']);
  });

  it('filters by phase', () => {
    expect(names('', 'search-time')).toEqual(['user']);
    expect(names('', 'all')).toEqual(['host', 'user']);
  });
});

describe('buildRowIds', () => {
  it("ids rows by position, and lists each parent's child rows", () => {
    const rows = nestFields([field('a'), field('a b.c'), field('a b')], fieldComparator('name', 'asc'));
    const { rowIds, childRowIds } = buildRowIds(rows, 'p');
    expect([...rowIds]).toEqual([
      ['a', 'p-row-0'],
      ['a b', 'p-row-1'],
      ['a b.c', 'p-row-2'],
    ]);
    expect(childRowIds).toEqual(new Map([['a b', ['p-row-2']]]));
  });
});

describe('the rows a windowed table renders (#454)', () => {
  const rows = nestFields([field('a'), field('a.x'), field('a.y'), field('b')], fieldComparator('name', 'asc'));
  const { rowIds, childRowIds } = buildRowIds(rows, 'p');

  it('collects the ids of the rendered rows, skipping spacers and indices past the end', () => {
    const rendered = renderedRowIds(
      [
        { kind: 'row', index: 0 },
        { kind: 'spacer', key: 'before', height: 20 },
        { kind: 'row', index: 2 },
        { kind: 'row', index: 9 },
      ],
      rows,
      rowIds,
    );
    expect(rendered).toEqual(new Set(['p-row-0', 'p-row-2']));
  });

  it('names only the rendered children in aria-controls, and none while collapsed', () => {
    const children = childRowIds.get('a');
    expect(children).toEqual(['p-row-1', 'p-row-2']);
    expect(controlledRowIds(children, false, new Set(['p-row-1', 'p-row-2']))).toBe('p-row-1 p-row-2');
    expect(controlledRowIds(children, false, new Set(['p-row-2']))).toBe('p-row-2');
    expect(controlledRowIds(children, false, new Set())).toBeUndefined();
    expect(controlledRowIds(children, true, new Set(['p-row-1']))).toBeUndefined();
    expect(controlledRowIds(undefined, false, new Set(['p-row-1']))).toBeUndefined();
  });
});

describe('fieldComparator — sample values (#496)', () => {
  it('orders by the first distinct value, and treats no values as empty', () => {
    const none = field('none');
    const late = field('late', { values: new Set(['b', 'a']) });
    const early = field('early', { values: new Set(['a', 'z']) });
    expect([late, none, early].sort(fieldComparator('values', 'asc')).map((f) => f.name)).toEqual([
      'none',
      'early',
      'late',
    ]);
  });
});

describe('countFieldKinds and fieldCountLabel (#894)', () => {
  const rows = [
    field('host', { sources: new Set([METADATA_SOURCE]), phases: new Set(['index-time']) }),
    field('sourcetype', { sources: new Set([METADATA_SOURCE]), phases: new Set(['index-time']) }),
    field('idx', { sources: new Set(['INDEXED_EXTRACTIONS']), phases: new Set(['index-time']) }),
    // Made by both phases: counted once, as index-time.
    field('both', { sources: new Set(['a', 'b']), phases: new Set(['index-time', 'search-time']) }),
    field('s1', { sources: new Set(['EXTRACT-x']), phases: new Set(['search-time']) }),
    field('s2', { sources: new Set(['EVAL']), phases: new Set(['search-time']) }),
    field('s3', { sources: new Set(['EVAL']), phases: new Set(['search-time']) }),
    // Extracted in some events and default in others: not a default field.
    field('mixed', { sources: new Set([METADATA_SOURCE, 'EXTRACT-y']), phases: new Set(['search-time']) }),
    field('bare'),
  ];

  it('puts each field in one kind, so the kinds add up to the total', () => {
    const kinds = countFieldKinds(rows);
    expect(kinds).toEqual({ total: 9, default: 2, indexTime: 2, searchTime: 4, noPhase: 1 });
    expect(kinds.default + kinds.indexTime + kinds.searchTime + kinds.noPhase).toBe(kinds.total);
  });

  it('counts nothing for no fields', () => {
    expect(countFieldKinds([])).toEqual({ total: 0, default: 0, indexTime: 0, searchTime: 0, noPhase: 0 });
  });

  it('names the split, leaves out a kind with none, and gives the plural', () => {
    expect(fieldCountLabel(9, countFieldKinds(rows))).toBe(
      '9 fields (2 default, 2 index-time, 4 search-time, 1 no phase)',
    );
    expect(fieldCountLabel(2, countFieldKinds(rows.slice(4, 6)))).toBe('2 fields (2 search-time)');
    expect(fieldCountLabel(1, countFieldKinds(rows.slice(2, 3)))).toBe('1 field (1 index-time)');
    expect(fieldCountLabel(0, countFieldKinds([]))).toBe('0 fields');
  });

  it('says how many a filter leaves, of all', () => {
    expect(fieldCountLabel(3, countFieldKinds(rows.slice(4, 7)))).toBe('3 fields (3 search-time)');
    expect(fieldCountLabel(1, countFieldKinds(rows.slice(4, 7)))).toBe('1 of 3 fields (3 search-time)');
  });
});
