/**
 * The mapping of a worker failure to a tool error that an agent can act on:
 * what stopped the run, and whether to change the input or to try again.
 */
import { MAX_TIMEOUT_MS } from './inputSchemas';
import { CAP_NOTE, cutNote, cutToFit } from './responseBudget';
import {
  WorkerBusyError,
  WorkerCancelledError,
  WorkerOutOfMemoryError,
  WorkerStartTimeoutError,
  WorkerTimeoutError,
} from './runInWorker';
import { json, type ToolText } from './toolResult';

/** What a timeout's advice depends on besides the error itself. */
export interface TimeoutContext {
  op: 'simulate' | 'validate' | 'explain';
  /** simulate only: characters of sample. */
  rawChars?: number;
}

/**
 * Sample characters per millisecond of budget below which line breaking is
 * not the cost of volume. Breaking measures about 7µs an event, and a sample
 * holds at most one event per two characters, so even at 10µs an event a
 * sample under this many characters per budget millisecond breaks in under a
 * quarter of the budget: a run stopped there was stalled by the pattern.
 */
const SMALL_SAMPLE_CHARS_PER_MS = 50;

/** ", or a larger timeout_ms", while there is a larger one to ask for. */
const orLarger = (budgetMs: number) =>
  budgetMs < MAX_TIMEOUT_MS ? `, or a larger timeout_ms (at most ${MAX_TIMEOUT_MS})` : '';

const REPAIR =
  'Repair the flagged pattern(s) in regex_directives — start with redos_risk=true, but the ' +
  'heuristic is structural and cannot see forms like (a|aa)+, so an unflagged pattern may ' +
  'still be the cause.';

/**
 * The message and guidance for a timeout, from how far the run got. Only a
 * run that stalled on a single event (or on breaking a small sample) is
 * blamed on a regex outright: a large legitimate input can need more than the
 * default budget, and telling the agent to rewrite a correct conf is worse
 * than telling it to wait longer.
 * See docs/adr/0015-mcp-timeouts-start-on-ready-and-report-progress.md.
 */
function timeoutAdvice(
  err: WorkerTimeoutError,
  context: TimeoutContext,
): { message: string; guidance: string; listSuspects: boolean } {
  const exceeded = `The run exceeded its ${err.budgetMs}ms wall-clock budget and was hard-terminated`;
  const { phase = 'parsing', stage, events = 0 } = err.progress ?? {};
  const larger = orLarger(err.budgetMs);
  // A simulate run is in the pipeline once it reports a stage; before that,
  // it is still reading the conf.
  if (
    phase === 'starting' ||
    phase === 'parsing' ||
    (context.op === 'simulate' && stage === undefined && phase === 'running')
  ) {
    return {
      message: `${exceeded} while still parsing the conf text, before any directive ran.`,
      guidance:
        'Parsing takes time in proportion to the conf, so this is its size, not a pattern: send ' +
        `only the stanzas that matter for this question${larger}.`,
      listSuspects: false,
    };
  }
  if (phase === 'finishing') {
    return {
      message: `${exceeded} after the run itself had finished, while shaping the response.`,
      guidance:
        context.op === 'simulate'
          ? `Ask for less: a lower max_events or include_snapshots=false${larger}.`
          : `Send less conf text${larger}.`,
      listSuspects: false,
    };
  }
  if (context.op !== 'simulate' || stage === undefined) {
    const doing =
      context.op === 'validate' ? 'linting the conf and compiling its regexes' : 'matching stanzas to the event';
    return {
      message: `${exceeded} while ${doing}. No directive's regex runs here, so no pattern is backtracking.`,
      guidance: `Send only the stanzas that matter for this question${larger}.`,
      listSuspects: false,
    };
  }
  const rawChars = context.rawChars ?? 0;
  const stalled = stage === 'LINE_BREAKER' ? rawChars < SMALL_SAMPLE_CHARS_PER_MS * err.budgetMs : events <= 1;
  if (stalled) {
    const on =
      stage === 'LINE_BREAKER' ? `breaking a ${rawChars}-character sample into events` : `${stage} on a single event`;
    return {
      message:
        `${exceeded} in ${on}. With this little input the likeliest cause is a regex ` +
        'backtracking heavily, more so where its stanza raises MATCH_LIMIT.',
      guidance: `${REPAIR} Do not simply retry with a larger timeout.`,
      listSuspects: true,
    };
  }
  const at =
    stage === 'LINE_BREAKER'
      ? `breaking a ${rawChars}-character sample into events`
      : `${stage}, over ${events} events`;
  return {
    message:
      `${exceeded} in ${at}. Either a regex is slow on every event, or the input is ` + 'simply large for the budget.',
    guidance:
      `For a large sample, retry with a smaller one${larger}. If a small ` +
      `sample times out as well, the pattern is the cause: ${REPAIR}`,
    listSuspects: true,
  };
}

/**
 * The timeout error: where the run had got to (`progress`), advice that
 * follows from it, and — where a directive's regex may be the cause — the
 * regex-suspect list the worker posted before its run, cut to the response
 * budget: one suspect per regex directive, so a conf of many large patterns
 * lists megabytes of them. Flagged patterns sort first and survive the cut.
 */
function timeoutFailure(err: WorkerTimeoutError, context: TimeoutContext): ToolText {
  const { message, guidance, listSuspects } = timeoutAdvice(err, context);
  const base = {
    error: 'timeout',
    budget_ms: err.budgetMs,
    ...(err.progress ? { progress: err.progress } : {}),
    message,
  };
  if (!listSuspects || !err.suspects) return json({ ...base, guidance }, true);
  const { suspects, total } = err.suspects;
  return json(
    cutToFit(suspects, (kept) => ({
      ...base,
      regex_directives: suspects.slice(0, kept),
      ...(kept < total
        ? {
            regex_directive_count: total,
            truncation_note: `${cutNote('regex directives', kept, total)} ${CAP_NOTE}`,
          }
        : {}),
      guidance,
    })),
    true,
  );
}

/**
 * Turn a worker failure into something the agent can act on. A timeout says
 * where the run stopped, and gets the regex-suspect list when a regex may be
 * the cause (docs/engine.md's "repair rather than retry blind"), with the
 * caveat that the heuristic is structural and can miss. Running out of the
 * worker's heap gets its own error, so it reads as "too big" rather than as
 * an engine crash. Exported for tests, which reach every branch without
 * having to make a run stop in each phase.
 */
export function workerFailure(err: unknown, context: TimeoutContext): ToolText {
  if (err instanceof WorkerTimeoutError) {
    return timeoutFailure(err, context);
  }
  if (err instanceof WorkerStartTimeoutError) {
    return json(
      {
        error: 'start_timeout',
        limit_ms: err.limitMs,
        message:
          `The sandbox worker did not start within ${err.limitMs}ms, so the input was never run. ` +
          'Start-up is the same for every call; the machine is likely overloaded.',
        guidance: 'Nothing is wrong with the input. Retry shortly, with fewer calls at once.',
      },
      true,
    );
  }
  if (err instanceof WorkerOutOfMemoryError) {
    // No regex-suspect list here: memory is exhausted by volume — how much
    // sample went in, how many events and fields came out, snapshots — far
    // more often than by any one pattern, and pointing at regexes would send
    // the agent after the wrong thing.
    return json(
      {
        error: 'out_of_memory',
        heap_limit_mb: err.limits.maxOldGenerationSizeMb,
        message:
          `The run exceeded the sandbox's ${err.limits.maxOldGenerationSizeMb}MB heap limit and ` +
          'was terminated. The server itself is unaffected.',
        guidance:
          'Reduce what the run has to hold: a smaller raw sample, include_snapshots=false, ' +
          'fewer layers, or a LINE_BREAKER that splits the sample into more than one huge ' +
          'event. The limit is fixed; retrying the same input will fail the same way.',
      },
      true,
    );
  }
  if (err instanceof WorkerBusyError) {
    // Refused before queuing: the input may be fine, the server is
    // just full. Said plainly so the agent waits rather than edits its conf.
    return json(
      {
        error: 'busy',
        max_concurrent: err.maxConcurrent,
        max_queued: err.maxQueued,
        message: err.message,
        guidance:
          'Nothing is wrong with the input. Wait for in-flight calls to finish and retry; ' +
          'issue fewer calls at once.',
      },
      true,
    );
  }
  if (err instanceof WorkerCancelledError) {
    // Over MCP nobody reads this: the SDK drops the response to a cancelled
    // request. It exists for direct callers of the handlers, and so a
    // cancellation is never mistaken for an engine failure in a log.
    return json(
      {
        error: 'cancelled',
        started: err.started,
        message: err.message,
      },
      true,
    );
  }
  // The raw error stays on the server's stderr. For a worker that failed to
  // load or was refused by the permission model it names absolute paths
  // (\`Cannot find module '/…/dist/simulateWorker.js'\`, ERR_ACCESS_DENIED),
  // which are the server's business, not the agent's.
  console.error('propslab MCP server: engine failure:', err);
  return json(
    {
      error: 'engine_failure',
      message: 'The engine failed on this input without producing a result. The details are in the ' + "server's log.",
      guidance:
        'This is a fault in the server or the simulator, not a problem the conf can fix. ' +
        'Please report it with the input if you can.',
    },
    true,
  );
}
