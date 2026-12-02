---
type: reference
---

# Tests

This file describes the test layers and the two test suites: the unit tests under vitest, and the end-to-end suite under Playwright. [development.md](development.md#scripts) lists the scripts that run them. This file also gives the rules for tests, the coverage floors and mutation testing. [CONTRIBUTING.md](../CONTRIBUTING.md#tests) has the summary.

## The rules

- **Tests are linted for what makes them tests** (`@vitest/eslint-plugin`): `expect-expect` fails a case with no assertion, `no-identical-title` a repeated case name, `valid-expect` an unfinished or un-awaited `expect`. A helper that asserts for the test is named `expect…` (the rule accepts that pattern), and `fc.assert` counts as an assertion.
- **Coverage is a floor, and a ratchet.** The thresholds live in `vitest.config.ts` (and `packages/mcp-server/vitest.config.mts`) so a local run gives the same verdict CI does. `src/components`, `hooks`, `monaco`, `store`, `utils` and `workers` each have a floor too, so the global number cannot hide a fall in one of them. The engine's floors are in [its repository](https://github.com/Bimmiest/propslab-engine/blob/main/vitest.config.ts). Each floor is the measured figure minus one point, and shared-workflows' coverage-ratchet (run by CI after the tests, with `slack: 3`) fails when one is more than 3 points under. It prints the measured figure, rounded down, as the floor to write. Write one point under that figure: this keeps the MCP server's floors clear of its Windows and macOS legs. Thus a change that raises coverage also raises the floor, in the same commit. Do not lower a floor to make a branch green. Nothing is excluded to flatter the numbers: files only the Playwright suite exercises stay counted at or near 0%.
- **Test scaffolding is shared.** `src/test/makeEvent.ts` builds a `SplunkEvent` (`makeEvent(raw, { fields })`), `src/test/fakeModel.ts` a Monaco text model, and `src/test/fcSeed.ts` every fast-check seed: a property test passes `fcSeed(<its default>)` and never a bare number, so `FC_SEED` can re-seed it. The weekly `randomised` job in `ci.yml` draws a fresh `FC_SEED`, shuffles the order, and runs under another timezone and locale. It prints the seed and the command that replays the run. A new test file uses these rather than defining its own event literal or model stand-in.
- **A test does not time itself.** No `performance.now()`, `Date.now()` or `toBeLessThan(<ms>)` in a unit test: a stopwatch assertion fails on a loaded runner and passes on a fast one. Pick the bound that is about the claim instead. For a linear-time claim, count the work: `expectLinearWork` in `src/test/scanWork.ts` runs a function at size *n* and *2n* and fails when the length its slices, joins and searches touch more than triples (linear doubles, quadratic quadruples), and a spy on the built-in the fix removed (`indexOf` in the engine's `wildcardMatch.test.ts`) counts calls. Where the cost hides inside one regex call and nothing can be counted, size the input so the quadratic version cannot finish inside the test's own timeout. For "answers promptly" or "frees the slot" in the MCP server, make the alternative outlast the test's timeout (a worker that sleeps 60 s in a 20 s test) or assert the order events happened in. Check that a new bound bites by reintroducing the bug once. The Playwright timing budgets live in their own non-retried `perf` project.

## The test layers

Each layer finds a failure that the other layers cannot find. Before you write a test, name the failure that it must catch. Then write the test in the layer that finds that failure. Do not write the same test in each layer.

| Layer | Where | The failure that only this layer finds |
|---|---|---|
| Unit | `src/**/__tests__/`, and `scripts/**/*.test.ts` next to each script, `npm test` | One function gives a wrong result for one input. The failure names the function, and the test runs in milliseconds. |
| Integration | The tests that call `runPipeline` from end to end, in the app (`grep -rl runPipeline src --include='*.test.ts'` lists them). Most of the engine's are in [propslab-engine](https://github.com/Bimmiest/propslab-engine). `packages/mcp-server/src/__tests__/server.e2e.test.ts` starts the built MCP server. | Each stage is correct alone, and the stages are wrong together: a stage runs in the wrong order, or a stage gives the next stage a value that it does not expect. The MCP test finds a tool that the build or the transport breaks. |
| Property | The tests that use fast-check, each seeded through `fcSeed` | An input that nobody wrote down breaks an invariant, for example statelessness or a round trip. |
| Mutation | Stryker, in [Mutation testing](#mutation-testing) | A line that a test runs, but that no assertion checks. Coverage cannot find this, because coverage counts only the lines that ran. |
| End-to-end | `e2e/`, `npm run test:e2e` | A failure that occurs only in a production build in a browser: the CSP, the worker bundle, the WebAssembly load, the Monaco chunk split and accessibility. |
| Performance | The `perf` Playwright project, and `expectLinearWork` in the unit tests | A change that gives the correct result too slowly. |
| Fidelity | The private fidelity suite, which runs against a [propslab-engine](https://github.com/Bimmiest/propslab-engine/blob/main/docs/testing.md#the-private-fidelity-suite) checkout | The engine agrees with the documentation, and not with real Splunk. The suite compares the engine with output that Splunk recorded. [ADR 0016](adr/0016-recorded-splunk-output-is-not-distributed.md) keeps that output out of both repositories. |

## Unit tests (`npm test`)

The tests are in `src/**/__tests__/`, and they run under vitest. The test of a script in `scripts/` is next to the script, and `tsconfig.node.json` type-checks it with the Node types and no DOM. The engine's own tests are in [propslab-engine](https://github.com/Bimmiest/propslab-engine/blob/main/docs/testing.md#in-this-repository).

Component smoke tests cover StatusBar, HighlightedTab, FieldsTab and RegexTab in jsdom. `npm test` prints the current total. Three times, a number written here became incorrect.

The tests use the `node` environment by default. Each component test selects jsdom with `// @vitest-environment jsdom` at the top of its file. Thus the other tests do not pay the cost of jsdom.

## End-to-end (`npm run test:e2e`)

A small Playwright suite in `e2e/` runs Chromium against a **production build**. The `firefox` and `webkit` projects run `smoke.spec.ts` again in those two engines, because module workers, the WebAssembly load, the CSP and Trusted Types are different in each engine. `playwright.config.ts` rebuilds before it serves the app, because an old `dist/` gives wrong answers with confidence. `npm run test:e2e:ui` opens the interactive runner.

**The e2e suite runs against `dist/`, not the dev server.** A change that works under `vite dev` and not in a production build will pass locally and fail in CI.

The suite is for the things that vitest cannot reach, because of its structure. Each of these things failed silently here before:

- **The Content-Security-Policy.** The policy is a `<meta>` tag in `index.html`, and it has an effect only in a browser. A `<meta>` policy applies only to the document. Thus `public/staticwebapp.config.json` also sends the policy as a response header, which is the only way that it reaches the three workers. The header also sends `frame-ancestors`, `Cross-Origin-Opener-Policy` and a `Permissions-Policy`. A unit test (`src/__tests__/deployHeaders.test.ts`) fails if the header drops a directive that the meta tag has.

  During all of the life of the policy, `img-src` was not in it. Thus Chromium refused each of the `data:` squiggle SVGs of Monaco, and the lint underlines never appeared. The only sign was a console error, and nobody watched the console. The suite asserts zero CSP violations and zero console errors when the app starts.

  The policy also requires Trusted Types (`require-trusted-types-for 'script'`). It allows only the named policies of Monaco and a `default` policy (`src/trustedTypes.ts`) that admits same-origin worker URLs. A smoke test uses the editor, a hover, the palette and the dictionary, and fails on any violation.
- **The worker bundle.** All of the simulation runs in a Web Worker that `new Worker(new URL(…), { type: 'module' })` creates. Whether Vite emits a loadable chunk for that worker is a build-time question. Only the runtime gives the answer.
- **The regex engine.** PCRE2 is a WebAssembly asset. The page and each worker load it from one same-origin URL, which the build sets. The suite checks these things:
  - It loads under the CSP (`'wasm-unsafe-eval'`).
  - Each load is of that one asset.
  - It answers in all three workers.
  - Fetch, compile and instantiate stay inside a 2 s budget. The measured time is about 80 ms.
- **The Monaco chunk split.** `MonacoEditor.tsx` imports the slim `monaco-editor/editor` entry, and `vite.config.ts` hand-rolls a `codeSplitting` group around it. A bad split passes the type-check and the build, and then the editor does not mount. Each hand-picked editor contribution (suggest, code actions, folding, find, hover) has a test, because the absence of a contribution also fails silently.
- **Accessibility.** `a11y.spec.ts` runs axe-core over each main view, in both themes. The main views are the simulator, each output tab, the dictionary, the command palette, the settings, the pipeline reference and the mobile layout. The scans also include the failure states: an error boundary as a panel and as a line, a run that failed, and a dialog over that run. The test fails on any WCAG 2.2 AA or best-practice violation. Nothing is excluded, and that includes Monaco, because its colours come from our own themes.
- **Layout at narrow widths.** `responsive.spec.ts` loads an example at 390, 820 and 1024 px. It measures the boxes of the header, the tab rows, the pane headers and the field list, and fails when one of them overflows, when a label wraps or is cut, or when a control is off the screen. At 390 px it also edits props.conf, goes to Output, and reads the new field. jsdom does no layout, so only a browser can find these faults.
- **Performance.** `perf.spec.ts` does three things:
  - It pastes 20k events into the raw log.
  - It runs a regex-heavy config over large events.
  - It renders an event with 3,000 fields.

  It holds the pipeline and each tab change to a budget. Each budget is several times what a local run measures.

  `perf-vitals.spec.ts` loads the production build cold. It holds LCP, total blocking time and transferred bytes to budgets that come from measurements. Budgets for the size of each chunk are not sufficient alone: one time, they let the entry preload all of Monaco. These tests run in the `perf` Playwright project, which has no retries. They write their numbers to the job summary, with the budget next to each number.

  The MCP server has the same kind of budgets in `packages/mcp-server/perf/budgets.mjs`: cold start, `simulate` on a large sample with many regexes, and peak memory. The `mcp-perf` job runs them with no retry ([ci.md](ci.md)).

If you extend the suite, remember this. The app runs the pipeline one time on mount, with an empty raw log. `runPipeline` returns a real result for empty input (`eventCount: 0`). Thus the status bar shows "Worker idle · 0 events" *before* any data loads. Wait for an event count that is not zero, as `loadExample` does. Do not wait for the idle state.

Playwright's WebKit tells the page that it runs on macOS, on all hosts. Thus Monaco takes Cmd for its shortcuts there, and Ctrl in the other browsers. In a test, press the keys that the `keys` fixture gives, not `Control`.

To test the watchdog or the recovery after a crash, use `failPipelineWorker` in `e2e/fixtures.ts`. It serves the first fetches of the pipeline worker script as a script that sends the ready signal and then hangs or throws. The app has no test hook for this. An input cannot cause these failures reliably: the run budget and the match limits stop a slow regex before the watchdog does.

`@playwright/test` is pinned to `~1.64.1`. The pin matches a specific Chromium revision, so that local development is consistent. You can bump it at any time. CI installs the browser that agrees with each version, so the pin has no effect on CI runs.

[ci.md](ci.md) describes the CI jobs that run these suites.

## Mutation testing

Coverage shows that a line ran. It does not show that a test fails when the line is wrong. [Stryker](https://stryker-mutator.io/) answers that by making small edits to eight modules of the MCP server (`requestId.ts`, `messageLimit.ts`, `serialize.ts`, `responseBudget.ts`, `inputSchemas.ts`, `toolResult.ts`, `tools.ts`, `workerFailure.ts`), the worker lifecycle and its message protocol (`src/workers/workerLifecycle.ts`, `src/workers/workerProtocol.ts`), the store (`src/store`) and the editor's language support (`src/monaco`) — flipping a `<`, emptying a string, deleting a call — and rerunning the tests that reach each one. A mutant no test fails on has *survived*, and marks behaviour nothing asserts.

```bash
npm run test:mutation                  # full run; 254 minutes on 4 cores on 2026-11-09, so CI divides it into shards
npm run test:mutation -- --mutate src/monaco/markdown.ts   # one file, a few minutes
npm run test:mutation -- --mutate packages/mcp-server/src/requestId.ts
```

Every run includes those modules' tests, which need the MCP server installed and built (`npm ci --prefix packages/mcp-server && npm run build --prefix packages/mcp-server`): one of them talks to the built server. Those three score 90.9% together. The worker lifecycle scores 91%, and the store scores 82% (its setters have their own tests in `useAppStore.actions.test.ts`).

Open `reports/mutation/mutation.html` for the survivors, line by line. These modules scored 91.15% together in the weekly run of 2026-11-09, and `thresholds.break` in [`stryker.config.mjs`](../stryker.config.mjs) holds them at 88% — a floor and a ratchet, like coverage, with the same 3 points of slack. `thresholds.low` (90) is the warning band's edge: a score between the two passes, flagged in the report, so a slide toward the floor is seen before the build goes red. The engine's own mutation run is in [propslab-engine](https://github.com/Bimmiest/propslab-engine/blob/main/docs/testing.md#mutation-testing).

- **It is not in `ci.yml`.** A full run is too slow for every PR. [`mutation.yml`](../.github/workflows/mutation.yml) runs the whole scope weekly and on demand, and on a PR mutates only the files in scope that the PR changes, holding those to the same floor.
- **It is not a call to the `mutation.yml` of shared-workflows (#952).** That workflow does not drop a file whose change is only formatting or comments, does not do a smoke run when a PR changes only the mutation setup, and has no step that installs and builds the MCP server before the run. The shared workflow also has no input for the static mutants of the weekly run (`MUTATION_STATIC=1`).
- **The full run is divided into shards (#851).** GitHub stops a job after 6 hours, and one job for the full run grew to 254 minutes. Each shard is a job of the matrix in `mutation.yml`, and `scripts/mutation-shard.mjs` gives it about the same part of the `mutate` list, by file size. One shard alone has no floor (`MUTATION_SHARD=1`). The `score` job reads the report of each shard, and `scripts/check-mutation-score.mjs` holds the combined score to `thresholds.break`. When a shard gets near its time limit, add a shard to the matrix. Do not make the limit longer. If a PR changes a test, the run also mutates the source files that the test imports. `scripts/mutation-targets.mjs` reads the scope from the `mutate` list in `stryker.config.mjs`, so the scope is written in one place. A PR that touches a weakly tested file adds the tests that bring it up.
- **A change to formatting or comments only is not mutated.** `scripts/drop-format-only.mjs` drops a changed file when Prettier prints its old and new text identically, or when the two parse to the same code once comments are removed, so a reformat or a comment edit does not re-mutate the whole scope. A change to a `Stryker disable` or `Stryker restore` comment, and any change to code, keeps the file in.
- **Kill a survivor with a test that asserts behaviour**, not one written to move the number. Some survivors are *equivalent* — the mutant cannot change any result (a cache miss that recomputes the same value, a `??` whose left side is never nullish). Leave those.
- **Module-level constants are static mutants**: each one runs the full suite, and there are about 900. The weekly run includes them (`MUTATION_STATIC=1`). On 2026-11-11 they added about 40 minutes of work, split across the shards, and the combined score stayed above the floor (#857). A PR run and a local run skip them (`ignoreStatic`), to stay fast. Run `MUTATION_STATIC=1 npm run test:mutation -- --mutate <file>` when you change one (Stryker's `--ignoreStatic` flag can only switch the option on, so `--ignoreStatic false` fails). A run of `mutation.yml` by hand includes them, unless you turn off its `static` input.
- **`src/monaco` is mutated.** Its providers run against `src/test/fakeModel.ts`, which `fakeModel.contract.test.ts` holds to a real Monaco model. On 2026-11-10 the other files scored 90%, and each one was above the floor (#816). On 2026-11-11, new tests raised `timeFormatPreview.ts` to 100% and `timePrefixMatcher.ts` to 88%, and the two files went into `mutate` (#836). The tests of `timePrefixMatcher.ts` use a fake worker. A test must build what it asserts inside its own `it` or `beforeEach`, not in the `describe` body. Stryker turns a mutant on after it collects the file, so a value built at collection is always the unmutated one.
- **A canary checks that Stryker runs the tests of each mutant.** Stryker gives vitest the names of the tests that cover a mutant. If the runner and vitest join a name in different ways, no test runs, and each mutant inside a `describe()` survives (#508). When you update `@stryker-mutator/vitest-runner` or vitest, run `npm run test:mutation:canary`. It mutates one small file that has good tests (`src/monaco/markdown.ts`), and `scripts/check-mutation-canary.mjs` fails if almost all of its mutants survive. `mutation.yml` runs it before each mutation run.
