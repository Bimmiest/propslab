/**
 * The four MCP tools, each a thin wrapper over existing engine
 * exports. Handlers are exported separately from `registerTools` so tests can
 * call them without a transport.
 */
import type { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  getCanonicalDirectiveKey,
  getClassBasedDirectiveBase,
  getDirectiveInfo,
  getDirectivesForFile,
  type ConfInput,
  type EventMetadata,
} from 'propslab-engine';
import type { ExplainResponse, SimulateResponse, ValidateResponse } from './protocol';
import { runInWorker, type RunInWorkerOptions } from './runInWorker';
import {
  confChars,
  explainInputSchema,
  lookupInputSchema,
  MAX_TOTAL_CONF_CHARS,
  simulateInputSchema,
  validateInputSchema,
} from './inputSchemas';
import { explainOutputShape, lookupOutputShape, simulateOutputShape, validateOutputShape } from './outputSchemas';
import { progressNotifier, type ToolExtra } from './progressNotifications';
import { json, type ToolText } from './toolResult';
import { workerFailure } from './workerFailure';

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * The structured refusal for conf text over `MAX_TOTAL_CONF_CHARS`, or null
 * when it fits. Checked before a worker slot is taken, so an oversized call
 * neither queues nor reaches a worker.
 */
function confTooLarge(...confs: ConfInput[]): ToolText | null {
  const total = confs.reduce((n, c) => n + confChars(c), 0);
  if (total <= MAX_TOTAL_CONF_CHARS) return null;
  return json(
    {
      error: 'input_too_large',
      conf_chars: total,
      max_conf_chars: MAX_TOTAL_CONF_CHARS,
      message:
        `The conf text totals ${total} characters across all layers and files; ` +
        `the limit is ${MAX_TOTAL_CONF_CHARS}.`,
      guidance:
        'Send only the stanzas that matter for this question — the ones matching the ' +
        'sourcetype/source/host under test, and the transforms they reference.',
    },
    true,
  );
}

type SimulateArgs = z.infer<typeof simulateInputSchema>;
type ValidateArgs = z.infer<typeof validateInputSchema>;
type ExplainArgs = z.infer<typeof explainInputSchema>;
type LookupArgs = z.infer<typeof lookupInputSchema>;

export async function handleSimulate(args: SimulateArgs, worker?: string | RunInWorkerOptions): Promise<ToolText> {
  const tooLarge = confTooLarge(args.props_conf, args.transforms_conf);
  if (tooLarge) return tooLarge;
  const metadata: EventMetadata = {
    index: args.index,
    host: args.host,
    source: args.source,
    sourcetype: args.sourcetype,
  };
  try {
    const response = await runInWorker<SimulateResponse>(
      {
        op: 'simulate',
        raw: args.raw,
        metadata,
        propsConf: args.props_conf,
        transformsConf: args.transforms_conf,
        perEventPipeline: args.per_event_pipeline,
        captureOffsets: args.capture_offsets,
        maxEvents: args.max_events,
        includeSnapshots: args.include_snapshots,
      },
      args.timeout_ms,
      worker,
    );
    return json(response);
  } catch (err) {
    return workerFailure(err, { op: 'simulate', rawChars: args.raw.length });
  }
}

export async function handleValidate(args: ValidateArgs, worker?: string | RunInWorkerOptions): Promise<ToolText> {
  const tooLarge = confTooLarge(args.props_conf, args.transforms_conf);
  if (tooLarge) return tooLarge;
  try {
    const response = await runInWorker<ValidateResponse>(
      { op: 'validate', propsConf: args.props_conf, transformsConf: args.transforms_conf },
      args.timeout_ms,
      worker,
    );
    return json(response);
  } catch (err) {
    return workerFailure(err, { op: 'validate' });
  }
}

export async function handleExplainPrecedence(
  args: ExplainArgs,
  worker?: string | RunInWorkerOptions,
): Promise<ToolText> {
  // Refused rather than noted in the result: the agent asked for a
  // resolution it cannot get, and a success without it looks like an answer.
  // This is how the tools already report a call that is well formed but
  // wrong (input_too_large, unknown_directive).
  if (args.file === 'transforms.conf' && args.sourcetype !== undefined) {
    return json(
      {
        error: 'argument_not_applicable',
        argument: 'sourcetype',
        file: args.file,
        message:
          'sourcetype selects the props.conf stanzas that match an event. No event matches a ' +
          'transforms.conf stanza, so the call would ignore it.',
        guidance:
          'Omit sourcetype to explain transforms.conf. To see what applies to a sourcetype, call ' +
          'again with file="props.conf", the props.conf that references these transforms, and the sourcetype.',
      },
      true,
    );
  }
  // The schema already refuses one conf over the limit; checked again for
  // direct callers of the handler, which skip the schema.
  const tooLarge = confTooLarge(args.conf);
  if (tooLarge) return tooLarge;
  // Only props.conf gets here with a sourcetype: transforms.conf with one was
  // refused above.
  const metadata: EventMetadata | undefined =
    args.sourcetype === undefined
      ? undefined
      : { index: args.index, host: args.host, source: args.source, sourcetype: args.sourcetype };
  try {
    const response = await runInWorker<ExplainResponse>(
      { op: 'explain', file: args.file, conf: args.conf, ...(metadata ? { metadata } : {}) },
      args.timeout_ms,
      worker,
    );
    return json(response);
  } catch (err) {
    return workerFailure(err, { op: 'explain' });
  }
}

export function handleLookupDirective(args: LookupArgs): ToolText {
  const files: ('props.conf' | 'transforms.conf')[] = args.file ? [args.file] : ['props.conf', 'transforms.conf'];

  if (!args.key) {
    const listing = Object.fromEntries(
      files.map((file) => [
        file,
        getDirectivesForFile(file).map((d) => ({
          key: d.key,
          category: d.category,
          phase: d.phase,
          valueType: d.valueType,
          support: d.support,
        })),
      ]),
    );
    return json(listing);
  }

  const matches = files.flatMap((file) => {
    const info = getDirectiveInfo(args.key as string, file);
    return info ? [{ file, ...info }] : [];
  });
  if (matches.length > 0) {
    const classBased = getClassBasedDirectiveBase(args.key);
    return json({
      matches,
      ...(classBased ? { classBased: { base: classBased.base, className: classBased.className } } : {}),
    });
  }

  // No match — Splunk attribute names are case-sensitive and a mis-cased key
  // is silently ignored, so the case-typo suggestion is the useful answer.
  const suggestions = files.flatMap((file) => {
    const canonical = getCanonicalDirectiveKey(args.key as string, file);
    return canonical ? [{ file, canonical }] : [];
  });
  return json(
    {
      error: 'unknown_directive',
      key: args.key,
      ...(suggestions.length > 0
        ? {
            suggestions,
            note:
              'Splunk attribute names are case-sensitive; a mis-cased name is silently ' +
              'ignored and the default applies.',
          }
        : { note: 'No registry entry matches this key, exactly or case-insensitively.' }),
    },
    true,
  );
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

/**
 * Every tool only reads its input and the static registry: nothing is
 * written, nothing outside the process is reached, and the same input gives
 * the same answer — so clients need not confirm a call before running it.
 */
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/**
 * The error codes an engine tool's result can carry, for its description: an
 * agent that knows them can tell "change the input" from "retry later"
 * without a failed call first. A test holds this to the codes the handlers
 * return.
 */
const ENGINE_ERRORS =
  'An error result (isError) carries JSON with an `error` code: input_too_large (the conf ' +
  'text is over the limit), timeout (the budget ran out; it says where, and whether a regex ' +
  'is the likely cause), out_of_memory (the input is too large for the sandbox), busy and ' +
  'start_timeout (the server is loaded; retry, the input is not at fault), response_too_large ' +
  '(ask for less), engine_failure (a fault in the server). An argument the input schema ' +
  'refuses comes back as plain text that names it.';

export function registerTools(server: McpServer, options?: { workerPath?: string }): void {
  const workerPath = options?.workerPath;
  // Each call carries its own request's cancellation signal, so a cancelled
  // (or disconnected) request frees its concurrency slot — see runInWorker —
  // and, when the client sent a progressToken, reports where it is.
  const worker = (extra: ToolExtra): RunInWorkerOptions => {
    const onProgress = progressNotifier(extra);
    return { workerPath, signal: extra.signal, ...(onProgress ? { onProgress } : {}) };
  };

  server.registerTool(
    'simulate',
    {
      title: 'Simulate the Splunk processing pipeline',
      description:
        "Run sample log data through a faithful simulation of Splunk's props.conf/" +
        'transforms.conf index-time and search-time pipeline. Returns per-event _time, ' +
        'fields, indexed fields, and a processingTrace naming every processor that touched ' +
        'the event, plus config diagnostics. Use this to VERIFY what a config actually does ' +
        'to real data instead of predicting it; read the diagnostics too — they name ' +
        'directives the simulator recognises but does not honour. ' +
        ENGINE_ERRORS,
      inputSchema: simulateInputSchema,
      outputSchema: simulateOutputShape,
      annotations,
    },
    (args, extra) => handleSimulate(args, worker(extra)),
  );

  server.registerTool(
    'validate',
    {
      title: 'Validate conf text without sample data',
      description:
        'Lint props.conf / transforms.conf text alone: parse errors, unknown or mis-cased ' +
        'keys, values of the wrong type, TRANSFORMS-/REPORT- references to missing stanzas, ' +
        'settings that are inert in the phase they are used in, directives the simulator ' +
        'does not honour, and regexes (in every stanza) that PCRE will not compile. Use it to ' +
        'check a config you have drafted before simulating it. ' +
        ENGINE_ERRORS,
      inputSchema: validateInputSchema,
      outputSchema: validateOutputShape,
      annotations,
    },
    (args, extra) => handleValidate(args, worker(extra)),
  );

  server.registerTool(
    'explain_precedence',
    {
      title: 'Explain layered-conf precedence (btool-style)',
      description:
        'Parse one conf file — optionally as ordered default/local layers — and report every ' +
        'stanza with full provenance: which layer defines it, and for each attribute which ' +
        'definition won (`overrides`) and which lost (`overriddenBy`). For props.conf, pass a ' +
        'sourcetype to also resolve which stanzas match such an event and get the effective ' +
        'merged directive set, i.e. what `btool props list --debug` would answer. A sourcetype ' +
        'with transforms.conf is an error (argument_not_applicable). ' +
        ENGINE_ERRORS,
      inputSchema: explainInputSchema,
      outputSchema: explainOutputShape,
      annotations,
    },
    (args, extra) => handleExplainPrecedence(args, worker(extra)),
  );

  server.registerTool(
    'lookup_directive',
    {
      title: 'Look up directive documentation',
      description:
        'Curated registry entry for a props.conf/transforms.conf directive: description, ' +
        'example, default, value type, phase (index-time/search-time), deprecation, and ' +
        'crucially the simulation-support level (simulated/ignored/documented). Cite this ' +
        'instead of recalling Splunk documentation from memory. Omit `key` to list all ' +
        'known directives. A key the registry does not know is an error result (isError) ' +
        'with `error: unknown_directive` and, for a mis-cased key, the correct case in ' +
        '`suggestions`.',
      inputSchema: lookupInputSchema,
      outputSchema: lookupOutputShape,
      annotations,
    },
    (args) => handleLookupDirective(args),
  );
}
