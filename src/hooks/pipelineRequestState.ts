/**
 * The state of the pipeline's latest request, and the one function that
 * changes it. `useProcessingPipeline` sends an event for each thing that
 * happens to the request and acts on the state that comes back, so a rule
 * about which state can follow which is here and nowhere else.
 *
 * No React, no worker and no store here: the function is pure.
 */

import type { PipelineInputs } from '../store/useAppStore';
import type { PipelineWorkerRequest } from '../workers/pipelineWorker';

/**
 * How many times the pipeline may restart the worker after a crash and replay
 * the request. A request that itself crashes the worker (an input that runs it
 * out of memory, for example) would otherwise restart and replay without end.
 */
export const MAX_WORKER_RETRIES = 1;

/** Where the latest request is. */
export type RequestPhase =
  /** Posted to a worker and not settled. It has crashed nothing. */
  | 'running'
  /** Timed out before its worker had loaded, so no code ran it. It has crashed nothing. */
  | 'unrun'
  /**
   * It crashed a worker, and its replay is not settled. No event takes this
   * phase to `inline`: on the tab's own thread the input would have no
   * watchdog (#326, #421).
   */
  | 'replaying'
  /** Handed to the tab's own thread, because no worker could take it. */
  | 'inline'
  /** Answered by a worker, or run inline. */
  | 'done'
  /** Given up on: it hung or crashed a worker. It is not replayed again and never run inline. */
  | 'stopped';

/** The state of the pipeline's requests: the latest request, and the retry budget that outlives it. */
export type RequestState =
  | {
      /** No request was sent yet. */
      readonly phase: 'idle';
      readonly retries: number;
    }
  | {
      readonly phase: RequestPhase;
      /**
       * The crashes that the retry budget is charged with. A new request does
       * not clear it: only an answer or a stop does. See
       * docs/adr/0014-pipeline-worker-failure-policy.md.
       */
      readonly retries: number;
      readonly request: PipelineWorkerRequest;
      /** The configuration of the request, recorded beside its answer for the tabs that describe the run (#879). */
      readonly inputs: PipelineInputs;
      /** When the request was sent, as `performance.now()` gave it. */
      readonly startedAt: number;
    };

/**
 * What can happen to a request. Each event other than `sent` names its request
 * by `id`, and applies only to the latest request.
 */
export type RequestEvent =
  /** A new request supersedes the latest one. */
  | {
      readonly type: 'sent';
      readonly request: PipelineWorkerRequest;
      readonly inputs: PipelineInputs;
      readonly at: number;
    }
  /** A worker answered the request, with a result or with an error. */
  | { readonly type: 'answered'; readonly id: number }
  /** The watchdog of the request fired. `loaded` says whether its worker had loaded. */
  | { readonly type: 'timedOut'; readonly id: number; readonly loaded: boolean }
  /** A worker that had loaded died while it ran the request. */
  | { readonly type: 'crashed'; readonly id: number }
  /** The worker of the request did not load, and no worker is left to send the request to again. */
  | { readonly type: 'loadFailed'; readonly id: number }
  /** No worker could take the request. */
  | { readonly type: 'noWorker'; readonly id: number }
  /** The engine loaded on the tab's own thread, and the inline run of the request starts. */
  | { readonly type: 'ranInline'; readonly id: number };

/** The state before the first request. */
export const INITIAL_REQUEST_STATE: RequestState = { phase: 'idle', retries: 0 };

/** The id of the latest request, or 0 before the first request. */
export function latestRequestId(state: RequestState): number {
  return state.phase === 'idle' ? 0 : state.request.id;
}

/**
 * The state after `event`. An event that the state does not accept returns
 * `state` itself, the same object: an event for a request that is not the
 * latest, or an event that the phase of the latest request does not permit.
 * An accepted event always returns a new object.
 */
export function transition(state: RequestState, event: RequestEvent): RequestState {
  if (event.type === 'sent') {
    // The retry budget stays: a worker that crashed gets no new budget from the next edit.
    return {
      phase: 'running',
      retries: state.retries,
      request: event.request,
      inputs: event.inputs,
      startedAt: event.at,
    };
  }
  if (state.phase === 'idle' || event.id !== state.request.id) return state;
  const { phase } = state;

  if (event.type === 'ranInline') return phase === 'inline' ? { ...state, phase: 'done' } : state;

  // After these phases no worker has the request, so no worker event can be about it.
  if (phase === 'inline' || phase === 'done' || phase === 'stopped') return state;
  const stopped: RequestState = { ...state, phase: 'stopped', retries: 0 };

  switch (event.type) {
    case 'answered':
      // An answer shows that the request is not poison, so the retry budget is clear.
      return { ...state, phase: 'done', retries: 0 };
    case 'timedOut':
      if (event.loaded) return stopped;
      // No code ran the request, so the timeout says nothing about its
      // patterns. It also does not undo a crash: a replay stays a replay, and
      // the retry budget stays charged (#421).
      return { ...state, phase: phase === 'replaying' ? 'replaying' : 'unrun' };
    case 'crashed':
      return state.retries < MAX_WORKER_RETRIES
        ? { ...state, phase: 'replaying', retries: state.retries + 1 }
        : stopped;
    case 'loadFailed':
      // The budget is charged, so a worker crashed and nothing has run
      // cleanly since. A replacement that does not load does not make the
      // tab's own thread safe (#326).
      return state.retries > 0 || phase === 'replaying' ? stopped : { ...state, phase: 'inline' };
    case 'noWorker':
      return phase === 'replaying' ? stopped : { ...state, phase: 'inline' };
  }
}
