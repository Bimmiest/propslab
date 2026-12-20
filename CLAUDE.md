# CLAUDE.md

The conventions are in [CONTRIBUTING.md](./CONTRIBUTING.md). Read it before
your first change. This file does not summarise it. It names the rules that
people break, and the rules where a mistake is expensive and not obvious.

## Before you write code

**Open an issue first** for each change that is larger than a typo. A closed
issue is not a substitute: new work gets a new issue.

**Branches** follow [the pattern](./CONTRIBUTING.md#branches), and CI refuses
a pull request that breaks it. If your session got a branch name that does not
conform (for example `claude/…`), rename it, open the pull request from the
new name, and say so in the description.

## Gates

```bash
npm run lint && npm run format:check && npm run typecheck && npm run test:coverage
```

Add `npm run test:e2e` when the change reaches the browser, and
`cd packages/mcp-server && npm run test:coverage` when it reaches the engine
or the MCP server. CI runs these and the shared checks. When a check fails, it
says what to change. Do that; do not find a way around it.

**A change to the app or the MCP server adds a CHANGELOG entry** under
`Unreleased`. `pr-hygiene` fails without one. A change no user can see gets
the `no-changelog` label.

## Documentation and comments

- Write the files in `.docs-check.json` in ASD-STE100. Keep the README to the
  fundamentals, in a maximum of 200 lines.
- Put each text in its class: a rule in CONTRIBUTING, in one or two sentences,
  and a recipe or a trap in the topic file of its area in `docs/`
  ([the classes](./docs/documentation.md#where-each-text-goes)). CI holds each
  class to a line limit.
- Update the documents that your change makes wrong, in the same change.
- Code comments follow [the rules](./docs/code-style.md#code-comments). A comment
  says why, for the code as it is now. For history, link the issue or the ADR.

## Areas with their own CLAUDE.md

`packages/mcp-server/` has a `CLAUDE.md` with the rules for that area.
Claude Code loads it when it works in that directory.

- **The engine is the `propslab-engine` package**
  ([ADR 0023](./docs/adr/0023-the-engine-moves-to-a-repository-of-its-own.md)). A change to the simulation goes to
  that repository, then a release, then a pin bump here.
- **propslab-sb and propslab-ent vendor `src/monaco` and parts of
  `src/utils` and `src/workers` byte-exact.** Keep the Node pin, the gates
  and the template standard the same in those two, in propslab-engine and
  here.

## Expensive to get wrong

- **Do not lower a coverage floor** to make a branch green. Raise it in the
  same change when the ratchet says so.
- **Do not use `eslint-disable` at a call site.** Turn a wrong rule off in
  `eslint.config.js`, with the sentence that says why.
- **Do not edit an accepted ADR.** Write a new one, and mark the old one
  superseded.
- **Do not put `${{ }}` in a `run:` block.** Inputs reach a shell through
  `env:`.
- **A rollback sets `DEPLOY_PAUSED` first,** then dispatches the deploy with
  `run_id` ([docs/deployment.md](./docs/deployment.md#rollback)).
- **The `pcre2-wasm-utf16` pin follows the engine's.** Both `package.json`
  files pin the commit that `propslab-engine` declares, and a test holds them
  to it.

## Not in this file

No status, no plan and no test counts. Status goes in issues. Keep this file
to one screen.
