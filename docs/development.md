---
type: how-to
---

# Development

This file tells you how to set up a checkout, lists the npm scripts, says when to record tech debt, and tells you what to do if the installation or a test fails. [CONTRIBUTING.md](../CONTRIBUTING.md) gives the process for a change, and [ci.md](ci.md) gives the CI checks.

## Prerequisites

- Node 26. The file `.nvmrc` gives the exact version. To select that version, run `nvm use` or `fnm use`.
- npm.
- Git.

## Set up

Node is pinned in [`.nvmrc`](../.nvmrc), matched by `engines` in `package.json`, and used by CI. Use that version. A different major version causes failures that have no relation to your change. `.npmrc` sets `engine-strict=true` (and so does `packages/mcp-server/.npmrc`), so npm refuses to install on a Node older than `engines` instead of failing later. `devEngines` in both `package.json` files stops npm before it resolves the dependency tree: on a wrong Node, `npm ci`, `npm install` and `npm run` fail with `EBADDEVENGINES`, which names the required and the current Node. Without it, the first error can be an `ERESOLVE` about a package (#861). CI fails a pull request when `.nvmrc` is outside the `engines` range of either `package.json`, or when the app's range starts on a different major. Thus, when the major changes, change `.nvmrc` and both `engines` fields together.

```bash
nvm use            # or: fnm use
npm install
npm ci --prefix packages/mcp-server
npm run dev        # http://localhost:5173
```

The `npm ci --prefix packages/mcp-server` is not optional if you intend to lint. `npm run lint` is type-aware over the whole repository, including `packages/mcp-server`, and that package resolves `@modelcontextprotocol/sdk` and `zod` from its own `node_modules`. Without them those types do not resolve and every use reports as an unsafe `any` — a wall of errors that have nothing to do with your change.

`CLAUDE.md` names the rules that are expensive to break here, for people and for coding agents, as in `repo-template`. `.claude/` is git-ignored, for each contributor's local agent configuration.

## Scripts

A test (`src/__tests__/docs.test.ts`) holds this list to the scripts in `package.json`.

```bash
npm install
npm ci --prefix packages/mcp-server  # lint is type-aware over the MCP server too
npm run dev          # Dev server on http://localhost:5173
npm run build        # tsc -b && vite build → dist/
npm run typecheck    # tsc -b alone: every tsconfig project, no bundle
npm run preview      # Serve production build
npm run lint         # ESLint
npm run format       # Prettier: rewrite the TypeScript and JavaScript sources
npm run format:check # …or only report what it would change, as CI does
npm test             # vitest (one-shot)
npm run test:coverage # …with the coverage floor enforced, as CI runs it
npm run test:watch   # vitest watch mode
npm run test:e2e     # Playwright smoke tests (builds, then serves dist/)
npm run test:e2e:ui  # …in Playwright's interactive runner
npm run test:mutation # Stryker mutation testing
npm run test:mutation:canary # 40-second check that Stryker still kills mutants (the vitest shim)
npm run check:overrides # Verify that no override pins a @radix-ui package to a version that a Radix package does not ask for, and that each scoped override is still needed
npm run screenshot:readme # Build, then take the README screenshot (docs/assets/demo.png) again with the same setup
npm run gates        # lint, format:check, typecheck and test:coverage: the gates that the Claude Code hook runs before `gh pr create`
npm run prepare      # Point git at the hooks in .githooks/ (`npm ci` runs it; see The hooks below)
```

[testing.md](testing.md) describes the two test suites.

## Tech debt

Tech debt is work that operates now but must change later. An issue with the label `tech-debt` records it, so that people can plan it. A bug is different: the code does not do what it must. An enhancement is different: it adds behaviour.

Open the issue, with the form **Tech debt**, in the pull request that makes the compromise. These are the usual causes:

- **You hold a version back.** An `ignore` entry in `.github/dependabot.yml` that holds a version until something changes names the issue. An entry that records a permanent rule, for example two packages that always move together, gives its reason and needs no issue.
- **A version move needs more than a bump.** A Dependabot pull request that cannot pass alone, for example a major that needs a migration, gets an issue that says what the move needs. Link the pull request from the issue.
- **A workaround waits for a fix in a different project**, for example a bug in a dependency, or a feature that the forge does not have. The comment at the workaround names the issue: `TODO(#123): what is not done.`

Before you open an issue, search the open `tech-debt` issues. One cause has one issue, so two holds that the same migration removes share an issue.

Pay the debt in a change that touches its code, or plan it as other work. The pull request that removes the hold or the workaround closes the issue. It also removes the `ignore` entry or the comment.

## If the installation or a test fails

- **The Node version is too old:** Read `.nvmrc`. To change to that version, run `nvm use` or `fnm use`.
- **The Playwright browser is not installed:** Run `npx playwright install chromium`. The first e2e run needs it. The `firefox` and `webkit` projects need their own browsers.
- **`node_modules` is not current:** Run `rm -rf node_modules && npm install`.
- **An old `dist/` causes E2E failures:** Run `rm -rf dist/ && npm run test:e2e`.

## The hooks

`scripts/check.mjs`, its checks in `scripts/checks/`, `scripts/check-hook.mjs`,
`scripts/hooks-path.mjs`, `.githooks/` and `.claude/settings.json` come from
[repo-template](https://github.com/Bimmiest/repo-template) through the
[template sync](https://github.com/Bimmiest/repo-template/blob/main/docs/ci.md#the-template-sync).
Do not change them here. Change them in
repo-template, and the sync opens a pull request here. The rules and the
reasons are in repo-template's ADR 0006 and its `docs/ci.md`.

- CI runs the rule checks on each pull request. Only CI enforces.
- The Claude Code hooks run the same checks at each edit, commit and push,
  and run `npm run gates` before `gh pr create`.
- `npm ci` turns on the git hooks: the `prepare` script sets
  `core.hooksPath` to `.githooks`. The hooks run the rule checks and the
  fast gates before a commit and a push.
