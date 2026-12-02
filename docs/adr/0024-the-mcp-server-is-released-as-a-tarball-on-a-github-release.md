# 0024. The MCP server is released as a tarball on a GitHub Release, from this repository

- **Status:** Accepted
- **Date:** 2026-12-02
- **Issue:** [#886](https://github.com/Bimmiest/propslab/issues/886)
- **Code:** `packages/mcp-server/`, `.github/workflows/release-mcp.yml`, `docs/releasing.md`

## Context

The MCP server in `packages/mcp-server` is `private`. A person can run it only from a clone that they build. A release of the app is a changelog heading, a version number and an optional tag, so no release leaves an artefact of the server. #886 asked how somebody outside this repository installs the server, and gave four options: keep it as it is, attach the built server to a GitHub Release, install by tag from git, or publish to npm.

Measured on `main` at `e744fab` on 2026-12-02:

- The build bundles each dependency with esbuild. The output is three files: `index.js`, `simulateWorker.js` and `pcre2.wasm`. With a manifest that has no dependencies, `npm pack` makes a tarball of 484 kB that holds four files.
- `npx -y <the URL of that tarball>` started the server. It answered `initialize`, `tools/list` and one `simulate` call correctly on Node 26.14.0, 24.23.0 and 22.23.5. On Node 24 and 22, npm printed a warning about `engines` (`>=26.0.0`) and nothing else. This was one call on each version, not the test suite.

Other facts:

- The server imports the engine as the `propslab-engine` package ([ADR 0023](0023-the-engine-moves-to-a-repository-of-its-own.md)). Its source imports nothing from the app.
- Propslab has one maintainer ([ADR 0020](0020-one-maintainer-and-no-required-review.md)). Each credential is one more row in `docs/deployment.md`, and one more thing to rotate.
- The use is niche: a person who writes props.conf and transforms.conf, and who works with an agent.
- npm cannot install a subdirectory of a git repository, so an install by tag needs a repository of its own, or the built files in the tag.

## Decision

**A release of the MCP server is a GitHub Release of this repository.** It carries one tarball in the npm format, the SHA-256 of the tarball, an SBOM and a build provenance attestation.

- **The tarball** holds the built server, the licence notices of the code that the build bundles, and a manifest with no dependencies. A user installs it by its URL, for example `npx -y https://github.com/Bimmiest/propslab/releases/download/mcp-v0.2.0/propslab-mcp-0.2.0.tgz`. The README gives a URL with a version in it.
- **The trigger** is a pushed tag `mcp-vX.Y.Z`. The workflow fails when the tag is not the version in `packages/mcp-server/package.json`. The app keeps the `v*` tags, which no workflow reads.
- **The server is not published to npm.** `packages/mcp-server/package.json` stays `private`, which also stops a publish by accident. An npm account is an identity to protect with no end date, and a published name and its versions cannot be withdrawn. The reach that npm adds is not worth that for a niche tool.
- **The server stays in this repository.** No other repository of the estate needs it as a dependency, which was the reason to move the engine. A repository of its own needs the full baseline (rulesets, the settings check and its token, Dependabot, the template sync), and each change that goes to each Propslab repository gets one more pull request. About 30 files in the root name the package, three of its test files import the test builders of the app, and one test holds its engine pin to the pin of the app.
- **`engines` says which Node a user can run.** It names the lowest version on which CI runs the tests of the server.

## Consequences

- A release needs no new credential. The workflow uses the `GITHUB_TOKEN` of its run, and `docs/deployment.md` gets no new row.
- A user gets a new version only when they change the URL. That is the cost of a URL with a version in it, and it is on purpose: the estate pins what it installs.
- People find the server only through this repository. The official MCP Registry accepts an `.mcpb` file on a GitHub Release, so a listing there is possible later without npm. Nothing builds one now.
- The tarball must carry the notices of what the build bundles. A change to the bundled dependencies must keep them correct.
- A `mcp-v*` tag must not move, because a URL names it. A tag ruleset on that pattern is a repository setting, as on `propslab-engine`.
- A pull request to the app still runs the three platform jobs of the server, and a pull request to the server still runs the browser suites of the app.
- Look at this decision again when a person outside the estate contributes to the server, when the CI of the server stops pull requests to the app more than rarely, or when the owner wants people to find the server who do not find this repository. For the last one, npm with trusted publishing is one more job that publishes the same tarball. Each of these is a new ADR.
