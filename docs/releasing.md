---
type: how-to
---

# Releases

How to make a release of the app, and [a release of the MCP server](#release-the-mcp-server). [CONTRIBUTING.md](../CONTRIBUTING.md#releases) has the rules for versions and the fidelity gate.

**What a release of the app is.** The app has no release workflow. Every commit that lands on `main` with a passing CI run is deployed to production by `azure-static-web-apps.yml` (it runs when CI finishes, builds that commit, then checks the served headers), and no workflow reads a `v*` tag. A release of the app is therefore a marker: a version number in `package.json` (shown in the status bar), a dated heading in `CHANGELOG.md`, and optionally a tag on the merge commit.

**Release checklist:**

1. Check the fidelity gate in [CONTRIBUTING.md](../CONTRIBUTING.md#releases): no open issue labeled `question`.
2. On a branch, rename the `## Unreleased` heading in `CHANGELOG.md` to `## x.y.z — YYYY-MM-DD` (an em dash, as in the existing headings, e.g. `## 1.2.0 — 2026-09-19`) and put a fresh, empty `## Unreleased` above it.
3. Set the version in `package.json` and `package-lock.json` to `x.y.z` (`npm version x.y.z --no-git-tag-version` does both).
4. Open a pull request and merge it once CI is green. Merging is what deploys: watch the "Azure Static Web Apps CI/CD" run on `main` until "Verify the deployed headers" passes.
5. Optionally tag the merge commit, `git tag -s vx.y.z <sha> -m "Release x.y.z"` then `git push origin vx.y.z` (`-s` needs a GPG or SSH signing key; without one use `-a`). The tag is a bookmark for people; no workflow reads it.
6. The `production` environment and `main`'s protection are verified by `environment.yml`, weekly, and the other repository settings by `settings.yml`. Neither has a per-release trigger; if the release touched repository settings, run both from the Actions tab (`workflow_dispatch`) and expect them to pass.

## Release the MCP server

`packages/mcp-server` has its own version, which the server reports in the MCP `initialize` handshake. A release of the server is a GitHub Release that carries a tarball ([ADR 0024](adr/0024-the-mcp-server-is-released-as-a-tarball-on-a-github-release.md)). [`release-mcp.yml`](../.github/workflows/release-mcp.yml) makes it when you push a tag `mcp-vX.Y.Z`. The server is not published to a registry, and its `package.json` stays `private`.

1. On a branch, set the version in `packages/mcp-server`: run `npm version x.y.z --no-git-tag-version` there. It changes `package.json` and `package-lock.json`.
2. Make sure that `CHANGELOG.md` has an entry for each change to the server that a user can see.
3. Open a pull request, and merge it when CI is green. Then run "CI" from the Actions tab on `main`, and make sure that `mcp-server (macos-latest)` passes: a pull request does not run it.
4. Tag the merge commit, and push the tag: `git tag -a mcp-vx.y.z <sha> -m "MCP server x.y.z"`, then `git push origin mcp-vx.y.z`.
5. Watch the "Release the MCP server" run. It fails when the tag is not the version in `package.json`, or when `main` does not contain the commit. It builds, tests and packs the server, starts the server from the tarball, and creates the release.

The release carries three files: `propslab-mcp-x.y.z.tgz`, its SHA-256, and an SBOM in the CycloneDX format of the packages that the bundle holds. The tarball and the SBOM have a build provenance attestation: `gh attestation verify propslab-mcp-x.y.z.tgz --repo Bimmiest/propslab` verifies a download. The text of the release gives the `npx` command with the version in it. The release is not marked as the latest release of the repository: "Latest" stays the newest release of the app.

Do not move or delete a `mcp-v*` tag: the URL of the tarball names the tag, and a tag ruleset stops both. To correct a release, or a release run that failed, make the next patch version.

To rehearse, run "Release the MCP server" from the Actions tab on `main` before you push a tag. A manual run builds, tests, packs and checks, and it does not sign or publish.

To make the tarball on your machine, run `npm run tarball` in `packages/mcp-server`. `node scripts/check-mcp-tarball.mjs <path>` starts the server from a tarball and sends it one `simulate` call.
