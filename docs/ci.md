---
type: reference
---

# CI

Each CI job, what makes it fail, and how to run it locally. [CONTRIBUTING.md](../CONTRIBUTING.md) has the rules.

[`ci.yml`](../.github/workflows/ci.yml) runs its jobs side by side on every PR, on pushes to main, weekly and on demand (`dependency-review` on PRs only). The job `ci` passes only when every other job of `ci.yml` passed (`mcp-perf` is the exception), and `main` requires it, so a PR cannot merge while one of them fails. The automatic deploy runs only after a push to main's CI run passes, and then ships the newest commit on main whose whole CI run passed. Thus it gates on the same jobs. The `audit` job is in [`audit.yml`](../.github/workflows/audit.yml): `main` requires it, but the deploy does not wait for it, so a new advisory stops merges and not deploys. A manual deploy is not CI-gated: dispatching the deploy workflow on `main` redeploys that same newest green commit, or, with its `sha` input set, rolls back to any commit main has contained, whether or not its CI passed. With `run_id` set instead, it deploys again the bundle that an earlier run deployed, without a rebuild (kept 30 days). A rollback only sticks if the repository variable `DEPLOY_PAUSED` is set to `true` *before* you dispatch it — otherwise the next automatic deploy undoes it, or cancels it while it is still queued — and it stays in place until you delete the variable once the fix is on main. [deployment.md](deployment.md) describes the deploy workflow in full.

**`static checks`**, **`unit tests`** and **`e2e`** — the app, in three jobs:

```bash
npm run lint          # static checks: ESLint, including type-aware rules (needs the MCP server's deps: see development.md)
npm run format:check  # static checks: Prettier over the TypeScript and JavaScript sources; `npm run format` fixes what it reports
npm run build         # static checks: tsc -b && vite build — this is the type-check
npm run test:coverage # unit tests: vitest, with the coverage floor enforced
npm run test:e2e      # e2e: Playwright, against a production build
```

`static checks` also runs the rule checks of `scripts/check.mjs` on each pull request, before lint ([the hooks](development.md#the-hooks)). To run them locally: `node scripts/check.mjs --base origin/main`.

**`e2e-firefox`** and **`e2e-webkit`** run `e2e/smoke.spec.ts` in Firefox and in WebKit, each in its own job, so that a browser install does not make `e2e` slower. Locally: `npx playwright install firefox webkit`, then `npm run test:e2e -- --project firefox --project webkit`. On Linux, `npx playwright install-deps webkit` installs the system packages that WebKit needs.

The jobs also run four checks from `shared-workflows`: the coverage ratchet ([testing.md](testing.md#the-rules)), the documentation check, the licences of the production dependencies against `.licence-allowlist.json`, and the baseline check, which fails on a file of repo-template that is missing and has no exception in `.baseline-exceptions.json`. `unit tests` runs the ratchet, and `static checks` runs the other three. The documentation check holds the links, the ADR index, the line limit of each class of file and the type of each topic file ([documentation.md](documentation.md)). It also warns on each word that ASD-STE100 does not allow, in the files that `ste` names in `.docs-check.json`. Add a file to that list when you rewrite it in STE. Each is a Node script with no dependencies. To run one locally, clone `shared-workflows` beside this repository and run its script from here:

```bash
node ../shared-workflows/.github/actions/coverage-ratchet/ratchet.mjs --config vitest.config.ts --slack 3  # after test:coverage
node ../shared-workflows/.github/actions/docs-check/docs-check.mjs
node ../shared-workflows/.github/actions/licence-check/licence-check.mjs
```

**`mcp-server`** — the MCP server package, which has its own lockfile and toolchain:

```bash
cd packages/mcp-server
npm ci
npm run test:coverage # typecheck + esbuild bundle first, then vitest with the package's coverage floor
```

It runs on Linux and Windows. macOS runs only weekly and on demand, because GitHub often has no macOS runner ([#1052](https://github.com/Bimmiest/propslab/issues/1052)): a fault that occurs only on macOS can thus stay on `main` for a week. On the Linux leg it also runs the coverage ratchet against `vitest.config.mts` and the licence check against the package's own lockfile and `packages/mcp-server/.licence-allowlist.json`.

**`mcp-server-floor`** — the MCP server on the lowest Node that its `engines` names ([ADR 0024](adr/0024-the-mcp-server-is-released-as-a-tarball-on-a-github-release.md)). A user starts the release tarball on their own Node. The dev dependencies do not install on that Node, so the job installs, builds and packs on the Node of `.nvmrc`. Then it changes to the version that it reads from `engines`, and runs the suite with `node node_modules/vitest/vitest.mjs run` and the tarball check:

```bash
cd packages/mcp-server
npm run tarball                                              # builds, then packs propslab-mcp-<version>.tgz here
node ../../scripts/check-mcp-tarball.mjs propslab-mcp-*.tgz  # unpacks it, starts the server, and sends one simulate call
```

When you change `engines`, the job tests the new version with no other change, and the two READMEs that name the version change with it. When the job fails only on the floor, the server uses something that the older Node does not have: change the code, or raise `engines` and say so in the CHANGELOG.

[`release-mcp.yml`](../.github/workflows/release-mcp.yml) is not a part of CI. It runs when a `mcp-v*` tag is pushed, and [releasing.md](releasing.md#release-the-mcp-server) describes it.

**`mcp-perf`** — the MCP server's performance budgets (#815), in a job of their own with no retry:

```bash
cd packages/mcp-server
npm run build
npm run perf # node perf/budgets.mjs, against dist/
```

`perf/budgets.mjs` starts the built server over stdio. It holds three figures to budgets: the cold start (process start to the first answer of a tool, worst of five), `simulate` on a 257 KB sample with 60 EXTRACTs (worst of three), and the peak memory of the server process while it does that (`VmHWM`, so the worker's heap is in it; Linux only). Each budget is several times the slowest local measurement, and the file says the measurement beside each budget. The job writes each figure, its budget and the headroom to the job summary. When a budget fails, read the summary of earlier runs to see if the figure drifted or jumped. Do not raise a budget to make a run green: find the change that made the figure grow. The job is not a required check, and `ci` does not wait for it. A timing on a shared runner has noise, and a required check that fails by chance teaches people to run it again. Look at its result on each PR that changes `packages/mcp-server` or `src/engine`. Timing assertions do not go in the unit suite ([testing.md](testing.md)).

**`audit`** — shared-workflows' audit-check over both lockfiles, the app's and `packages/mcp-server`'s: `npm audit --omit=dev`, failing on a high or critical advisory. An advisory that nothing reachable is exposed to can be listed in that lockfile's `.audit-exceptions.json`, with the reason and an expiry; an expired entry, or one the report no longer needs, fails the job. Dev-only advisories are reported but never fatal. It installs nothing, so locally run `node ../shared-workflows/.github/actions/audit-check/audit-check.mjs` in each directory (or `npm audit --omit=dev --audit-level=high`, which is the same gate without the exceptions).

**`workflow-lint`** — [actionlint](https://github.com/rhysd/actionlint) and [zizmor](https://docs.zizmor.sh/) over `.github/`. Locally: `go install github.com/rhysd/actionlint/cmd/actionlint@v1.7.12 && actionlint`, and `uvx zizmor==1.30.1 .` (or `pipx run`). A zizmor finding that is deliberate gets an inline `# zizmor: ignore[<audit>]` with the reason beside it, as the deploy workflow's `workflow_run` trigger has. It is a job of `ci.yml` rather than a call to shared-workflows' `workflow-lint.yml`, which runs the same two tools at the same versions, because the required check is named `workflow-lint` and a reusable workflow's check is named `workflow-lint / workflow-lint`.

**`pr-hygiene`** — a workflow of its own, [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml), on pull requests only: the branch and issue rules in [Branches](../CONTRIBUTING.md#branches).

**`dependency-review`** — on PRs, GitHub's dependency review over the PR's dependency diff, failing on a newly added high-severity advisory. CodeQL is not a workflow here: it runs through GitHub's default code-scanning setup (JavaScript/TypeScript and Actions). `main` requires its `CodeQL` check, not the "Analyze" checks: CodeQL does not analyse a PR that changes no code, such as a lockfile bump, and then the "Analyze" checks never report, while `CodeQL` reports neutral, which passes (#790).

**`security / gitleaks`** and **`security / trivy`** — not jobs of `ci.yml` but a workflow of their own, [`security.yml`](../.github/workflows/security.yml), calling the reusable one in [`Bimmiest/shared-workflows`](https://github.com/Bimmiest/shared-workflows), pinned by sha with the version in a comment, as each `uses:` is: gitleaks over every commit in the history, and Trivy over the tree and both lockfiles at CRITICAL and HIGH with unfixed advisories ignored. It runs on every PR, on pushes to main and weekly, because both checks go red without a push. Locally: `gitleaks detect --source . --log-opts="--all" --redact` and `trivy fs --scanners vuln,misconfig --severity CRITICAL,HIGH --ignore-unfixed .`. A false positive goes in `.gitleaks.toml` or `.trivyignore.yaml` with its reason beside it (both files have no entries yet, and each says what an entry needs and which of its lines are load-bearing); a real key is rotated, never allowlisted.

**`Dependabot review`**: [`dependabot-review.yml`](../.github/workflows/dependabot-review.yml), on each Dependabot pull request, and on a pull request with the `claude-review` label, but not on a GitHub Actions update: that pull request changes the workflow, so the job would run the new actions with the credential. It runs shared-workflows' `dependabot-review-facts` and `dependabot-review`, which put one comment on the pull request with advice about the release notes. It is not a required check, and nothing merges because of it. For an update of `packages/mcp-server`, the facts come from the lockfile of that package. When the lockfile has no changed package, there is no review, and the facts job gives a warning. The review job gets its Anthropic token with workload identity federation: it exchanges its GitHub identity token for a token that expires in 10 minutes. The rule in the Anthropic Console accepts only a pull request run in this repository, and GitHub gives a pull request from a fork no identity token, so a pull request from a fork gets no review. No API key is stored (#844).

**`Scorecard`**: [`scorecard.yml`](../.github/workflows/scorecard.yml), weekly and on each push to main. It runs the OpenSSF Scorecard workflow of `shared-workflows`. The result goes to the README badge and to code scanning. It reports, and does not fail.

**`Settings`**: [`settings.yml`](../.github/workflows/settings.yml), weekly. The `repo-settings-check` action of `shared-workflows` compares the repository settings with the repo-template checklist, and a failure opens an issue. `.repo-settings.json` names the checks that main requires. When the ruleset requires a new check, add its name there too. The environment check reads the same list. The mutation run is not a required check, because `mutation.yml` is filtered by path and would not report on each PR; the weekly run holds the floor. The action needs `SETTINGS_READ_TOKEN`, a fine-grained token with "Administration: read". [`environment.yml`](../.github/workflows/environment.yml) still checks the `production` environment.

## A check that fails only in CI

Compare a full run with a full run:

1. Run the workflow on `main` to get a baseline: `gh workflow run ci.yml --ref main`.
2. Compare two runs on `main` with the runs on your branch. One run is not evidence.
3. Compare the duration of each test in the job logs. If only the failed test changed, the cause is a race, not a slow runner.
4. Make the failed assertion show the value that it has. Push this change as a temporary commit.

A test that runs alone proves nothing. It can pass alone and fail in the order of the full suite. A push cancels the run of that branch that is in progress. Thus, do not start a run again and push at the same time.
