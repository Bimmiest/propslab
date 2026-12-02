import { existsSync, mkdtempSync, readFileSync, readlinkSync } from 'node:fs';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MAX_CONCURRENT_WORKERS,
  DEFAULT_MAX_QUEUED_CALLS,
  DEFAULT_REGEX_MEMORY_BYTES,
  runInWorker,
  Semaphore,
  WorkerBusyError,
  WorkerCancelledError,
  WorkerOutOfMemoryError,
  WorkerStartTimeoutError,
  WorkerTimeoutError,
} from '../runInWorker';
import type { WorkerRequest } from '../protocol';
import { handleSimulate } from '../tools';
import { stripHeapSizeFlags, stripHeapSizeFlagsFromNodeOptions, tokenizeNodeOptions } from '../heapFlags';
import { REGEXP_FALLBACK_FLAGS } from '../v8Flags';
import { adoptPresetPermission, permissionFlags } from '../permissionFlags';
import { resultText } from './resultText';

/**
 * The sandbox's non-timeout bounds — heap limit, concurrency cap — and the
 * launcher's signal handling. Fixture workers stand in for the engine where
 * the property under test is about the worker plumbing, not about what any
 * particular conf costs to run.
 */
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const OOM_WORKER = fixture('oomWorker.cjs');
const SLEEP_WORKER = fixture('sleepWorker.cjs');
const LOG_WORKER = fixture('logWorker.cjs');
const ENV_WORKER = fixture('envWorker.cjs');
const LAUNCHER = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
// Outside every directory the permission tests allow.
const PACKAGE_JSON = fileURLToPath(new URL('../../package.json', import.meta.url));

// The fixtures read only what they need out of workerData, so the request is
// a stand-in rather than a real engine op.
const sleep = (ms: number) => ({ ms }) as unknown as WorkerRequest;

// Small enough that the fixture hits it in milliseconds.
const TINY_HEAP = { maxOldGenerationSizeMb: 16, maxYoungGenerationSizeMb: 4 };

interface SleepResult {
  startedAt: number;
  endedAt: number;
}

// A heap-size flag on THIS process (e.g. NODE_OPTIONS=--max-old-space-size=…)
// overrides every worker's resourceLimits, which is exactly why the launcher
// strips them — but vitest is not started through the launcher, so here the
// limit cannot be observed. Skipped rather than failed: the launcher test
// below covers the stripping itself.
const heapFlagsInEffect =
  stripHeapSizeFlags(process.execArgv).length !== process.execArgv.length ||
  stripHeapSizeFlagsFromNodeOptions(process.env['NODE_OPTIONS'] ?? '') !== (process.env['NODE_OPTIONS'] ?? '');

describe.skipIf(heapFlagsInEffect)('worker heap limit', () => {
  it('maps ERR_WORKER_OUT_OF_MEMORY to WorkerOutOfMemoryError', async () => {
    const run = runInWorker(sleep(0), 10_000, {
      workerPath: OOM_WORKER,
      resourceLimits: TINY_HEAP,
      limiter: new Semaphore(1),
    });
    await expect(run).rejects.toBeInstanceOf(WorkerOutOfMemoryError);
    await expect(run).rejects.toMatchObject({ limits: TINY_HEAP });
  }, 20_000);

  it('reports an out-of-memory run as a structured tool error', async () => {
    const result = await handleSimulate(
      {
        raw: 'x\n',
        sourcetype: 'st',
        index: 'main',
        host: 'localhost',
        source: '/var/log/x',
        props_conf: '',
        transforms_conf: '',
        per_event_pipeline: false,
        capture_offsets: false,
        include_snapshots: false,
        max_events: 20,
        timeout_ms: 10_000,
      },
      { workerPath: OOM_WORKER, resourceLimits: TINY_HEAP, limiter: new Semaphore(1) },
    );
    expect(result.isError).toBe(true);
    const out = JSON.parse(resultText(result));
    expect(out.error).toBe('out_of_memory');
    expect(out.heap_limit_mb).toBe(16);
    expect(out.guidance).toMatch(/smaller raw sample/);
  }, 20_000);
});

describe('concurrency cap', () => {
  it('defaults to between one and four workers', () => {
    expect(DEFAULT_MAX_CONCURRENT_WORKERS).toBeGreaterThanOrEqual(1);
    expect(DEFAULT_MAX_CONCURRENT_WORKERS).toBeLessThanOrEqual(4);
  });

  it('never runs more workers than the cap, and queues the rest', async () => {
    const limiter = new Semaphore(2);
    let peakActive = 0;
    let peakQueued = 0;
    const sample = setInterval(() => {
      peakActive = Math.max(peakActive, limiter.active);
      peakQueued = Math.max(peakQueued, limiter.queued);
    }, 5);
    try {
      const runs = await Promise.all(
        Array.from({ length: 5 }, () =>
          runInWorker<SleepResult>(sleep(150), 10_000, { workerPath: SLEEP_WORKER, limiter }),
        ),
      );
      // Overlap measured from inside the workers, independently of the
      // limiter's own bookkeeping.
      const overlapAt = (t: number) => runs.filter((r) => r.startedAt <= t && t < r.endedAt).length;
      expect(Math.max(...runs.map((r) => overlapAt(r.startedAt)))).toBeLessThanOrEqual(2);
      expect(peakActive).toBe(2);
      expect(peakQueued).toBeGreaterThanOrEqual(1);
    } finally {
      clearInterval(sample);
    }
    // Slots free on the worker's exit, which trails its answer slightly.
    await vi.waitFor(() => expect(limiter.active).toBe(0));
    expect(limiter.queued).toBe(0);
  }, 20_000);

  it('does not count queued time against the wall-clock budget', async () => {
    const limiter = new Semaphore(1);
    const first = runInWorker(sleep(1_500), 10_000, { workerPath: SLEEP_WORKER, limiter });
    // Queued behind ~1.5s of the first run, with a 1s budget of its own:
    // it only passes if the budget starts when its worker does.
    const second = runInWorker(sleep(50), 1_000, { workerPath: SLEEP_WORKER, limiter });
    await expect(first).resolves.toBeDefined();
    await expect(second).resolves.toBeDefined();
  }, 20_000);

  it('hands slots out first come, first served', async () => {
    const limiter = new Semaphore(1);
    const order: number[] = [];
    const release = await limiter.acquire();
    const waiters = [1, 2, 3].map(async (n) => {
      const done = await limiter.acquire();
      order.push(n);
      done();
    });
    release();
    await Promise.all(waiters);
    expect(order).toEqual([1, 2, 3]);
    expect(limiter.active).toBe(0);
  });

  // Every queued call holds its input in the server's own heap, so the
  // queue is bounded and a call past the bound is refused rather than parked.
  it('bounds the default queue at four calls per slot', () => {
    expect(DEFAULT_MAX_QUEUED_CALLS).toBe(4 * DEFAULT_MAX_CONCURRENT_WORKERS);
  });

  it('refuses a call once the queue is full, without disturbing the queue', async () => {
    const limiter = new Semaphore(1, 2);
    const release = await limiter.acquire();
    const queued = [limiter.acquire(), limiter.acquire()] as const;
    expect(limiter.queued).toBe(2);
    await expect(limiter.acquire()).rejects.toBeInstanceOf(WorkerBusyError);
    expect(limiter.queued).toBe(2);
    // The refused call took no place in line: both queued calls still get
    // their slot, in order, and room reopens as the queue drains.
    release();
    (await queued[0])();
    (await queued[1])();
    expect(limiter.active).toBe(0);
    const again = await limiter.acquire();
    again();
  });

  it('reports a full queue as a structured busy error, not an engine failure', async () => {
    const limiter = new Semaphore(1, 0);
    const release = await limiter.acquire();
    try {
      const result = await handleSimulate(
        {
          raw: 'x\n',
          sourcetype: 'st',
          index: 'main',
          host: 'localhost',
          source: '/var/log/x',
          props_conf: '',
          transforms_conf: '',
          per_event_pipeline: false,
          capture_offsets: false,
          include_snapshots: false,
          max_events: 20,
          timeout_ms: 10_000,
        },
        { workerPath: SLEEP_WORKER, limiter },
      );
      expect(result.isError).toBe(true);
      const out = JSON.parse(resultText(result));
      expect(out.error).toBe('busy');
      expect(out.max_concurrent).toBe(1);
      expect(out.max_queued).toBe(0);
    } finally {
      release();
    }
  });
});

describe('start-up (#488)', () => {
  const slowStart = (startMs: number, ms: number, ready = true) => ({ startMs, ms, ready }) as unknown as WorkerRequest;

  it('starts the budget when the worker reports ready, not when it is spawned', async () => {
    // 400ms of start-up against a 150ms budget: counted from the spawn, this
    // run would time out before it began.
    await expect(
      runInWorker<SleepResult>(slowStart(400, 20), 150, {
        workerPath: SLEEP_WORKER,
        limiter: new Semaphore(1),
      }),
    ).resolves.toBeDefined();
  }, 20_000);

  it('still times out a run that overstays its budget after start-up', async () => {
    const run = runInWorker(slowStart(0, 5_000), 150, {
      workerPath: SLEEP_WORKER,
      limiter: new Semaphore(1),
    });
    await expect(run).rejects.toBeInstanceOf(WorkerTimeoutError);
    // The fixture writes no progress, so the run reads as not yet begun.
    await expect(run).rejects.toMatchObject({ budgetMs: 150, progress: { phase: 'starting' } });
  }, 20_000);

  it('ends a worker that never reports ready at the start-up cap', async () => {
    const limiter = new Semaphore(1);
    // No stopwatch (#507): the run's own budget and the worker's sleep are both
    // 60 s, three times this test's timeout, so only the 300 ms start-up cap can
    // end the run in time.
    const run = runInWorker(slowStart(0, 60_000, false), 60_000, {
      workerPath: SLEEP_WORKER,
      limiter,
      startupLimitMs: 300,
    });
    await expect(run).rejects.toBeInstanceOf(WorkerStartTimeoutError);
    await expect(run).rejects.toMatchObject({ limitMs: 300 });
    await vi.waitFor(() => expect(limiter.active).toBe(0));
  }, 20_000);
});

describe('a worker that fails (#490)', () => {
  const simulateArgs = {
    raw: 'x\n',
    sourcetype: 'st',
    index: 'main',
    host: 'localhost',
    source: '/var/log/x',
    props_conf: '',
    transforms_conf: '',
    per_event_pipeline: false,
    capture_offsets: false,
    include_snapshots: false,
    max_events: 20,
    timeout_ms: 10_000,
  };

  it('rejects, and frees its slot, when the worker dies before it answers', async () => {
    const limiter = new Semaphore(1);
    const run = runInWorker(sleep(0), 10_000, { workerPath: fixture('exitWorker.cjs'), limiter });
    await expect(run).rejects.toThrow(/exited with code 3 before responding/);
    await vi.waitFor(() => expect(limiter.active).toBe(0));
  });

  it('reports an engine failure without the paths in the error, which go to stderr', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const workerPath of [fixture('exitWorker.cjs'), fixture('does-not-exist.cjs')]) {
      const result = await handleSimulate(simulateArgs, { workerPath, limiter: new Semaphore(1) });
      expect(result.isError).toBe(true);
      const text = resultText(result);
      expect(JSON.parse(text).error).toBe('engine_failure');
      expect(text).not.toContain(path.dirname(workerPath));
      expect(text).not.toMatch(/exited with code|Cannot find module/);
    }
    const logged = stderr.mock.calls.map((c) => c.map(String).join(' ')).join('\n');
    expect(logged).toMatch(/exited with code 3/);
    expect(logged).toContain('does-not-exist.cjs');
  });
});

describe('cancellation', () => {
  // A worker that fails the moment it is spawned. Pointed at by calls the
  // test cancels before they start: had one started anyway, it would reject
  // with a load error instead of WorkerCancelledError.
  const NEVER_SPAWN = fixture('does-not-exist.cjs');

  it('takes a queued call out of the queue without ever starting its worker', async () => {
    const limiter = new Semaphore(1);
    const first = runInWorker<SleepResult>(sleep(600), 10_000, {
      workerPath: SLEEP_WORKER,
      limiter,
    });
    const controller = new AbortController();
    const cancelled = runInWorker(sleep(0), 10_000, {
      workerPath: NEVER_SPAWN,
      limiter,
      signal: controller.signal,
    });
    const third = runInWorker<SleepResult>(sleep(0), 10_000, {
      workerPath: SLEEP_WORKER,
      limiter,
    });
    await vi.waitFor(() => expect(limiter.queued).toBe(2));

    controller.abort();
    await expect(cancelled).rejects.toBeInstanceOf(WorkerCancelledError);
    await expect(cancelled).rejects.toMatchObject({ started: false });
    // Its queue position is gone, and the slot the first run holds is untouched.
    expect(limiter.queued).toBe(1);
    expect(limiter.active).toBe(1);

    // The third call is next in line now, and gets the slot when the first frees it.
    const [a, c] = await Promise.all([first, third]);
    expect(c.startedAt).toBeGreaterThanOrEqual(a.endedAt);
    await vi.waitFor(() => expect(limiter.active).toBe(0));
    expect(limiter.queued).toBe(0);
  }, 20_000);

  it('terminates a running call promptly and frees its slot on exit', async () => {
    const limiter = new Semaphore(1);
    const controller = new AbortController();
    const running = runInWorker(sleep(60_000), 90_000, {
      workerPath: SLEEP_WORKER,
      limiter,
      signal: controller.signal,
    });
    const next = runInWorker<SleepResult>(sleep(0), 10_000, {
      workerPath: SLEEP_WORKER,
      limiter,
    });
    // runInWorker spawns the worker in the same step that takes the slot, so
    // a slot held means a worker started: cancel only then (#572).
    await vi.waitFor(() => expect(limiter.active).toBe(1));

    const abortedAt = Date.now();
    controller.abort();
    await expect(running).rejects.toBeInstanceOf(WorkerCancelledError);
    await expect(running).rejects.toMatchObject({ started: true });
    // No stopwatch (#507). Without cancellation the running call would hold its
    // slot for 60 s, three times this test's own timeout, so the queued call
    // getting to run at all shows it did not, and it can only have started after
    // the abort.
    const afterNext = await next;
    expect(afterNext.startedAt).toBeGreaterThanOrEqual(abortedAt);
    await vi.waitFor(() => expect(limiter.active).toBe(0));
  }, 20_000);

  it('gives back a slot handed over in the same tick the call is cancelled', async () => {
    const limiter = new Semaphore(1);
    const release = await limiter.acquire();
    const controller = new AbortController();
    const run = runInWorker(sleep(0), 10_000, {
      workerPath: NEVER_SPAWN,
      limiter,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(limiter.queued).toBe(1));
    // The hand-off dequeues the waiter first, so the abort finds it already
    // holding the slot; runInWorker must return it rather than spawn.
    release();
    controller.abort();
    await expect(run).rejects.toMatchObject({ name: 'WorkerCancelledError', started: false });
    expect(limiter.active).toBe(0);
  });

  it('short-circuits an already-aborted signal without taking a free slot', async () => {
    const limiter = new Semaphore(1);
    const run = runInWorker(sleep(0), 10_000, {
      workerPath: NEVER_SPAWN,
      limiter,
      signal: AbortSignal.abort(),
    });
    await expect(run).rejects.toBeInstanceOf(WorkerCancelledError);
    await expect(run).rejects.toMatchObject({ started: false });
    expect(limiter.active).toBe(0);
    expect(limiter.queued).toBe(0);
  });

  it('reports a cancelled call as a structured tool error, not an engine failure', async () => {
    const result = await handleSimulate(
      {
        raw: 'x\n',
        sourcetype: 'st',
        index: 'main',
        host: 'localhost',
        source: '/var/log/x',
        props_conf: '',
        transforms_conf: '',
        per_event_pipeline: false,
        capture_offsets: false,
        include_snapshots: false,
        max_events: 20,
        timeout_ms: 10_000,
      },
      { workerPath: NEVER_SPAWN, limiter: new Semaphore(1), signal: AbortSignal.abort() },
    );
    expect(result.isError).toBe(true);
    const out = JSON.parse(resultText(result));
    expect(out.error).toBe('cancelled');
    expect(out.started).toBe(false);
  });
});

describe('worker stdout', () => {
  it("goes to the server's stderr, never to stdout, which is the protocol channel", async () => {
    const written = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => String(c[0])).join('');
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      await expect(runInWorker(sleep(0), 10_000, { workerPath: LOG_WORKER, limiter: new Semaphore(1) })).resolves.toBe(
        'done',
      );
      await vi.waitFor(() => expect(written(stderr)).toContain('more stray output'));
      expect(written(stderr)).toContain('stray worker output');
      expect(written(stdout)).not.toContain('stray');
    } finally {
      stdout.mockRestore();
      stderr.mockRestore();
    }
  });
});

describe("the worker's regex memory (#568)", () => {
  const SIMULATE_WORKER = fileURLToPath(new URL('../../dist/simulateWorker.js', import.meta.url));
  // A 600,000-character event: its UTF-16 copy alone is more than a 2 MiB cap leaves.
  const request = {
    op: 'simulate',
    raw: `x=${'a'.repeat(600_000)}\n`,
    metadata: { index: 'main', host: 'h', source: 's', sourcetype: 'st' },
    propsConf: '[st]\nSHOULD_LINEMERGE = false\nTRUNCATE = 0\n',
    transformsConf: '',
    perEventPipeline: false,
    captureOffsets: false,
    maxEvents: 1,
    includeSnapshots: false,
  } as const;
  const memoryStops = async (regexMemoryBytes?: number) => {
    const out = await runInWorker<{ diagnostics: { message: string }[] }>(request, 20_000, {
      workerPath: SIMULATE_WORKER,
      limiter: new Semaphore(1),
      regexMemoryBytes,
    });
    return out.diagnostics.filter((d) => /no more memory/.test(d.message));
  };

  it('stops a match that needs more than the cap as a limit hit, with a warning, and the run completes', async () => {
    expect(await memoryStops(2 * 1024 * 1024)).not.toEqual([]);
  });

  it('has room for the same event under the default cap', async () => {
    expect(DEFAULT_REGEX_MEMORY_BYTES).toBe(256 * 1024 * 1024);
    expect(await memoryStops()).toEqual([]);
  });
});

describe('the sandbox worker environment (#568)', () => {
  it('gives a worker none of the server process environment', async () => {
    process.env['PROPSLAB_TEST_SECRET'] = 'do-not-leak';
    try {
      await expect(
        runInWorker(sleep(0), 10_000, { workerPath: ENV_WORKER, limiter: new Semaphore(1) }),
      ).resolves.toEqual([]);
    } finally {
      delete process.env['PROPSLAB_TEST_SECRET'];
    }
  });
});

describe('heap-size flag stripping', () => {
  it('drops heap-size flags from execArgv in every spelling node accepts', () => {
    expect(
      stripHeapSizeFlags([
        '--max-old-space-size=8192',
        '--max_semi_space_size',
        '64',
        '--max-heap-size=100',
        '--max-old-space-size-percentage=50',
        '--enable-source-maps',
      ]),
    ).toEqual(['--enable-source-maps']);
  });

  it('edits NODE_OPTIONS in place, leaving everything else byte for byte', () => {
    expect(
      stripHeapSizeFlagsFromNodeOptions(
        '--require "/a path/x.js" --max-old-space-size=8192 --max-semi-space-size 32',
      ).trim(),
    ).toBe('--require "/a path/x.js"');
    const untouched = '--require  "/a  path/x.js"   --enable-source-maps';
    expect(stripHeapSizeFlagsFromNodeOptions(untouched)).toBe(untouched);
  });

  it('finds a flag however node would read it, quoted included (#490)', () => {
    // Node drops the quotes, so each of these is the flag, and each must go:
    // one that stays lifts every worker's heap limit.
    for (const options of [
      '"--max-old-space-size=8192"',
      '--max-old-space-size="8192"',
      '"--max-old-space-size" 8192',
      '--enable-source-maps "--max-heap-size=1"',
      '--max_semi_space_size=64',
      '--max-old-space-size-percentage=75',
    ]) {
      expect(stripHeapSizeFlagsFromNodeOptions(options), options).not.toMatch(/max.old.space|max.heap|semi.space/);
    }
    // A flag inside a quoted argument is part of that argument, not a flag.
    const inside = '--title="x --max-old-space-size=8192"';
    expect(stripHeapSizeFlagsFromNodeOptions(inside)).toBe(inside);
  });

  it('splits NODE_OPTIONS as node does', () => {
    expect(tokenizeNodeOptions('--a  "--b c" --d="e \\" f" ""').map((o) => o.value)).toEqual([
      '--a',
      '--b c',
      '--d=e " f',
      '',
    ]);
    // A tab is not a separator to node.
    expect(tokenizeNodeOptions('--a\t--b').map((o) => o.value)).toEqual(['--a\t--b']);
  });
});

describe('permission model', () => {
  // Run from the allowed directory, as the launcher runs the server: a worker
  // can read below its process's cwd regardless of the flags.
  it('lets the process and its workers read the bundle directory and nothing else', () => {
    const fixtures = path.dirname(LOG_WORKER);
    const out = execFileSync(
      process.execPath,
      [...permissionFlags(fixtures), path.join(fixtures, 'permissionProbe.cjs'), PACKAGE_JSON],
      { encoding: 'utf8', cwd: fixtures },
    );
    const denied = { inside: 'ok', outside: 'ERR_ACCESS_DENIED' };
    expect(JSON.parse(out)).toEqual({ main: denied, worker: denied });
  });

  it('refuses code generation from strings, in the process and its workers (#568)', () => {
    const fixtures = path.dirname(LOG_WORKER);
    const run = (flags: string[]) =>
      JSON.parse(
        execFileSync(process.execPath, [...flags, path.join(fixtures, 'codegenProbe.cjs')], {
          encoding: 'utf8',
          cwd: fixtures,
        }),
      ) as Record<'main' | 'worker', string>;
    expect(run(permissionFlags(fixtures))).toEqual({ main: 'EvalError', worker: 'EvalError' });
    expect(run([])).toEqual({ main: 'ok', worker: 'ok' });
  });

  it('refuses writes, child processes and native addons, in the process and its workers (#490)', () => {
    const fixtures = path.dirname(LOG_WORKER);
    const target = path.join(mkdtempSync(path.join(os.tmpdir(), 'propslab-perm-')), 'written');
    const run = (flags: string[]) =>
      JSON.parse(
        execFileSync(process.execPath, [...flags, path.join(fixtures, 'permissionDenials.cjs'), target], {
          encoding: 'utf8',
          cwd: fixtures,
        }),
      ) as Record<'main' | 'worker', Record<'write' | 'spawn' | 'addon', string>>;
    const refused = { write: 'ERR_ACCESS_DENIED', spawn: 'ERR_ACCESS_DENIED', addon: 'ERR_DLOPEN_DISABLED' };
    expect(run(permissionFlags(fixtures))).toEqual({ main: refused, worker: refused });
    expect(existsSync(target)).toBe(false);
    // The same attempts without the flags: the write and spawn succeed, and
    // the addon fails only because there is no such file.
    const out = run([]);
    for (const thread of [out.main, out.worker]) {
      expect(thread.write).toBe('ok');
      expect(thread.spawn).toBe('ok');
      expect(thread.addon).not.toBe('ERR_DLOPEN_DISABLED');
    }
  });

  describe('when node was started under --permission already (#490)', () => {
    const DIST = '/opt/propslab/dist';
    const adopt = (execArgv: string[], nodeOptions = '', cwd = '/home/me') => {
      const moves: string[] = [];
      const warnings = adoptPresetPermission(DIST, {
        execArgv,
        nodeOptions,
        cwd: () => cwd,
        chdir: (dir) => moves.push(dir),
      });
      return { warnings, moves };
    };

    it("moves to the bundle directory and is quiet about the launcher's own grants", () => {
      expect(adopt(permissionFlags(DIST))).toEqual({ warnings: [], moves: [DIST] });
      expect(adopt(permissionFlags(DIST), '', DIST)).toEqual({ warnings: [], moves: [] });
    });

    it('names every grant beyond its own, from the command line and NODE_OPTIONS', () => {
      const { warnings, moves } = adopt(
        ['--permission', '--allow-fs-read=*', '--allow-worker'],
        '"--allow-child-process" --max-old-space-size=64',
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/--allow-fs-read=\* --allow-child-process; those grants apply/);
      expect(moves).toEqual([DIST]);
    });

    it('says so when it cannot leave the working directory', () => {
      const warnings = adoptPresetPermission('refuse', {
        execArgv: [],
        nodeOptions: '',
        cwd: () => '/home/me',
        chdir: () => {
          throw Object.assign(new Error('no'), { code: 'ERR_ACCESS_DENIED' });
        },
      });
      expect(warnings).toEqual([
        expect.stringMatching(
          /cannot change to refuse \(ERR_ACCESS_DENIED\); sandbox workers can read anything below \/home\/me/,
        ),
      ]);
    });
  });

  it('is not what makes the probe fail: without the flags, both reads succeed', () => {
    const fixtures = path.dirname(LOG_WORKER);
    const out = execFileSync(process.execPath, [path.join(fixtures, 'permissionProbe.cjs'), PACKAGE_JSON], {
      encoding: 'utf8',
    });
    const allowed = { inside: 'ok', outside: 'ok' };
    expect(JSON.parse(out)).toEqual({ main: allowed, worker: allowed });
  });
});

// The launcher re-execs node, so a client holds the pid of a shim, not of the
// server, which names its pid when it starts listening. Tests that read /proc
// run on Linux; those that rely on POSIX signals skip Windows, where killing
// a process is TerminateProcess and no handler runs. The rest run everywhere
// CI does (#568).
const onLinux = process.platform === 'linux';
const onWindows = process.platform === 'win32';
describe('launcher', () => {
  const startLauncher = (extraEnv: Record<string, string> = {}, nodeArgs: string[] = []) =>
    new Promise<{ launcher: ReturnType<typeof spawn>; serverPid: number }>((resolve, reject) => {
      const env = { ...process.env, ...extraEnv };
      delete env['PROPSLAB_MCP_NO_REEXEC'];
      const launcher = spawn(process.execPath, [...nodeArgs, LAUNCHER], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env,
      });
      let stderr = '';
      launcher.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
        const listening = /listening on stdio \(pid (\d+)\)/.exec(stderr);
        if (listening) resolve({ launcher, serverPid: Number(listening[1]) });
      });
      launcher.once('exit', () => reject(new Error(`launcher exited early: ${stderr}`)));
    });

  const exitOf = (proc: ReturnType<typeof spawn>) =>
    new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) =>
      proc.once('exit', (code, signal) => resolve({ code, signal })),
    );

  const isAlive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it.skipIf(onWindows)(
    'forwards SIGTERM to the server rather than orphaning it',
    async () => {
      const { launcher, serverPid } = await startLauncher();
      const exited = exitOf(launcher);
      try {
        launcher.kill('SIGTERM');
        expect(await exited).toEqual({ code: null, signal: 'SIGTERM' });
        expect(isAlive(serverPid)).toBe(false);
      } finally {
        if (isAlive(serverPid)) process.kill(serverPid, 'SIGKILL');
      }
    },
    20_000,
  );

  it.skipIf(onWindows)(
    'dies by the same signal the server did',
    async () => {
      const { launcher, serverPid } = await startLauncher();
      const exited = exitOf(launcher);
      // Before, a signalled child was reported as a plain exit code 1.
      process.kill(serverPid, 'SIGTERM');
      expect(await exited).toEqual({ code: null, signal: 'SIGTERM' });
    },
    20_000,
  );

  it("passes the server's exit code through", async () => {
    const { launcher } = await startLauncher();
    const exited = exitOf(launcher);
    // stdin EOF is the transport closing; the server exits cleanly.
    launcher.stdin?.end();
    expect(await exited).toEqual({ code: 0, signal: null });
  }, 20_000);

  it('the server exits when the launcher is killed outright (#568)', async () => {
    // The server's stdin comes from a process that outlives the launcher, as
    // a client's does. A pipe from this test would not: node closes a child's
    // stdin when it exits, and the server would exit on that EOF instead.
    const feeder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 60_000)'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const env = { ...process.env };
    delete env['PROPSLAB_MCP_NO_REEXEC'];
    const launcher = spawn(process.execPath, [LAUNCHER], { stdio: [feeder.stdout, 'pipe', 'pipe'], env });
    let stderr = '';
    launcher.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    let serverPid = 0;
    try {
      await vi.waitFor(
        () => {
          serverPid = Number(/listening on stdio \(pid (\d+)\)/.exec(stderr)?.[1] ?? 0);
          expect(serverPid).toBeGreaterThan(0);
        },
        { timeout: 15_000 },
      );
      // SIGKILL runs no handler, so nothing is forwarded: what a client on
      // Windows does to the launcher with any signal.
      const exited = exitOf(launcher);
      launcher.kill('SIGKILL');
      await exited;
      await vi.waitFor(() => expect(isAlive(serverPid)).toBe(false), { timeout: 10_000 });
    } finally {
      if (serverPid && isAlive(serverPid)) process.kill(serverPid, 'SIGKILL');
      feeder.kill('SIGKILL');
    }
  }, 30_000);

  it.runIf(onLinux)(
    "gives the server none of the client's environment beyond what node reads (#568)",
    async () => {
      const { launcher, serverPid } = await startLauncher({ PROPSLAB_TEST_SECRET: 'do-not-leak' });
      try {
        const environ = readFileSync(`/proc/${serverPid}/environ`, 'utf8').split('\0');
        expect(environ.some((e) => e.startsWith('PROPSLAB_TEST_SECRET='))).toBe(false);
        expect(environ.some((e) => e.startsWith('PATH='))).toBe(true);
      } finally {
        launcher.kill('SIGTERM');
        await exitOf(launcher);
      }
    },
    20_000,
  );

  it.runIf(onLinux)(
    'starts the server without heap-size flags that would lift the sandbox limit',
    async () => {
      const { launcher, serverPid } = await startLauncher({
        NODE_OPTIONS: '--max-old-space-size=8192',
      });
      try {
        const environ = readFileSync(`/proc/${serverPid}/environ`, 'utf8').split('\0');
        const nodeOptions = environ.find((e) => e.startsWith('NODE_OPTIONS='));
        expect(nodeOptions ?? '').not.toMatch(/max-old-space-size/);
      } finally {
        launcher.kill('SIGTERM');
        await exitOf(launcher);
      }
    },
    20_000,
  );

  it.runIf(onLinux)(
    'strips a quoted heap-size flag, which node reads as the flag (#490)',
    async () => {
      const { launcher, serverPid } = await startLauncher({
        NODE_OPTIONS: '"--max-old-space-size=8192"',
      });
      try {
        const environ = readFileSync(`/proc/${serverPid}/environ`, 'utf8').split('\0');
        const nodeOptions = environ.find((e) => e.startsWith('NODE_OPTIONS='));
        expect(nodeOptions ?? '').not.toMatch(/max-old-space-size/);
      } finally {
        launcher.kill('SIGTERM');
        await exitOf(launcher);
      }
    },
    20_000,
  );

  it.runIf(onLinux)(
    'strips heap-size flags even when the regex flags are already on the command line',
    async () => {
      // Before, the launcher skipped its re-exec whenever the regex flags were
      // present, so the heap flags stayed in effect.
      const { launcher, serverPid } = await startLauncher({ NODE_OPTIONS: '--max-old-space-size=8192' }, [
        REGEXP_FALLBACK_FLAGS[0],
        '--max-semi-space-size=64',
      ]);
      try {
        const environ = readFileSync(`/proc/${serverPid}/environ`, 'utf8').split('\0');
        const nodeOptions = environ.find((e) => e.startsWith('NODE_OPTIONS='));
        expect(nodeOptions ?? '').not.toMatch(/max-old-space-size/);
        const cmdline = readFileSync(`/proc/${serverPid}/cmdline`, 'utf8').split('\0');
        expect(cmdline).not.toContain('--max-semi-space-size=64');
        // Not passed twice.
        expect(cmdline.filter((a) => a === REGEXP_FALLBACK_FLAGS[0])).toHaveLength(1);
      } finally {
        launcher.kill('SIGTERM');
        await exitOf(launcher);
      }
    },
    20_000,
  );

  it.runIf(onLinux)(
    'starts the server under the permission model, reading only its bundle',
    async () => {
      const { launcher, serverPid } = await startLauncher();
      try {
        const cmdline = readFileSync(`/proc/${serverPid}/cmdline`, 'utf8').split('\0');
        expect(cmdline).toEqual(expect.arrayContaining(permissionFlags(path.dirname(LAUNCHER))));
        expect(cmdline.filter((a) => a.startsWith('--allow-'))).toEqual([
          '--allow-worker',
          `--allow-fs-read=${path.dirname(LAUNCHER)}`,
        ]);
        // Workers can read below the cwd whatever the flags say (see index.ts).
        expect(readlinkSync(`/proc/${serverPid}/cwd`)).toBe(path.dirname(LAUNCHER));
      } finally {
        launcher.kill('SIGTERM');
        await exitOf(launcher);
      }
    },
    20_000,
  );

  it('answers a simulate call under the permission model', async () => {
    const { launcher } = await startLauncher();
    const exited = exitOf(launcher);
    let stdout = '';
    launcher.stdout?.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    const send = (msg: unknown) => launcher.stdin?.write(`${JSON.stringify(msg)}\n`);
    send({
      jsonrpc: '2.0',
      id: 0,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'propslab-permission-test', version: '0.0.0' },
      },
    });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'simulate',
        arguments: { raw: 'a=1\n', sourcetype: 'st', props_conf: '[st]\nEXTRACT-x = a=(?<n>\\d+)' },
      },
    });
    try {
      // The worker reads its bundle and the regex engine from dist/, so a
      // field extracted by a PCRE2 pattern shows both were allowed.
      await vi.waitFor(() => expect(stdout).toContain('"id":1'), { timeout: 15_000 });
      const response = stdout.split('\n').find((l) => l.includes('"id":1')) ?? '';
      const out = JSON.parse(resultText(JSON.parse(response).result));
      expect(out.events[0].fields.n).toBe('1');
    } finally {
      launcher.stdin?.end();
      await exited;
    }
  }, 20_000);

  /** Runs the launcher as given until it is listening; returns its stderr so far. */
  const listening = async (args: string[], cwd: string) => {
    const env = { ...process.env };
    delete env['PROPSLAB_MCP_NO_REEXEC'];
    const server = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'pipe'], env, cwd });
    let stderr = '';
    server.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    const exited = exitOf(server);
    await vi.waitFor(() => expect(stderr).toContain('listening on stdio'), { timeout: 15_000 });
    return { server, stderr, exited };
  };

  it('warns about grants of its own when node was started under --permission (#490)', async () => {
    // Regex flags present and no heap flags: nothing to re-exec for, so the
    // server starts in this very process, under the caller's grants.
    const { server, stderr, exited } = await listening(
      [
        '--permission',
        '--allow-fs-read=*',
        '--allow-worker',
        '--disable-warning=SecurityWarning',
        ...REGEXP_FALLBACK_FLAGS,
        LAUNCHER,
      ],
      os.tmpdir(),
    );
    try {
      expect(stderr).toMatch(/started under --permission with --allow-fs-read=\*; those grants apply/);
      // It left the caller's working directory for the bundle's all the same.
      if (onLinux) expect(readlinkSync(`/proc/${server.pid}/cwd`)).toBe(path.dirname(LAUNCHER));
    } finally {
      server.stdin.end();
      await exited;
    }
  }, 20_000);

  it('starts without re-exec when --permission forbids a child process (#490)', async () => {
    const { server, stderr, exited } = await listening(
      ['--permission', '--allow-fs-read=*', '--allow-worker', '--disable-warning=SecurityWarning', LAUNCHER],
      os.tmpdir(),
    );
    try {
      expect(stderr).toMatch(/without --allow-child-process, so it cannot re-exec/);
    } finally {
      server.stdin.end();
      await exited;
    }
  }, 20_000);

  it('warns when PROPSLAB_MCP_NO_REEXEC=1 keeps heap-size flags', async () => {
    const server = spawn(process.execPath, [LAUNCHER], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PROPSLAB_MCP_NO_REEXEC: '1',
        NODE_OPTIONS: '--max-old-space-size=8192',
      },
    });
    let stderr = '';
    server.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    const exited = exitOf(server);
    await vi.waitFor(() => expect(stderr).toContain('listening on stdio'), { timeout: 15_000 });
    server.stdin.end();
    await exited;
    expect(stderr).toMatch(/heap-size flags .*override the sandbox heap limit/);
  }, 20_000);
});
