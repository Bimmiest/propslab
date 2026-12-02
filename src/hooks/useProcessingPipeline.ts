import { useCallback, useEffect, useRef, useMemo, type RefObject } from 'react';
import type { DiagnosticCode, EventMetadata } from 'propslab-engine';
import { useAppStore, type PipelineInputs } from '../store/useAppStore';
import { useDebounce } from './useDebounce';
import { PIPELINE_DEBOUNCE_MS, createManagedWorker, type ManagedWorker } from '../workers/workerLifecycle';
import type { PipelineWorkerRequest, PipelineWorkerResponse } from '../workers/pipelineWorker';
import { toViewResult } from '../utils/viewResult';
import {
  INITIAL_REQUEST_STATE,
  latestRequestId,
  transition,
  type RequestEvent,
  type RequestState,
} from './pipelineRequestState';

// Vite worker import — bundled as a separate chunk
const createWorker = () => new Worker(new URL('../workers/pipelineWorker.ts', import.meta.url), { type: 'module' });

const WORKER_TIMEOUT_MS = 5_000;
/**
 * The engine's own budget for a run, short of the watchdog: a run that spends
 * it comes back with what it did and a diagnostic, not a killed worker. It
 * also bounds a run on the main thread, which has no watchdog (#560).
 */
export const RUN_BUDGET_MS = 4_000;

// The worker's own lifecycle — construction, the ready signal, the watchdog,
// crash-vs-load classification and the load-failure cap — is
// `createManagedWorker`. This hook's policy on top of it:
//
// - Timeout: terminal error, and the input is not retried. The watchdog only
//   runs once the worker has loaded, so a slow load is a load failure, below.
// - Crash (the worker had loaded): replay once on the replacement, then a
//   terminal error. A crashed input is never run inline: on the tab's own
//   thread it would have no watchdog.
// - Load failure (it had not): resend, uncharged — no code saw the request.
//   Past MAX_WORKER_LOAD_FAILURES no worker is built and requests run inline,
//   which is what the inline fallback is for. `new Worker` does not throw when
//   its chunk cannot be fetched, so the cap is what stops such a worker being
//   rebuilt forever.
//
// `transition` (`pipelineRequestState.ts`) holds these rules. Each callback
// sends it an event and acts on the state that comes back.

/** The inputs a run was made with, to tell whether the editors have moved on since. */
interface RunInputs {
  rawData: string;
  metadata: EventMetadata;
  propsConf: string;
  transformsConf: string;
  perEventPipeline: boolean;
}

function sameRunInputs(a: RunInputs, b: RunInputs): boolean {
  return (
    a.rawData === b.rawData &&
    a.propsConf === b.propsConf &&
    a.transformsConf === b.transformsConf &&
    a.perEventPipeline === b.perEventPipeline &&
    // Field by field: editing one metadata field replaces the whole object.
    a.metadata.index === b.metadata.index &&
    a.metadata.host === b.metadata.host &&
    a.metadata.source === b.metadata.source &&
    a.metadata.sourcetype === b.metadata.sourcetype
  );
}

/** The one value that holds the state of the requests. Only `dispatch` writes it. */
type RequestStateRef = RefObject<RequestState>;

/** A state that has a request. */
type ActiveRequestState = Exclude<RequestState, { phase: 'idle' }>;

/**
 * Send `event` to the request state. The result is the new state, or null
 * when the state did not accept the event: the caller then does nothing,
 * because the event is about a superseded request.
 */
function dispatch(stateRef: RequestStateRef, event: RequestEvent): ActiveRequestState | null {
  const before = stateRef.current;
  const next = transition(before, event);
  if (next === before || next.phase === 'idle') return null;
  stateRef.current = next;
  return next;
}

/** What a run reads besides the events. */
function configOf({ propsConf, transformsConf, metadata }: PipelineInputs): PipelineInputs {
  return { propsConf, transformsConf, metadata };
}

/** The configuration of the latest request, if there is one. */
function inputsOf(state: RequestState): PipelineInputs | undefined {
  return state.phase === 'idle' ? undefined : state.inputs;
}

type AppState = ReturnType<typeof useAppStore.getState>;

/** Where the worker callbacks and the inline run deliver results. */
type StoreSinks = Pick<
  AppState,
  | 'setIsProcessing'
  | 'setLastProcessingMs'
  | 'setPipelineOnMainThread'
  | 'setProcessingResult'
  | 'setValidationDiagnostics'
>;

/** Where the worker callbacks deliver results, and how they run a request inline. */
interface PipelineSinks extends StoreSinks {
  runInline: (request: PipelineWorkerRequest) => void;
}

/** The worker callbacks' shared state: the request state, sinks, and the worker they belong to. */
interface WorkerPolicy extends PipelineSinks {
  stateRef: RequestStateRef;
  managed: ManagedWorker<PipelineWorkerRequest>;
}

function report(p: WorkerPolicy, message: string, code: DiagnosticCode = 'processor-failed'): void {
  p.setIsProcessing(false);
  p.setProcessingResult(null, inputsOf(p.stateRef.current));
  p.setValidationDiagnostics([{ level: 'error', code, message, file: 'props.conf' }]);
}

const NO_REPLACEMENT_AFTER_CRASH =
  'Worker crashed while processing this input, and no replacement worker could be started to retry it. Processing was stopped — try reducing the input size or simplifying your patterns.';

/**
 * No worker can be had for the latest request. `event` says how that came
 * about, and the transition decides: the request finishes on the tab's own
 * thread, or, when it crashed a worker, stops for good (#326, #421).
 */
function finishWithoutWorker(p: WorkerPolicy, event: RequestEvent): void {
  const next = dispatch(p.stateRef, event);
  if (next?.phase === 'inline') {
    p.runInline(next.request);
    return;
  }
  report(p, NO_REPLACEMENT_AFTER_CRASH);
}

function onResponse(p: WorkerPolicy, { id, result, error, runMs }: PipelineWorkerResponse): void {
  const state = dispatch(p.stateRef, { type: 'answered', id });
  if (!state) return;
  p.setIsProcessing(false);
  p.setPipelineOnMainThread(false);
  // The worker's own figure leaves out the wait behind earlier requests.
  p.setLastProcessingMs(runMs ?? performance.now() - state.startedAt);

  if (error || !result) {
    p.setProcessingResult(null, state.inputs);
    p.setValidationDiagnostics([
      {
        level: 'error',
        code: 'processor-failed',
        message: `Pipeline error: ${error ?? 'Unknown error'}`,
        file: 'props.conf',
      },
    ]);
    return;
  }

  p.setProcessingResult(result.result, state.inputs);
  p.setValidationDiagnostics(result.diagnostics);
}

function onTimeout(p: WorkerPolicy, request: PipelineWorkerRequest, loaded: boolean): void {
  const state = dispatch(p.stateRef, { type: 'timedOut', id: request.id, loaded });
  if (!state) return;
  if (state.phase === 'stopped') {
    report(
      p,
      `Pipeline timed out after ${WORKER_TIMEOUT_MS / 1000} s — a regex may be backtracking heavily on every event. Try simplifying your EXTRACT or TRANSFORMS pattern, or lowering its MATCH_LIMIT.`,
      'time-budget-reached',
    );
    return;
  }
  // The worker never started: run the request once the replacement has loaded.
  if (!p.managed.postWhenReady(request)) finishWithoutWorker(p, { type: 'noWorker', id: request.id });
}

function onCrash(p: WorkerPolicy, inFlight: PipelineWorkerRequest[], message: string): void {
  const before = p.stateRef.current;
  const pending = inFlight.find((r) => r.id === latestRequestId(before));
  const crashed = pending && dispatch(p.stateRef, { type: 'crashed', id: pending.id });
  if (!pending || !crashed) {
    // Nothing of ours was running, so there is no input to blame — but
    // the preview's worker died, and saying nothing would leave a
    // result on screen that nothing can refresh until the next edit.
    report(p, `Worker error: ${message || 'unknown error'}`);
    return;
  }
  // Restart once and replay — covers a transient worker crash. The
  // lifecycle arms a fresh watchdog for the replay, so a retry that also
  // hangs cannot leave isProcessing stuck.
  if (crashed.phase === 'replaying') {
    if (p.managed.post(pending)) {
      p.setIsProcessing(true);
      return;
    }
    dispatch(p.stateRef, { type: 'noWorker', id: pending.id });
  }
  // Out of retries, or no replacement could be built: either way the
  // input crashed a worker, and it is never finished inline, where it could
  // take the tab's own thread down. Later requests still reach
  // `sendRequest`, which runs them inline if no worker can be had.
  report(
    p,
    `Worker crashed ${before.retries > 0 ? 'repeatedly ' : ''}while processing this input: ${message || 'unknown error'}. Processing was stopped — try reducing the input size or simplifying your patterns.`,
  );
}

function onLoadFailure(p: WorkerPolicy, inFlight: PipelineWorkerRequest[], capped: boolean): void {
  const state = p.stateRef.current;
  const pending = inFlight.find((r) => r.id === latestRequestId(state));
  if (!pending) {
    // Nothing in flight, so nothing to report — a "Worker error" here would
    // repaint the diagnostics on every refetch. But once the cap is reached
    // no worker will come to run the latest input, so if no code has run it
    // yet, run it here rather than leave the preview on a timeout until the
    // next edit.
    if (capped && state.phase === 'unrun') finishWithoutWorker(p, { type: 'noWorker', id: state.request.id });
    return;
  }
  // Resend without charging the retry budget: no code saw it.
  if (p.managed.post(pending)) {
    p.setIsProcessing(true);
    return;
  }
  // Out of workers. A request finishes inline only while the retry budget is
  // not charged: the transition says why.
  finishWithoutWorker(p, { type: 'loadFailed', id: pending.id });
}

/**
 * Build the pipeline's managed worker with this hook's policy. `sendRequest`
 * forgets every earlier request, so the one request these callbacks are handed
 * is always the latest.
 */
function createPipelineWorker(stateRef: RequestStateRef, sinks: PipelineSinks): ManagedWorker<PipelineWorkerRequest> {
  // The callbacks close over `policy`, which exists before any of them can fire.
  const managed = createManagedWorker<PipelineWorkerRequest, PipelineWorkerResponse>({
    create: createWorker,
    timeoutMs: WORKER_TIMEOUT_MS,
    onResponse: (response) => onResponse(policy, response),
    onTimeout: (request, _others, loaded) => onTimeout(policy, request, loaded),
    onCrash: (inFlight, message) => onCrash(policy, inFlight, message),
    onLoadFailure: (inFlight, capped) => onLoadFailure(policy, inFlight, capped),
  });
  const policy: WorkerPolicy = { ...sinks, stateRef, managed };
  return managed;
}

/**
 * Run a request on the calling thread. The fallback for when a worker cannot
 * be constructed at all — no `Worker` (tests, SSR), a CSP that forbids worker
 * scripts, a failed chunk fetch — so the preview still produces output there
 * rather than sitting on "No data yet" with nothing to say why.
 * `useWorkerRequest` makes the same trade for the live-matching hooks.
 * A failed chunk fetch does not actually throw from `new Worker`; it surfaces
 * later as an `error` event, and reaches this path through the load-failure
 * cap instead. A request whose worker crashed never does.
 *
 * What is given up is the watchdog. The run budget still stops a runaway
 * regex, but only between matches, so the tab freezes for up to the budget and
 * the last match. That is the cost of producing output at all in an
 * environment that will not run a worker, and the browsers this ships to
 * always can.
 *
 * The engine is imported dynamically so the main bundle does not carry a
 * second copy of it for a path the browser normally never takes; the worker
 * chunk already has one.
 */
function runPipelineInline(request: PipelineWorkerRequest, stateRef: RequestStateRef, sinks: StoreSinks): void {
  const isLatest = () => request.id === latestRequestId(stateRef.current);
  sinks.setIsProcessing(true);
  // For the status bar: no watchdog covers this run (#403).
  sinks.setPipelineOnMainThread(true);
  import('../workers/pipeline')
    .then(({ runPipeline }) => {
      const state = dispatch(stateRef, { type: 'ranInline', id: request.id });
      if (!state) return; // superseded while loading
      const output = runPipeline(
        request.rawData,
        request.metadata,
        request.propsConfText,
        request.transformsConfText,
        request.options,
      );
      sinks.setLastProcessingMs(performance.now() - state.startedAt);
      sinks.setProcessingResult(toViewResult(output.result), state.inputs);
      sinks.setValidationDiagnostics(output.diagnostics);
    })
    .catch((err: unknown) => {
      if (!isLatest()) return;
      sinks.setProcessingResult(null, inputsOf(stateRef.current));
      sinks.setValidationDiagnostics([
        {
          level: 'error',
          code: 'processor-failed',
          message: `Pipeline error: ${err instanceof Error ? err.message : String(err)}`,
          file: 'props.conf',
        },
      ]);
    })
    .finally(() => {
      if (isLatest()) sinks.setIsProcessing(false);
    });
}

/**
 * Ctrl/Cmd+Enter runs the pipeline in manual-apply mode, wherever focus is
 * (#492). Capture phase, and the event stops here, as for the command palette's
 * Ctrl+K: Monaco binds Ctrl+Enter ("insert line below") on its own element. In
 * auto mode there is nothing to run, so the key is left to the editor.
 */
function useRunShortcut(manualApply: boolean): void {
  useEffect(() => {
    if (!manualApply) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      // The status bar's Run button is disabled mid-run; so is this.
      const state = useAppStore.getState();
      if (!e.repeat && !state.isProcessing) state.triggerManualRun();
    }
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [manualApply]);
}

/** The store's setters for a run, as one object that stays the same between renders. */
function useStoreSinks(): StoreSinks {
  const setIsProcessing = useAppStore((s) => s.setIsProcessing);
  const setLastProcessingMs = useAppStore((s) => s.setLastProcessingMs);
  const setPipelineOnMainThread = useAppStore((s) => s.setPipelineOnMainThread);
  const setProcessingResult = useAppStore((s) => s.setProcessingResult);
  const setValidationDiagnostics = useAppStore((s) => s.setValidationDiagnostics);
  return useMemo(
    () => ({
      setIsProcessing,
      setLastProcessingMs,
      setPipelineOnMainThread,
      setProcessingResult,
      setValidationDiagnostics,
    }),
    [setIsProcessing, setLastProcessingMs, setPipelineOnMainThread, setProcessingResult, setValidationDiagnostics],
  );
}

export function useProcessingPipeline() {
  const rawData = useAppStore((s) => s.rawData);
  const metadata = useAppStore((s) => s.metadata);
  const propsConf = useAppStore((s) => s.propsConf);
  const transformsConf = useAppStore((s) => s.transformsConf);
  const settings = useAppStore((s) => s.settings);
  const manualRunTick = useAppStore((s) => s.manualRunTick);
  const sinks = useStoreSinks();
  const { setIsProcessing } = sinks;
  const setPipelineDirty = useAppStore((s) => s.setPipelineDirty);
  useRunShortcut(settings.manualApply);

  const workerRef = useRef<ManagedWorker<PipelineWorkerRequest> | null>(null);
  const stateRef = useRef<RequestState>(INITIAL_REQUEST_STATE);
  // What the last request was made with. In manual-apply mode the pipeline is
  // dirty when the settled inputs differ from these, not merely because the
  // inputs changed.
  const lastRunRef = useRef<RunInputs | null>(null);
  // Latest settings, for the manual-run effect (which depends only on the tick).
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Capture live inputs in a ref so the manual-run effect can read them without being a dependency.
  // Written in an effect (not during render) so the ref only ever reflects committed values.
  const liveInputsRef = useRef({ rawData, metadata, propsConf, transformsConf });
  useEffect(() => {
    liveInputsRef.current = { rawData, metadata, propsConf, transformsConf };
  }, [rawData, metadata, propsConf, transformsConf]);

  const runInline = useCallback(
    (request: PipelineWorkerRequest) => {
      runPipelineInline(request, stateRef, sinks);
    },
    [sinks],
  );

  const sendRequest = useCallback(
    (
      inputs: { rawData: string; metadata: typeof metadata; propsConf: string; transformsConf: string },
      opts: typeof settings,
    ) => {
      const id = latestRequestId(stateRef.current) + 1;
      const at = performance.now();
      lastRunRef.current = { ...inputs, perEventPipeline: opts.perEventPipeline };

      const request: PipelineWorkerRequest = {
        id,
        rawData: inputs.rawData,
        metadata: inputs.metadata,
        propsConfText: inputs.propsConf,
        transformsConfText: inputs.transformsConf,
        options: { perEventPipeline: opts.perEventPipeline, limits: { maxRunMs: RUN_BUDGET_MS } },
        // Each request supersedes the ones before it, so the worker skips any
        // still queued behind a newer one instead of running them all (#562).
        latestOnly: true,
      };

      // Answers to earlier requests are stale now. The worker is still running
      // them, so they keep their watchdogs, and this request's starts when the
      // worker reaches it: an edit mid-run must not charge the new input
      // for the old one's run time.
      const managed = workerRef.current;
      managed?.forget();
      dispatch(stateRef, { type: 'sent', request, inputs: configOf(inputs), at });

      if (managed?.post(request)) {
        setIsProcessing(true);
        return;
      }
      // A request that was sent just now has crashed nothing, so `noWorker`
      // takes it to the inline run.
      dispatch(stateRef, { type: 'noWorker', id });
      runInline(request);
    },
    [runInline, setIsProcessing],
  );

  // Build the worker once; the lifecycle rebuilds it after a failure.
  useEffect(() => {
    const managed = createPipelineWorker(stateRef, { ...sinks, runInline });
    workerRef.current = managed;
    managed.ensure();

    return () => {
      managed.dispose();
      workerRef.current = null;
    };
  }, [runInline, sinks]);

  const inputs = useMemo(
    () => ({ rawData, metadata, propsConf, transformsConf }),
    [rawData, metadata, propsConf, transformsConf],
  );

  const debouncedInputs = useDebounce(inputs, PIPELINE_DEBOUNCE_MS);

  // Auto-run effect: fires on debounced input changes when manual apply is OFF.
  //
  // In manual-apply mode it only decides whether there is anything to apply, by
  // comparing the settled inputs with the ones the last run used — not on
  // every debounced change, or typing and clicking "Run" within the debounce
  // window would re-raise the flag for inputs that run already used.
  useEffect(() => {
    if (settings.manualApply) {
      const last = lastRunRef.current;
      setPipelineDirty(
        last === null || !sameRunInputs(last, { ...debouncedInputs, perEventPipeline: settings.perEventPipeline }),
      );
      return;
    }
    sendRequest(debouncedInputs, settings);
  }, [debouncedInputs, settings, sendRequest, setPipelineDirty]);

  // Manual-run effect: fires when the user clicks "Run pipeline".
  // manualRunTick is only incremented by triggerManualRun() in the store.
  //
  // `settings` is read through a ref: the effect depends only on the tick, and
  // a manual run uses the settings current at the click.
  useEffect(() => {
    if (manualRunTick === 0) return; // skip the initial mount
    sendRequest(liveInputsRef.current, settingsRef.current);
    // `triggerManualRun` already cleared the flag, but when the debounce settles
    // in the same commit as the click the effect above ran first, against the
    // previous run's inputs. This run used the live inputs, so nothing is
    // pending.
    setPipelineDirty(false);
  }, [manualRunTick, sendRequest, setPipelineDirty]);
}
