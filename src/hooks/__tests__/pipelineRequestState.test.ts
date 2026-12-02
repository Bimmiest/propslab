// ---------------------------------------------------------------------------
// pipelineRequestState.test.ts
// The transition function of the pipeline's request state: each rule about
// which phase can follow which, and the events that a phase does not accept.
// ---------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  INITIAL_REQUEST_STATE,
  MAX_WORKER_RETRIES,
  latestRequestId,
  transition,
  type RequestEvent,
  type RequestPhase,
  type RequestState,
} from '../pipelineRequestState';
import type { PipelineWorkerRequest } from '../../workers/pipelineWorker';

const META = { index: 'main', host: 'h', source: 's', sourcetype: 'test' };
const INPUTS = { propsConf: '[test]\n', transformsConf: '', metadata: META };

function request(id: number): PipelineWorkerRequest {
  return { id, rawData: 'one', metadata: META, propsConfText: '[test]\n', transformsConfText: '', latestOnly: true };
}

function sent(id: number, at = 0): RequestEvent {
  return { type: 'sent', request: request(id), inputs: INPUTS, at };
}

/** Apply the events in order. */
function after(state: RequestState, ...events: RequestEvent[]): RequestState {
  return events.reduce(transition, state);
}

/** The events that take a new request 1 to each phase, by the shortest path. */
const PATHS: Record<RequestPhase, RequestEvent[]> = {
  running: [sent(1)],
  unrun: [sent(1), { type: 'timedOut', id: 1, loaded: false }],
  replaying: [sent(1), { type: 'crashed', id: 1 }],
  inline: [sent(1), { type: 'noWorker', id: 1 }],
  done: [sent(1), { type: 'answered', id: 1 }],
  stopped: [sent(1), { type: 'timedOut', id: 1, loaded: true }],
};

function inPhase(phase: RequestPhase): RequestState {
  const state = after(INITIAL_REQUEST_STATE, ...PATHS[phase]);
  expect(state.phase).toBe(phase);
  return state;
}

/** Each event that names a request, for request `id`. */
function eventsFor(id: number): RequestEvent[] {
  return [
    { type: 'answered', id },
    { type: 'timedOut', id, loaded: true },
    { type: 'timedOut', id, loaded: false },
    { type: 'crashed', id },
    { type: 'loadFailed', id },
    { type: 'noWorker', id },
    { type: 'ranInline', id },
  ];
}

const PHASES = Object.keys(PATHS) as RequestPhase[];
const WORKER_PHASES: RequestPhase[] = ['running', 'unrun', 'replaying'];

describe('transition', () => {
  it('starts with no request, id 0 and a clear retry budget', () => {
    expect(INITIAL_REQUEST_STATE).toEqual({ phase: 'idle', retries: 0 });
    expect(latestRequestId(INITIAL_REQUEST_STATE)).toBe(0);
  });

  describe('sent', () => {
    it('records the request, its inputs and its start time, and runs it', () => {
      const state = transition(INITIAL_REQUEST_STATE, sent(1, 42));
      expect(state).toEqual({ phase: 'running', retries: 0, request: request(1), inputs: INPUTS, startedAt: 42 });
      expect(latestRequestId(state)).toBe(1);
    });

    it.each(PHASES)('supersedes a request that is %s', (phase) => {
      const state = transition(inPhase(phase), sent(2));
      expect(state.phase).toBe('running');
      expect(latestRequestId(state)).toBe(2);
    });

    it('does not clear the retry budget (ADR 0014)', () => {
      const replaying = inPhase('replaying');
      expect(replaying.retries).toBe(1);
      expect(transition(replaying, sent(2)).retries).toBe(1);
    });
  });

  describe('an event the state does not accept returns the same state', () => {
    it.each(eventsFor(1))('$type before the first request', (event) => {
      expect(transition(INITIAL_REQUEST_STATE, event)).toBe(INITIAL_REQUEST_STATE);
    });

    it.each(PHASES)('each event for a superseded request, while the latest is %s', (phase) => {
      const state = inPhase(phase);
      for (const event of eventsFor(0)) expect(transition(state, event)).toBe(state);
      for (const event of eventsFor(2)) expect(transition(state, event)).toBe(state);
    });

    it.each(['done', 'stopped'] as const)('each event for a request that is %s', (phase) => {
      const state = inPhase(phase);
      for (const event of eventsFor(1)) expect(transition(state, event)).toBe(state);
    });

    it('each worker event for a request that runs inline', () => {
      const state = inPhase('inline');
      for (const event of eventsFor(1).filter((e) => e.type !== 'ranInline')) {
        expect(transition(state, event)).toBe(state);
      }
    });

    it.each(['running', 'unrun', 'replaying', 'done', 'stopped'] as const)(
      'ranInline for a request that is %s and was not handed to the inline run',
      (phase) => {
        const state = inPhase(phase);
        expect(transition(state, { type: 'ranInline', id: 1 })).toBe(state);
      },
    );
  });

  describe('answered', () => {
    it.each(WORKER_PHASES)('finishes a request that is %s, and clears the retry budget', (phase) => {
      const state = transition(inPhase(phase), { type: 'answered', id: 1 });
      expect(state).toMatchObject({ phase: 'done', retries: 0, inputs: INPUTS });
    });

    it('clears a budget that an earlier request charged', () => {
      const state = after(inPhase('replaying'), sent(2), { type: 'answered', id: 2 });
      expect(state).toMatchObject({ phase: 'done', retries: 0 });
    });
  });

  describe('timedOut', () => {
    it.each(WORKER_PHASES)('stops a request that is %s when its worker had loaded', (phase) => {
      const state = transition(inPhase(phase), { type: 'timedOut', id: 1, loaded: true });
      expect(state).toMatchObject({ phase: 'stopped', retries: 0 });
    });

    it.each(['running', 'unrun'] as const)(
      'marks a request that is %s unrun when its worker had not loaded',
      (phase) => {
        const before = inPhase(phase);
        const state = transition(before, { type: 'timedOut', id: 1, loaded: false });
        expect(state).toMatchObject({ phase: 'unrun', retries: 0 });
        expect(state).not.toBe(before);
      },
    );

    it('before load, leaves a replay a replay and the retry budget charged (#421)', () => {
      const before = inPhase('replaying');
      const state = transition(before, { type: 'timedOut', id: 1, loaded: false });
      expect(state).toMatchObject({ phase: 'replaying', retries: 1 });
      expect(state).not.toBe(before);
    });

    it('before load, leaves a budget that an earlier request charged', () => {
      const state = after(inPhase('replaying'), sent(2), { type: 'timedOut', id: 2, loaded: false });
      expect(state).toMatchObject({ phase: 'unrun', retries: 1 });
    });
  });

  describe('crashed', () => {
    it.each(['running', 'unrun'] as const)('replays a request that is %s, and charges the budget', (phase) => {
      const state = transition(inPhase(phase), { type: 'crashed', id: 1 });
      expect(state).toMatchObject({ phase: 'replaying', retries: 1 });
    });

    it('stops a replay that crashes too, and clears the budget', () => {
      expect(MAX_WORKER_RETRIES).toBe(1);
      const state = transition(inPhase('replaying'), { type: 'crashed', id: 1 });
      expect(state).toMatchObject({ phase: 'stopped', retries: 0 });
    });

    it('stops a new request with no replay when an earlier request spent the budget (ADR 0014)', () => {
      const state = after(inPhase('replaying'), sent(2), { type: 'crashed', id: 2 });
      expect(state).toMatchObject({ phase: 'stopped', retries: 0 });
    });
  });

  describe('noWorker', () => {
    it.each(['running', 'unrun'] as const)('hands a request that is %s to the inline run', (phase) => {
      const state = transition(inPhase(phase), { type: 'noWorker', id: 1 });
      expect(state).toMatchObject({ phase: 'inline', retries: 0 });
    });

    it('stops a replay (#326)', () => {
      const state = transition(inPhase('replaying'), { type: 'noWorker', id: 1 });
      expect(state).toMatchObject({ phase: 'stopped', retries: 0 });
    });

    it('hands a new request to the inline run, and leaves a budget that an earlier request charged', () => {
      const state = after(inPhase('replaying'), sent(2), { type: 'noWorker', id: 2 });
      expect(state).toMatchObject({ phase: 'inline', retries: 1 });
    });
  });

  describe('loadFailed', () => {
    it.each(['running', 'unrun'] as const)('hands a request that is %s to the inline run', (phase) => {
      const state = transition(inPhase(phase), { type: 'loadFailed', id: 1 });
      expect(state).toMatchObject({ phase: 'inline', retries: 0 });
    });

    it('stops a replay (#326)', () => {
      const state = transition(inPhase('replaying'), { type: 'loadFailed', id: 1 });
      expect(state).toMatchObject({ phase: 'stopped', retries: 0 });
    });

    it('stops a new request while an earlier request has the budget charged', () => {
      const state = after(inPhase('replaying'), sent(2), { type: 'loadFailed', id: 2 });
      expect(state).toMatchObject({ phase: 'stopped', retries: 0 });
    });
  });

  describe('ranInline', () => {
    it('finishes a request that was handed to the inline run, and leaves the budget', () => {
      const state = after(inPhase('replaying'), sent(2), { type: 'noWorker', id: 2 }, { type: 'ranInline', id: 2 });
      expect(state).toMatchObject({ phase: 'done', retries: 1 });
    });
  });

  describe('a request that crashed a worker never gets to the inline run (#326, #421)', () => {
    /**
     * Each state that request 1 can get to from `start` with the events that
     * name it. `sent` is left out: a new request has crashed nothing.
     */
    function reachable(start: RequestState): RequestState[] {
      const seen = new Map<string, RequestState>();
      const queue = [start];
      for (let state = queue.pop(); state; state = queue.pop()) {
        const key = `${state.phase}/${state.retries}`;
        if (seen.has(key)) continue;
        seen.set(key, state);
        for (const event of eventsFor(1)) queue.push(transition(state, event));
      }
      return [...seen.values()];
    }

    it('from a replay, with any sequence of events', () => {
      const phases = reachable(inPhase('replaying')).map((s) => s.phase);
      expect(phases).not.toContain('inline');
      expect(phases).not.toContain('running');
      expect(phases).not.toContain('unrun');
      expect(new Set(phases)).toEqual(new Set(['replaying', 'done', 'stopped']));
    });

    it('while a request that crashed nothing can', () => {
      expect(reachable(inPhase('running')).map((s) => s.phase)).toContain('inline');
    });
  });
});
