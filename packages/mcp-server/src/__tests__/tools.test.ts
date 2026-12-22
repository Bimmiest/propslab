import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  closestArgument,
  explainInputSchema,
  explainInputShape,
  lookupInputSchema,
  MAX_ARGUMENT_NAME_CHARS,
  MAX_NAMED_ARGUMENTS,
  MAX_TOTAL_CONF_CHARS,
  simulateInputSchema,
  validateInputSchema,
  validateInputShape,
} from '../inputSchemas';
import { handleExplainPrecedence, handleLookupDirective, handleSimulate, handleValidate } from '../tools';
import { workerFailure } from '../workerFailure';
import { WorkerBusyError, WorkerOutOfMemoryError, WorkerStartTimeoutError, WorkerTimeoutError } from '../runInWorker';
import type { RunProgress } from '../progress';
import { explainOutputShape, validateOutputShape } from '../outputSchemas';
import { MAX_RESPONSE_BYTES } from '../responseBudget';
import { collectRegexSuspects } from '../suspects';
import { resultText } from './resultText';
import { STALLING_RAW, stallingStanza } from './stallingConf';

// Counts the confs parsed on this thread, the server's. The parser itself still
// runs: collectRegexSuspects below calls it for real. See withParseCount.
const parseCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock('propslab-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('propslab-engine')>();
  return {
    ...actual,
    parseConf: (...args: Parameters<typeof actual.parseConf>) => {
      parseCalls.count++;
      return actual.parseConf(...args);
    },
  };
});

/**
 * The handlers run engine code in a worker thread, and a worker loads
 * compiled JS — so these tests run against the built bundle (`pretest`
 * builds it) while the handler logic itself is imported from source.
 */
const WORKER_PATH = fileURLToPath(new URL('../../dist/simulateWorker.js', import.meta.url));

const payload = (r: { content: { text: string }[] }) => JSON.parse(resultText(r));

/** Bytes of the JSON-RPC line the server would write for this result, as the SDK frames it. */
const lineBytes = (result: object) => Buffer.byteLength(`${JSON.stringify({ result, jsonrpc: '2.0', id: 2 ** 31 })}\n`);

const ACCESS_PROPS = [
  '[access_log]',
  'SHOULD_LINEMERGE = false',
  'LINE_BREAKER = ([\\r\\n]+)',
  'TIME_PREFIX = \\[',
  'TIME_FORMAT = %d/%b/%Y:%H:%M:%S %z',
  'EXTRACT-status = HTTP/1.1" (?<status>\\d{3})',
].join('\n');

const ACCESS_RAW =
  '10.0.0.1 - - [02/Aug/2026:10:15:00 +0000] "GET /a HTTP/1.1" 200 123\n' +
  '10.0.0.2 - - [02/Aug/2026:10:16:00 +0000] "GET /b HTTP/1.1" 404 55\n';

const simulateArgs = (overrides: Record<string, unknown> = {}) => ({
  raw: ACCESS_RAW,
  sourcetype: 'access_log',
  index: 'main',
  host: 'localhost',
  source: '/var/log/access.log',
  props_conf: ACCESS_PROPS,
  transforms_conf: '',
  per_event_pipeline: false,
  capture_offsets: false,
  include_snapshots: false,
  max_events: 20,
  timeout_ms: 10_000,
  ...overrides,
});

describe('simulate', () => {
  it('runs the pipeline and returns events with _time, fields, and a trace', async () => {
    const out = payload(await handleSimulate(simulateArgs(), WORKER_PATH));
    expect(out.eventCount).toBe(2);
    expect(out.events[0]._time).toBe('2026-08-02T10:15:00.000Z');
    expect(out.events[0].fields.status).toBe('200');
    expect(out.events[1].fields.status).toBe('404');
    const processors = out.events[0].processingTrace.map((s: { processor: string }) => s.processor);
    expect(processors).toContain('lineBreaker');
    expect(processors).toContain('EXTRACT-status');
    expect(out.diagnostics).toEqual([]);
  });

  it('caps returned events at max_events and says so', async () => {
    const out = payload(await handleSimulate(simulateArgs({ max_events: 1 }), WORKER_PATH));
    expect(out.eventCount).toBe(2);
    expect(out.returnedEvents).toBe(1);
    expect(out.truncationNote).toMatch(/max_events/);
  });

  it('keeps the response bounded however many events the sample breaks into (#351)', async () => {
    // 100k one-character lines, which break into as many events as the
    // engine's cap allows (RunLimits.maxEvents, #479): the response follows
    // max_events, and does not carry every event's trace steps.
    const result = await handleSimulate(
      simulateArgs({
        raw: 'a\n'.repeat(100_000),
        props_conf: '[access_log]\nSHOULD_LINEMERGE = false\n',
        max_events: 1,
      }),
      WORKER_PATH,
    );
    expect(resultText(result).length).toBeLessThan(10_000);
    const out = payload(result);
    expect(out.eventCount).toBe(25_000);
    expect(out.diagnostics.map((d: { message: string }) => d.message)).toEqual([
      expect.stringMatching(/^Line breaking stopped at 25,000 events/),
    ]);
    expect(out.returnedEvents).toBe(1);
    expect(out).not.toHaveProperty('processingSteps');
    expect(out.truncationNote).toMatch(/max_events/);
  }, 20_000);

  it('holds the response under the size cap when max_events would exceed it (#351)', async () => {
    // 300 events of 3,000 CJK characters (under TRUNCATE's 10,000 bytes),
    // each with two SEDCMD steps carrying before/after snapshots of it: 900k
    // characters in, but some 27 MB on the wire if returned whole — three
    // bytes a character, in both copies (#414).
    const raw = `${'日'.repeat(3_000)}\n`.repeat(300);
    const props = ['[access_log]', 'SHOULD_LINEMERGE = false', 'SEDCMD-x = s/日/本/g', 'SEDCMD-y = s/本/日/g'].join(
      '\n',
    );
    const result = await handleSimulate(
      simulateArgs({ raw, props_conf: props, max_events: 500, include_snapshots: true }),
      WORKER_PATH,
    );
    expect(lineBytes(result)).toBeLessThanOrEqual(MAX_RESPONSE_BYTES);
    const out = payload(result);
    expect(out.eventCount).toBe(300);
    expect(out.returnedEvents).toBeGreaterThan(0);
    expect(out.returnedEvents).toBeLessThan(300);
    expect(out.truncationNote).toMatch(/capped at/);
  }, 20_000);

  it('keeps the extracted _time when INGEST_EVAL sets one out of range (#417)', async () => {
    const props = `${ACCESS_PROPS}\nTRANSFORMS-t = t`;
    const result = await handleSimulate(
      simulateArgs({ props_conf: props, transforms_conf: '[t]\nINGEST_EVAL = _time=pow(10,20)' }),
      WORKER_PATH,
    );
    expect(result.isError).toBeFalsy();
    const out = payload(result);
    expect(out.events[0]._time).toBe('2026-08-02T10:15:00.000Z');
    expect(out.diagnostics.some((d: { message: string }) => /out of range/.test(d.message))).toBe(true);
  });

  it('strips trace snapshots unless include_snapshots is set', async () => {
    const lean = payload(await handleSimulate(simulateArgs(), WORKER_PATH));
    for (const step of lean.events[0].processingTrace) {
      expect(step).not.toHaveProperty('inputSnapshot');
    }
    const full = payload(await handleSimulate(simulateArgs({ include_snapshots: true }), WORKER_PATH));
    const withSnapshot = full.events[0].processingTrace.some(
      (s: Record<string, unknown>) => 'inputSnapshot' in s || 'outputSnapshot' in s,
    );
    expect(withSnapshot).toBe(true);
  });

  it('hard-terminates a catastrophic regex and returns a structured timeout', async () => {
    // A minute of capped matches on one event: only the worker watchdog ends this run in time.
    const result = await handleSimulate(
      simulateArgs({ raw: STALLING_RAW, sourcetype: 'evil', props_conf: stallingStanza(), timeout_ms: 1_000 }),
      WORKER_PATH,
    );
    expect(result.isError).toBe(true);
    const out = payload(result);
    expect(out.error).toBe('timeout');
    expect(out.budget_ms).toBe(1_000);
    const suspect = out.regex_directives.find((s: { key: string }) => s.key === 'EXTRACT-boom');
    expect(suspect).toBeDefined();
    expect(suspect.stanza).toBe('evil');
    // Stalled on the one event, so the pattern is blamed and a retry is not advised.
    expect(out.progress).toEqual({ phase: 'running', stage: 'EXTRACT', events: 1 });
    expect(out.message).toMatch(/single event/);
    expect(out.guidance).toMatch(/Do not simply retry/);
  }, 20_000);

  it('does not blame a regex when a large sample simply needs longer (#488)', async () => {
    // 20,000 events, each through a dozen cheap EXTRACTs and EVALs: nothing
    // is slow about any one of them, the budget is just too small for the
    // volume (the same run completes in well over a second).
    const props = [
      '[access_log]',
      'SHOULD_LINEMERGE = false',
      ...Array.from({ length: 6 }, (_, i) => `EXTRACT-e${i} = (?<f${i}>\\w)=`),
      ...Array.from({ length: 6 }, (_, i) => `EVAL-v${i} = f${i} . "${i}"`),
    ].join('\n');
    const result = await handleSimulate(
      simulateArgs({ raw: 'a=1\n'.repeat(20_000), props_conf: props, timeout_ms: 100 }),
      WORKER_PATH,
    );
    const out = payload(result);
    expect(out.error).toBe('timeout');
    expect(out.progress.phase).toMatch(/running|finishing/);
    expect(out.message).not.toMatch(/likeliest cause/);
    expect(out.guidance).toMatch(/larger timeout_ms/);
    expect(out.guidance).not.toMatch(/Do not simply retry/);
  }, 20_000);
});

describe('validate', () => {
  it('reports conf problems with no sample data', async () => {
    const props = ['[access_log]', 'TRANSFORMS-x = missing_stanza', 'SHOULD_LINEMERGE = maybe'].join('\n');
    const result = await handleValidate({ props_conf: props, transforms_conf: '', timeout_ms: 10_000 }, WORKER_PATH);
    const out = payload(result);
    const messages = out.diagnostics.map((d: { message: string }) => d.message);
    expect(messages.some((m: string) => m.includes('missing_stanza'))).toBe(true);
    expect(messages.some((m: string) => m.match(/boolean/i))).toBe(true);
    // Nothing event-level leaks out of the dummy-sample run.
    expect(out.diagnostics.every((d: { file: string }) => d.file !== 'raw')).toBe(true);
  });

  // A bad regex is reported in every stanza, not only those an event matches.
  it('reports a regex that will not compile in any stanza, matched or not', async () => {
    const props = [
      '[foo]',
      'EXTRACT-a = (unclosed',
      'EXTRACT-ok = (?P<n>\\d+) in some_field',
      'LINE_BREAKER = ([\\r\\n]+)',
      'SEDCMD-s = s/[/x/g',
      'TRANSFORMS-t = t',
    ].join('\n');
    const transforms = ['[t]', 'REGEX = (?<=a+)b', 'FORMAT = f::$1', 'WRITE_META = true'].join('\n');
    const out = payload(
      await handleValidate({ props_conf: props, transforms_conf: transforms, timeout_ms: 10_000 }, WORKER_PATH),
    );
    const byKey = (key: string) => out.diagnostics.filter((d: { directiveKey?: string }) => d.directiveKey === key);
    expect(byKey('EXTRACT-a')).toHaveLength(1);
    expect(byKey('EXTRACT-a')[0]).toMatchObject({ level: 'error', file: 'props.conf', line: 2 });
    expect(byKey('EXTRACT-a')[0].message).toMatch(/missing closing parenthesis/);
    expect(byKey('SEDCMD-s')).toHaveLength(1);
    const regex = byKey('REGEX');
    expect(regex).toHaveLength(1);
    expect(regex[0]).toMatchObject({ file: 'transforms.conf', line: 2 });
    expect(regex[0].message).toMatch(/lookbehind/);
    // Valid patterns, including an EXTRACT's `in <field>` suffix, pass.
    expect(byKey('EXTRACT-ok')).toEqual([]);
    expect(byKey('LINE_BREAKER')).toEqual([]);
  });

  it('says nothing about a dummy event in stanzas that match every event', async () => {
    // [default] and [host::localhost] would match a dummy sample, leaking its
    // processing out as diagnostics about text nobody sent — here, "replaced
    // the event and dropped 7 of 8 characters".
    const props = ['[default]', 'TRANSFORMS-mask = mask', '[host::localhost]', 'SEDCMD-x = s/v/w/'].join('\n');
    const transforms = ['[mask]', 'REGEX = (v)', 'FORMAT = $1', 'DEST_KEY = _raw'].join('\n');
    const out = payload(
      await handleValidate({ props_conf: props, transforms_conf: transforms, timeout_ms: 10_000 }, WORKER_PATH),
    );
    expect(out.diagnostics).toEqual([]);
  });

  it('flags transforms settings that are inert in the phase they are used in', async () => {
    const props = ['[app]', 'TRANSFORMS-idx = t1'].join('\n');
    const transforms = ['[t1]', 'REGEX = (x)', 'FORMAT = f::$1', 'MV_ADD = true'].join('\n');
    const out = payload(
      await handleValidate({ props_conf: props, transforms_conf: transforms, timeout_ms: 10_000 }, WORKER_PATH),
    );
    expect(out.diagnostics.some((d: { message: string }) => d.message.includes('MV_ADD'))).toBe(true);
  });
});

describe('explain_precedence', () => {
  const layered = [
    { layer: 'default', text: '[access_log]\nTIME_FORMAT = %b %d\nCHARSET = UTF-8\n' },
    { layer: 'local', text: '[access_log]\nTIME_FORMAT = %Y-%m-%d\n' },
  ];

  it('reports which layer won each attribute', async () => {
    const out = payload(
      await handleExplainPrecedence(
        {
          file: 'props.conf',
          conf: layered,
          index: 'main',
          host: 'localhost',
          source: '/var/log/x',
          timeout_ms: 10_000,
        },
        WORKER_PATH,
      ),
    );
    expect(out.parseErrors).toEqual([]);
    // No sourcetype, so no stanza resolution.
    expect(out).not.toHaveProperty('resolution');
    const stanza = out.stanzas.find((s: { name: string }) => s.name === 'access_log');
    expect(stanza.layers.map((l: { layer: string }) => l.layer)).toEqual(['default', 'local']);
    const winner = stanza.directives.find(
      (d: { key: string; layer: string }) => d.key === 'TIME_FORMAT' && d.layer === 'local',
    );
    expect(winner.overrides).toEqual([{ layer: 'default', line: 2, value: '%b %d' }]);
    const loser = stanza.directives.find(
      (d: { key: string; layer: string }) => d.key === 'TIME_FORMAT' && d.layer === 'default',
    );
    expect(loser.overriddenBy).toEqual({ layer: 'local', line: 2, value: '%Y-%m-%d' });
  });

  it('resolves the effective directive set for a sourcetype', async () => {
    const out = payload(
      await handleExplainPrecedence(
        {
          file: 'props.conf',
          conf: layered,
          sourcetype: 'access_log',
          index: 'main',
          host: 'localhost',
          source: '/var/log/x',
          timeout_ms: 10_000,
        },
        WORKER_PATH,
      ),
    );
    expect(out.resolution).toBeDefined();
    expect(out.resolution.matchedStanzas.map((s: { name: string }) => s.name)).toContain('access_log');
    const effective = Object.fromEntries(
      out.resolution.effectiveDirectives.map((d: { key: string; value: string }) => [d.key, d.value]),
    );
    // local/ wins the contested key; the default/-only key survives the merge.
    expect(effective['TIME_FORMAT']).toBe('%Y-%m-%d');
    expect(effective['CHARSET']).toBe('UTF-8');
  });

  it('resolves nothing for transforms.conf, whose stanzas no event matches', async () => {
    const out = payload(
      await handleExplainPrecedence(
        {
          file: 'transforms.conf',
          conf: '[t]\nREGEX = x\n',
          index: 'main',
          host: 'localhost',
          source: '/var/log/x',
          timeout_ms: 10_000,
        },
        WORKER_PATH,
      ),
    );
    expect(out.stanzas.map((s: { name: string }) => s.name)).toEqual(['t']);
    expect(out).not.toHaveProperty('resolution');
  });

  it('refuses a sourcetype with transforms.conf rather than ignore it (#884)', async () => {
    // A worker that does not exist: the refusal comes before any run.
    const result = await handleExplainPrecedence(
      {
        file: 'transforms.conf',
        conf: '[t]\nREGEX = x\n',
        sourcetype: 'access_log',
        index: 'main',
        host: 'localhost',
        source: '/var/log/x',
        timeout_ms: 10_000,
      },
      '/nonexistent/worker.js',
    );
    expect(result.isError).toBe(true);
    expect(result).not.toHaveProperty('structuredContent');
    expect(payload(result)).toMatchObject({
      error: 'argument_not_applicable',
      argument: 'sourcetype',
      file: 'transforms.conf',
    });
    expect(payload(result).message).toBe(
      'sourcetype selects the props.conf stanzas that match an event. No event matches a transforms.conf ' +
        'stanza, so the call would ignore it.',
    );
    expect(payload(result).guidance).toBe(
      'Omit sourcetype to explain transforms.conf. To see what applies to a sourcetype, call again with ' +
        'file="props.conf", the props.conf that references these transforms, and the sourcetype.',
    );
  });
});

describe('lookup_directive', () => {
  it('returns the registry entry, including the simulation-support level', () => {
    const out = payload(handleLookupDirective({ key: 'LINE_BREAKER' }));
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0].file).toBe('props.conf');
    expect(out.matches[0].valueType).toBe('regex');
    expect(out.matches[0]).toHaveProperty('support');
  });

  it('resolves class-based keys', () => {
    const out = payload(handleLookupDirective({ key: 'EXTRACT-status' }));
    expect(out.matches[0].key).toBe('EXTRACT');
    expect(out.classBased).toEqual({ base: 'EXTRACT', className: 'status' });
  });

  it('suggests the canonical casing for a mis-cased key', () => {
    const result = handleLookupDirective({ key: 'kv_mode' });
    expect(result.isError).toBe(true);
    const out = payload(result);
    expect(out.suggestions).toContainEqual({ file: 'props.conf', canonical: 'KV_MODE' });
    expect(out.note).toMatch(/case-sensitive; a mis-cased name is silently ignored and the default applies/);
  });

  it('says so when no key matches, even case-insensitively', () => {
    const result = handleLookupDirective({ key: 'NOT_A_DIRECTIVE' });
    expect(result.isError).toBe(true);
    expect(payload(result)).toEqual({
      error: 'unknown_directive',
      key: 'NOT_A_DIRECTIVE',
      note: 'No registry entry matches this key, exactly or case-insensitively.',
    });
  });

  it('lists directives per file when no key is given', () => {
    const out = payload(handleLookupDirective({ file: 'transforms.conf' }));
    expect(out['transforms.conf'].some((d: { key: string }) => d.key === 'REGEX')).toBe(true);
    expect(out).not.toHaveProperty('props.conf');
  });

  it('lists both files when neither key nor file is given', () => {
    expect(Object.keys(payload(handleLookupDirective({})))).toEqual(['props.conf', 'transforms.conf']);
  });
});

// The per-field limits admit 20 layers of 1M characters per file; the
// combined bound keeps a call inside what the worker heap was sized for.
describe('conf size bound', () => {
  // Half the limit plus one in each file: each alone is under the combined
  // limit, together over. (As one flat string it exceeds the 1M per-field
  // limit, but the handlers are called directly here, past the schema.)
  const half = 'x'.repeat(MAX_TOTAL_CONF_CHARS / 2 + 1);
  const layers = (n: number, size: number) =>
    Array.from({ length: n }, (_, i) => ({ layer: `l${i}`, text: 'x'.repeat(size) }));

  it('refuses props + transforms over the combined limit before running anything', async () => {
    // A worker path that does not exist: had the handler spawned one, the
    // error would be an engine failure, not input_too_large.
    const nowhere = '/nonexistent/worker.js';
    for (const result of [
      await handleSimulate(simulateArgs({ props_conf: half, transforms_conf: half }), nowhere),
      await handleValidate({ props_conf: half, transforms_conf: half, timeout_ms: 1_000 }, nowhere),
    ]) {
      expect(result.isError).toBe(true);
      const out = payload(result);
      expect(out.error).toBe('input_too_large');
      expect(out.conf_chars).toBe(2 * half.length);
      expect(out.max_conf_chars).toBe(MAX_TOTAL_CONF_CHARS);
      expect(out.message).toMatch(
        new RegExp(`totals ${2 * half.length} characters .*limit is ${MAX_TOTAL_CONF_CHARS}\\.`),
      );
      expect(out.guidance).toMatch(/only the stanzas that matter .*the transforms they reference/);
    }
  });

  it('counts every layer, not just each layer against its own limit', async () => {
    // Three layers of 700k: each under the 1M per-layer limit, 2.1M in all.
    const result = await handleExplainPrecedence(
      {
        file: 'props.conf',
        conf: layers(3, 700_000),
        index: 'main',
        host: 'localhost',
        source: '/var/log/x',
        timeout_ms: 1_000,
      },
      '/nonexistent/worker.js',
    );
    expect(payload(result).error).toBe('input_too_large');
  });

  it('is enforced by the schema for a single conf', () => {
    const explain = z.object(explainInputShape);
    expect(explain.safeParse({ conf: layers(3, 700_000) }).success).toBe(false);
    expect(explain.safeParse({ conf: layers(2, 700_000) }).success).toBe(true);
    expect(explain.safeParse({ conf: layers(2, MAX_TOTAL_CONF_CHARS / 2) }).success).toBe(true);
    // The combined sum is a cross-field rule the shape cannot express; the
    // handler owns it (above). Each field alone still passes the schema.
    const big = layers(2, 600_000);
    expect(z.object(validateInputShape).safeParse({ props_conf: big, transforms_conf: big }).success).toBe(true);
  });

  it('accepts input at the limit', async () => {
    const result = await handleValidate(
      { props_conf: half.slice(1), transforms_conf: half.slice(1), timeout_ms: 10_000 },
      WORKER_PATH,
    );
    expect(result.isError).toBeUndefined();
  }, 20_000);
});

describe('the timeout path (#468)', () => {
  // Just under MAX_TOTAL_CONF_CHARS: one EXTRACT continued over 660,000
  // lines. Parsing it must stay linear, and a timeout must not parse it again
  // on the server's own thread: at 1.98M characters that stalls the event loop
  // for about two minutes, with no responses, cancellations or new calls.
  const pathological = `[st]\nEXTRACT-a = x\\\n${'a\\\n'.repeat(660_000)}`;
  const HANG_WORKER = fileURLToPath(new URL('./fixtures/hangWorker.cjs', import.meta.url));

  // The stall this guards against was one thing: the server parsing the conf on
  // its own thread. So instead of a ticker measuring how long the event loop
  // went without a turn (a stopwatch, #507), count the parses on this thread.
  // The worker has its own copy of the parser, so none of these calls may reach
  // the one counted here.
  /** Runs `call` and returns what it did on this thread: the result and the confs parsed here. */
  async function withParseCount<T>(call: () => Promise<T>): Promise<{ result: T; parsedHere: number }> {
    parseCalls.count = 0;
    const result = await call();
    return { result, parsedHere: parseCalls.count };
  }

  it('never parses the conf on the server thread when a run times out', async () => {
    // The fixture spins without posting anything, so the error has only
    // what the server itself knows; anything more would have to come from
    // parsing the conf here.
    for (const call of [
      () => handleSimulate(simulateArgs({ props_conf: pathological, timeout_ms: 200 }), HANG_WORKER),
      () => handleValidate({ props_conf: pathological, transforms_conf: '', timeout_ms: 200 }, HANG_WORKER),
    ]) {
      const { result, parsedHere } = await withParseCount(call);
      const out = payload(result);
      expect(out.error).toBe('timeout');
      expect(out).not.toHaveProperty('regex_directives');
      expect(out.message).not.toMatch(/backtrack/);
      expect(parsedHere).toBe(0);
    }
  }, 30_000);

  it('answers within a bound on a pathological conf through the real worker', async () => {
    for (const call of [
      () => handleSimulate(simulateArgs({ props_conf: pathological, timeout_ms: 100 }), WORKER_PATH),
      () => handleValidate({ props_conf: pathological, transforms_conf: '', timeout_ms: 100 }, WORKER_PATH),
      () =>
        handleExplainPrecedence(
          { file: 'props.conf', conf: pathological, index: 'main', host: 'h', source: 's', timeout_ms: 100 },
          WORKER_PATH,
        ),
    ]) {
      const { result, parsedHere } = await withParseCount(call);
      // Linear now, so the run may well finish inside its budget; either way
      // the answer comes back (this test's own timeout is the bound on when)
      // and the conf was parsed only in the worker.
      expect(['timeout', undefined]).toContain(payload(result).error);
      expect(parsedHere).toBe(0);
    }
  }, 60_000);
});

describe('timeout budget and advice (#488)', () => {
  it('does not charge worker start-up to a small budget', async () => {
    // Start-up measured 60ms warm and 118ms cold against the 100ms minimum,
    // so a correct conf could time out before its run began. The run itself
    // takes a few milliseconds. (runInWorker.test.ts pins the rule with a
    // fixture whose start-up alone outlasts its budget.)
    for (let i = 0; i < 3; i++) {
      const result = await handleValidate(
        { props_conf: ACCESS_PROPS, transforms_conf: '', timeout_ms: 100 },
        WORKER_PATH,
      );
      expect(payload(result)).not.toHaveProperty('error');
    }
  }, 20_000);

  it('says the run was still parsing, and lists no regex, when the conf itself is the cost', async () => {
    // About 72,000 EXTRACTs: parsing them (twice, with the suspect list) takes
    // longer than the budget, before any pattern runs.
    const lines = ['[access_log]'];
    for (let i = 0, n = 0; n < MAX_TOTAL_CONF_CHARS - 100; i++) {
      const line = `EXTRACT-${i} = (a+)+b${i}`;
      lines.push(line);
      n += line.length + 1;
    }
    const out = payload(
      await handleSimulate(simulateArgs({ props_conf: lines.join('\n'), timeout_ms: 100 }), WORKER_PATH),
    );
    expect(out.error).toBe('timeout');
    expect(out.progress).toEqual({ phase: 'parsing' });
    expect(out.message).toMatch(/still parsing the conf/);
    expect(out).not.toHaveProperty('regex_directives');
  }, 20_000);

  const timeout = (progress?: RunProgress, budget = 5_000) =>
    new WorkerTimeoutError(budget, { suspects: [], total: 0 }, progress);
  const advise = (err: unknown, context: Parameters<typeof workerFailure>[1]) => payload(workerFailure(err, context));

  it('advises from where the run stopped', () => {
    const simulate = { op: 'simulate', rawChars: 50 } as const;
    // Shaping the response: ask for less.
    expect(advise(timeout({ phase: 'finishing' }), simulate).guidance).toMatch(/max_events/);
    expect(advise(timeout({ phase: 'finishing' }), { op: 'validate' }).guidance).toMatch(/less conf text/);
    // Validate and explain run no directive's regex.
    for (const op of ['validate', 'explain'] as const) {
      const out = advise(timeout({ phase: 'running' }), { op });
      expect(out.message).toMatch(/no pattern is backtracking/);
      expect(out).not.toHaveProperty('regex_directives');
    }
    // Breaking a small sample: the LINE_BREAKER pattern stalled.
    const small = advise(timeout({ phase: 'running', stage: 'LINE_BREAKER', events: 0 }), simulate);
    expect(small.message).toMatch(/breaking a 50-character sample.*likeliest cause/);
    expect(small.regex_directives).toEqual([]);
    // Breaking a large one may just be volume.
    const large = advise(timeout({ phase: 'running', stage: 'LINE_BREAKER', events: 0 }), {
      op: 'simulate',
      rawChars: 900_000,
    });
    expect(large.message).toMatch(/simply large/);
    // Many events: either cause, so both remedies.
    const many = advise(timeout({ phase: 'running', stage: 'EVAL', events: 5_000 }), simulate);
    expect(many.message).toMatch(/EVAL, over 5000 events/);
    expect(many.guidance).toMatch(/larger timeout_ms \(at most 30000\).*Repair/);
    // A simulate run that has not reached a stage is still reading the conf.
    expect(advise(timeout({ phase: 'running' }), simulate).message).toMatch(/still parsing/);
    expect(advise(timeout(undefined), simulate).message).toMatch(/still parsing/);
  });

  it('does not suggest a larger budget than the schema allows', () => {
    const out = advise(timeout({ phase: 'running', stage: 'EVAL', events: 5_000 }, 30_000), {
      op: 'simulate',
      rawChars: 50,
    });
    expect(out.guidance).not.toMatch(/timeout_ms/);
    expect(out.budget_ms).toBe(30_000);
  });

  it('reports a worker that never started as its own error, not a timeout of the input', () => {
    const result = workerFailure(new WorkerStartTimeoutError(10_000), { op: 'validate' });
    expect(result.isError).toBe(true);
    const out = payload(result);
    expect(out).toMatchObject({ error: 'start_timeout', limit_ms: 10_000 });
    expect(out.message).toMatch(/did not start within 10000ms, so the input was never run\. .*likely overloaded/);
    expect(out.guidance).toMatch(/Nothing is wrong with the input/);
  });

  it('says how far the run got, and lists the regexes only where one may be the cause', () => {
    const simulate = { op: 'simulate', rawChars: 50 } as const;
    const exceeded = 'The run exceeded its 5000ms wall-clock budget and was hard-terminated';

    const parsing = workerFailure(timeout({ phase: 'parsing' }), simulate);
    expect(parsing.isError).toBe(true);
    const parsed = payload(parsing);
    expect(parsed.message.startsWith(exceeded)).toBe(true);
    expect(parsed.guidance).toMatch(/its size, not a pattern: send only the stanzas that matter/);
    expect(parsed).not.toHaveProperty('regex_directives');

    const finishing = advise(timeout({ phase: 'finishing' }), simulate);
    expect(finishing.message).toMatch(/after the run itself had finished, while shaping the response/);
    expect(finishing).not.toHaveProperty('regex_directives');

    // Validate and explain run no directive's regex, whatever stage they report.
    const validate = advise(timeout({ phase: 'running' }), { op: 'validate' });
    expect(validate.message).toMatch(/while linting the conf and compiling its regexes\./);
    expect(validate.guidance).toMatch(/only the stanzas that matter/);
    expect(advise(timeout({ phase: 'running' }), { op: 'explain' }).message).toMatch(
      /while matching stanzas to the event\./,
    );
    const staged = advise(timeout({ phase: 'running', stage: 'EXTRACT', events: 1 }), { op: 'validate' });
    expect(staged.message).toMatch(/no pattern is backtracking/);

    // Stalled: the suspects, and no truncation note when all of them fit.
    const stalled = advise(timeout({ phase: 'running', stage: 'EXTRACT', events: 1 }), simulate);
    expect(stalled.message).toMatch(/EXTRACT on a single event\. .*backtracking heavily/);
    expect(stalled.regex_directives).toEqual([]);
    expect(stalled).not.toHaveProperty('regex_directive_count');

    // Over many events either cause is possible, so the suspects come too.
    expect(advise(timeout({ phase: 'running', stage: 'EVAL', events: 5_000 }), simulate).regex_directives).toEqual([]);
  });

  it('blames LINE_BREAKER only below 50 sample characters per budget millisecond', () => {
    const at = (rawChars: number) =>
      advise(timeout({ phase: 'running', stage: 'LINE_BREAKER', events: 0 }), { op: 'simulate', rawChars });
    expect(at(249_999).message).toMatch(/likeliest cause/);
    const volume = at(250_000);
    expect(volume.message).toMatch(/in breaking a 250000-character sample into events\. .*simply large/);
  });

  it('offers no larger budget once the run had the largest', () => {
    expect(advise(timeout({ phase: 'finishing' }, 30_000), { op: 'validate' }).guidance).toBe('Send less conf text.');
  });

  it('says an out-of-memory run was too big, not that a regex failed', () => {
    const err = new WorkerOutOfMemoryError({ maxOldGenerationSizeMb: 256 });
    const out = advise(err, { op: 'simulate', rawChars: 50 });
    expect(out).toMatchObject({ error: 'out_of_memory', heap_limit_mb: 256 });
    expect(out.message).toMatch(/exceeded the sandbox's 256MB heap limit and was terminated\. The server itself/);
    expect(out.guidance).toMatch(/fewer layers, or a LINE_BREAKER that splits .*event\. The limit is fixed; retrying/);
    expect(out).not.toHaveProperty('regex_directives');
  });

  it('tells a busy caller to wait, not to change its input', () => {
    const out = advise(new WorkerBusyError(4, 16), { op: 'validate' });
    expect(out).toMatchObject({ error: 'busy', max_concurrent: 4, max_queued: 16 });
    expect(out.guidance).toMatch(/Nothing is wrong with the input\. Wait .* retry; issue fewer calls at once\./);
  });

  it('keeps an engine failure on stderr and tells the caller only that it happened', () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const err = new Error("Cannot find module '/srv/secret/dist/simulateWorker.js'");
      const result = workerFailure(err, { op: 'validate' });
      expect(errorLog).toHaveBeenCalledWith('propslab MCP server: engine failure:', err);
      expect(resultText(result)).not.toMatch(/secret/);
      const out = payload(result);
      expect(out.error).toBe('engine_failure');
      expect(out.message).toMatch(/without producing a result\. The details are in the server's log\./);
      expect(out.guidance).toMatch(/not a problem the conf can fix\. Please report it/);
    } finally {
      errorLog.mockRestore();
    }
  });
});

describe('collectRegexSuspects', () => {
  it('flags structurally ReDoS-prone patterns and includes SEDCMD', () => {
    const props = ['[st]', 'EXTRACT-x = (?<x>(a+)+b)', 'SEDCMD-mask = s/\\d{4}/xxxx/g'].join('\n');
    const suspects = collectRegexSuspects(props, '');
    const extract = suspects.find((s) => s.key === 'EXTRACT-x');
    expect(extract?.redos_risk).toBe(true);
    expect(suspects.some((s) => s.key === 'SEDCMD-mask')).toBe(true);
    // Flagged suspects sort first.
    expect(suspects[0]?.key).toBe('EXTRACT-x');
  });
});

describe('response size cap (#414)', () => {
  // Every tool's worst case, in bytes of the line the server writes. Each of
  // these came out between 11 MB and 250 MB before; conf text is filled to
  // just under MAX_TOTAL_CONF_CHARS.
  const fill = (line: (i: number) => string, prefix = '') => {
    const lines = [prefix];
    let chars = prefix.length;
    for (let i = 0; ; i++) {
      const l = line(i);
      if (chars + l.length + 1 > MAX_TOTAL_CONF_CHARS) break;
      lines.push(l);
      chars += l.length + 1;
    }
    return lines.join('\n');
  };

  it('explain_precedence: stanzas and directives are cut, with counts', async () => {
    for (const conf of [fill((i) => `k${i}=v`), fill((i) => `[s${i}]\nk=${'値'.repeat(20)}`)]) {
      const result = await handleExplainPrecedence(
        {
          file: 'props.conf',
          conf,
          sourcetype: 'st',
          index: 'main',
          host: 'h',
          source: 's',
          timeout_ms: 30_000,
        },
        WORKER_PATH,
      );
      expect(result.isError).toBeFalsy();
      expect(lineBytes(result)).toBeLessThanOrEqual(MAX_RESPONSE_BYTES);
      const out = payload(result);
      expect(out.truncationNote).toMatch(/capped at/);
      expect(out.stanzaCount ?? out.stanzas.at(-1).directiveCount).toBeGreaterThan(0);
      expect(z.object(explainOutputShape).safeParse(result.structuredContent).success).toBe(true);
    }
  }, 120_000);

  it('validate: diagnostics are cut, with a count', async () => {
    for (const props of [fill((i) => `EXTRACT-${i}=(`), fill((i) => `EXTRACT-${i}=(日本語`)]) {
      const result = await handleValidate({ props_conf: props, transforms_conf: '', timeout_ms: 30_000 }, WORKER_PATH);
      expect(result.isError).toBeFalsy();
      expect(lineBytes(result)).toBeLessThanOrEqual(MAX_RESPONSE_BYTES);
      const out = payload(result);
      expect(out.diagnostics.length).toBeGreaterThan(0);
      expect(out.diagnosticCount).toBeGreaterThan(out.diagnostics.length);
      expect(out.truncationNote).toMatch(/diagnostics/);
      expect(z.object(validateOutputShape).safeParse(result.structuredContent).success).toBe(true);
    }
  }, 120_000);

  it('timeout: regex_directives is cut, flagged patterns first', async () => {
    const evil = `${stallingStanza('(a+)+')}\n[other]`;
    const props = fill((i) => `EXTRACT-${i} = "${'日'.repeat(40)}`, evil);
    const result = await handleSimulate(
      simulateArgs({
        raw: STALLING_RAW,
        sourcetype: 'evil',
        props_conf: props,
        timeout_ms: 1_000,
      }),
      WORKER_PATH,
    );
    expect(lineBytes(result)).toBeLessThanOrEqual(MAX_RESPONSE_BYTES);
    const out = payload(result);
    expect(out.error).toBe('timeout');
    expect(out.regex_directive_count).toBeGreaterThan(out.regex_directives.length);
    expect(out.truncation_note).toMatch(/regex directives/);
    expect(out.regex_directives[0].key).toBe('EXTRACT-boom');
  }, 60_000);
});

describe('closestArgument (#884)', () => {
  const simulateArgsKnown = ['raw', 'sourcetype', 'props_conf', 'transforms_conf', 'timeout_ms'];

  it('names the argument that contains the unknown one', () => {
    expect(closestArgument('props', simulateArgsKnown)).toBe('props_conf');
    expect(closestArgument('transforms', simulateArgsKnown)).toBe('transforms_conf');
    expect(closestArgument('timeout', simulateArgsKnown)).toBe('timeout_ms');
  });

  it('names the argument the unknown one contains', () => {
    expect(closestArgument('raw_data', simulateArgsKnown)).toBe('raw');
  });

  it('names an argument within two edits, ignoring case', () => {
    expect(closestArgument('sourcetyp', simulateArgsKnown)).toBe('sourcetype');
    expect(closestArgument('SourceType', simulateArgsKnown)).toBe('sourcetype');
    expect(closestArgument('props-conf', simulateArgsKnown)).toBe('props_conf');
  });

  it('prefers the fewest edits when more than one argument is close', () => {
    expect(closestArgument('conf', ['transforms_conf', 'props_conf'])).toBe('props_conf');
  });

  it('names nothing when no argument is close', () => {
    expect(closestArgument('banana', simulateArgsKnown)).toBeNull();
    // Too short to match by containment, though `raw_sample` contains it.
    expect(closestArgument('ra', ['raw_sample'])).toBeNull();
  });

  it('matches by containment from three characters', () => {
    expect(closestArgument('max', ['max_events'])).toBe('max_events');
  });

  it('counts exactly two edits as close, and three as not', () => {
    // Two insertions, and not contained in it.
    expect(closestArgument('sorcetyp', ['sourcetype'])).toBe('sourcetype');
    expect(closestArgument('sorcetp', ['sourcetype'])).toBeNull();
  });

  it('keeps the first of two equally close arguments', () => {
    expect(closestArgument('ab_x', ['ab_y', 'ab_z'])).toBe('ab_y');
  });

  it('measures edits as insertions, deletions and substitutions', () => {
    expect(closestArgument('timeout_mss', ['timeout_ms', 'zzzzzzzzzzz'])).toBe('timeout_ms');
    expect(closestArgument('hst', ['host'])).toBe('host');
    expect(closestArgument('hosx', ['host'])).toBe('host');
    expect(closestArgument('xyzw', ['host'])).toBeNull();
  });
});

describe('strict tool input (#884)', () => {
  const issues = (schema: z.ZodType, input: unknown) => {
    const result = schema.safeParse(input);
    if (result.success) throw new Error('expected the schema to refuse the input');
    return result.error.issues.map((i) => i.message);
  };

  it('refuses one unknown argument, names the closest and lists the rest', () => {
    expect(issues(simulateInputSchema, { raw: 'x', sourcetype: 'st', props: '[st]' })).toEqual([
      'unknown argument `props` (did you mean `props_conf`?). This tool takes: raw, sourcetype, index, host, ' +
        'source, props_conf, transforms_conf, per_event_pipeline, capture_offsets, include_snapshots, ' +
        'max_events, timeout_ms.',
    ]);
  });

  it('names every unknown argument, with no suggestion where none is close', () => {
    expect(issues(validateInputSchema, { transforms: '', foo: 1 })).toEqual([
      'unknown arguments `transforms` (did you mean `transforms_conf`?), `foo`. ' +
        'This tool takes: props_conf, transforms_conf, timeout_ms.',
    ]);
    expect(issues(lookupInputSchema, { directive: 'X' })).toEqual([
      'unknown argument `directive`. This tool takes: key, file.',
    ]);
    expect(issues(explainInputSchema, { conf: '', sourcetyp: 'st' })[0]).toMatch(
      /^unknown argument `sourcetyp` \(did you mean `sourcetype`\?\)\./,
    );
  });

  // The message limit lets one call carry hundreds of thousands of names, and
  // the refusal is built on the server's thread (#1033).
  it('names the first unknown arguments and counts the rest', () => {
    const many = Object.fromEntries(Array.from({ length: MAX_NAMED_ARGUMENTS + 5 }, (_, i) => [`zz${i}`, 1]));
    const [message] = issues(lookupInputSchema, many);
    expect(message).toContain(`\`zz${MAX_NAMED_ARGUMENTS - 1}\` and 5 more. This tool takes: key, file.`);
    expect(message).not.toContain(`\`zz${MAX_NAMED_ARGUMENTS}\``);
  });

  it('cuts a long name, and still finds the argument that it contains', () => {
    const [message] = issues(validateInputSchema, { [`props_conf${'z'.repeat(1_000_000)}`]: 1 });
    expect(message).toContain(`${'z'.repeat(MAX_ARGUMENT_NAME_CHARS - 'props_conf'.length)}…\``);
    expect(message).toContain('(did you mean `props_conf`?)');
    expect(message!.length).toBeLessThan(500);
  });

  it("leaves zod's message on arguments that are not an object", () => {
    expect(issues(simulateInputSchema, 'raw text')).toEqual([expect.stringMatching(/expected object/)]);
  });

  it("leaves zod's own message on every other problem", () => {
    const [message] = issues(simulateInputSchema, { raw: 1, sourcetype: 'st' });
    expect(message).toMatch(/expected string/);
    expect(message).not.toMatch(/unknown argument/);
  });

  it('still fills the defaults of a call with only known arguments', () => {
    expect(validateInputSchema.parse({})).toEqual({ props_conf: '', transforms_conf: '', timeout_ms: 5_000 });
  });
});
