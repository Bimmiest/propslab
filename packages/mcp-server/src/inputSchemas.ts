/**
 * The input schemas of the four MCP tools, and the limits they enforce. A
 * limit that a handler also checks is exported from here, so both read one
 * number.
 */
import { z } from 'zod';
import type { ConfInput } from 'propslab-engine';
import { MAX_RESPONSE_BYTES } from './responseBudget';

/** Bounds chosen to comfortably fit real apps while keeping requests sane. */
const MAX_CONF_CHARS = 1_000_000;
const MAX_CONF_LAYERS = 20;

/**
 * Total conf text one call may carry: every layer of props.conf and
 * transforms.conf together. The per-field limits alone admit twenty
 * layers of a million characters for each file — forty million characters —
 * which the worker's heap limit is not sized for (runInWorker.ts sizes it
 * from the sample), and which simulate's worker parses twice (once for the
 * timeout error's regex suspects). Two million is still several times the
 * largest real props.conf + transforms.conf pair, default and local together.
 *
 * Enforced in two places: `confInputSchema` refuses one conf over it during
 * validation, and `confTooLarge` (tools.ts) refuses the two files' sum in the handlers,
 * where the refusal can carry the counts as a structured error, which a
 * schema's validation message cannot.
 */
export const MAX_TOTAL_CONF_CHARS = 2_000_000;

/** Characters of conf text in one input, summed across its layers. */
export function confChars(conf: ConfInput): number {
  return typeof conf === 'string' ? conf.length : conf.reduce((n, l) => n + l.text.length, 0);
}

const confLayerSchema = z.object({
  layer: z.string().max(200).describe('Free-form provenance label, e.g. "default", "local", "myapp/local".'),
  text: z.string().max(MAX_CONF_CHARS).describe('The full text of this conf file.'),
});

const confInputSchema = z
  .union([z.string().max(MAX_CONF_CHARS), z.array(confLayerSchema).max(MAX_CONF_LAYERS)])
  .refine((conf) => confChars(conf) <= MAX_TOTAL_CONF_CHARS, {
    error: `Conf text across all layers must total at most ${MAX_TOTAL_CONF_CHARS} characters`,
  })
  .describe(
    'Either the full text of one flat conf file, or an ordered list of layers ' +
      'LOWEST precedence first (e.g. default/ then local/), each {layer, text}. ' +
      'Layered input adds btool-style provenance to the output: which layer won ' +
      'each attribute, and what it overrode. props_conf and transforms_conf ' +
      `together may total at most ${MAX_TOTAL_CONF_CHARS} characters across all layers.`,
  );

const metadataShape = {
  sourcetype: z
    .string()
    .min(1)
    .max(1024)
    .describe('Event sourcetype — decides which [stanza] entries in props.conf match.'),
  index: z.string().max(1024).default('main'),
  host: z.string().max(1024).default('localhost'),
  source: z
    .string()
    .max(1024)
    .default('/var/log/sample.log')
    .describe('Source path — [source::…] stanzas match against it.'),
};

/** The largest `timeout_ms` a call can ask for. */
export const MAX_TIMEOUT_MS = 30_000;

const timeoutSchema = z
  .number()
  .int()
  .min(100)
  .max(MAX_TIMEOUT_MS)
  .default(5_000)
  .describe(
    'Wall-clock budget in ms for the sandboxed engine run. On expiry the worker ' +
      'thread is hard-terminated and a structured timeout error is returned, saying ' +
      'how far the run got. The budget starts once the sandbox worker has started; ' +
      'its start-up, and time spent queued behind other calls (a few run at once), ' +
      'do not count against it. The largest inputs the limits admit can need more ' +
      'than the default.',
  );

const fileSchema = z.enum(['props.conf', 'transforms.conf']);

export const simulateInputShape = {
  raw: z
    .string()
    .min(1)
    .max(1_000_000)
    .describe('Sample event data to run through the pipeline (one or more raw log lines).'),
  ...metadataShape,
  props_conf: confInputSchema.default(''),
  transforms_conf: confInputSchema.default(''),
  per_event_pipeline: z
    .boolean()
    .default(false)
    .describe(
      'Resolve stanzas per event rather than once for the batch, so metadata ' +
        'rewritten mid-pipeline (e.g. a sourcetype-renaming transform) takes ' +
        'effect for downstream processors.',
    ),
  capture_offsets: z
    .boolean()
    .default(false)
    .describe(
      "Return each event's fieldOffsets: the [start, end) spans in _raw of the values " +
        'positional EXTRACTs captured, per field. Off by default: it costs output size, ' +
        'not matching time, since PCRE2 reports the spans with every match anyway.',
    ),
  include_snapshots: z
    .boolean()
    .default(false)
    .describe('Include before/after _raw snapshots on each trace step (verbose).'),
  max_events: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(20)
    .describe(
      'Most events to return. The whole ' +
        `response is also capped at ${MAX_RESPONSE_BYTES} bytes, and returns fewer ` +
        'events when they would not fit — truncationNote says when either cut applies.',
    ),
  timeout_ms: timeoutSchema,
};

export const validateInputShape = {
  props_conf: confInputSchema.default(''),
  transforms_conf: confInputSchema.default(''),
  timeout_ms: timeoutSchema,
};

export const explainInputShape = {
  file: fileSchema.default('props.conf').describe('Which conf file the input text is.'),
  conf: confInputSchema,
  sourcetype: z
    .string()
    .min(1)
    .max(1024)
    .optional()
    .describe(
      'props.conf only: also resolve which stanzas match an event with this ' +
        'sourcetype and return the effective merged directive set for it. With ' +
        'file=transforms.conf the call is refused.',
    ),
  index: z.string().max(1024).default('main'),
  host: z.string().max(1024).default('localhost'),
  source: z.string().max(1024).default('/var/log/sample.log'),
  timeout_ms: timeoutSchema,
};

export const lookupInputShape = {
  key: z
    .string()
    .max(200)
    .optional()
    .describe(
      'Directive key, e.g. "LINE_BREAKER" or a class-based key like "EXTRACT-foo". ' +
        'Omit to list every known directive instead.',
    ),
  file: fileSchema.optional().describe('Restrict the lookup to one conf file; omitted = search both.'),
};

/**
 * The argument an unknown one most likely meant: one that contains it or that
 * it contains (`props` for `props_conf`), or one within two edits
 * (`sourcetyp`), ignoring case; the fewest edits wins. Null when none is
 * close. Exported for tests.
 */
export function closestArgument(unknown: string, known: readonly string[]): string | null {
  const lower = unknown.toLowerCase();
  let best: { key: string; distance: number } | null = null;
  for (const key of known) {
    const candidate = key.toLowerCase();
    const distance = editDistance(lower, candidate);
    const contains = lower.length >= 3 && (candidate.includes(lower) || lower.includes(candidate));
    if ((contains || distance <= 2) && (best === null || distance < best.distance)) best = { key, distance };
  }
  return best?.key ?? null;
}

/** Levenshtein distance; `strictInput` cuts the names it compares, so the full table is cheap. */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * Unknown arguments that a refusal names, and the characters it reads and
 * shows of each. The refusal is built on the server's own thread, and the
 * message limit lets one call carry several hundred thousand names: without
 * these it took 15 s and answered with more than `MAX_RESPONSE_BYTES` (#1033).
 */
export const MAX_NAMED_ARGUMENTS = 10;
export const MAX_ARGUMENT_NAME_CHARS = 64;

/** One unknown argument as the refusal shows it, with what it may have meant. */
function describeUnknown(key: string, known: readonly string[]): string {
  const name = key.slice(0, MAX_ARGUMENT_NAME_CHARS);
  const shown = name.length < key.length ? `\`${name}…\`` : `\`${name}\``;
  const meant = closestArgument(name, known);
  return meant === null ? shown : `${shown} (did you mean \`${meant}\`?)`;
}

/**
 * A tool's input as a strict object. A plain zod object drops a key it does
 * not know, so a misspelled `props` for `props_conf` ran on the empty default
 * and looked like a correct answer (#884). Strict, the SDK refuses the call
 * with this message, and the advertised JSON Schema says
 * `additionalProperties: false`.
 */
function strictInput<Shape extends z.ZodRawShape>(shape: Shape) {
  const known = Object.keys(shape);
  return z.strictObject(shape, {
    error: (issue) => {
      if (issue.code !== 'unrecognized_keys') return undefined;
      const named = issue.keys.slice(0, MAX_NAMED_ARGUMENTS).map((key) => describeUnknown(key, known));
      const more = issue.keys.length - named.length;
      const noun = issue.keys.length === 1 ? 'argument' : 'arguments';
      const rest = more > 0 ? ` and ${more} more` : '';
      return `unknown ${noun} ${named.join(', ')}${rest}. This tool takes: ${known.join(', ')}.`;
    },
  });
}

export const simulateInputSchema = strictInput(simulateInputShape);
export const validateInputSchema = strictInput(validateInputShape);
export const explainInputSchema = strictInput(explainInputShape);
export const lookupInputSchema = strictInput(lookupInputShape);
