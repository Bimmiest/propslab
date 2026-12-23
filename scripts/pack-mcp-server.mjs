// ---------------------------------------------------------------------------
// pack-mcp-server.mjs
//
// Makes the release tarball of the MCP server (ADR 0024) from the build in
// packages/mcp-server/dist: the three files of the bundle without their
// source maps, a manifest with no dependencies, the README, the licence of
// this project, the notices that the site serves, and the licence of each
// package that the bundle holds. `npm pack` writes it, so that npm and npx
// install it from its URL. Beside it goes the SBOM of the bundle.
//
//   node scripts/pack-mcp-server.mjs [out-dir]      (default: the cwd)
//
// Build first: `npm run tarball` in packages/mcp-server does both.
// ---------------------------------------------------------------------------

import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bundledPackageDirs,
  bundleSbom,
  publishManifest,
  releaseReadme,
  thirdPartyLicences,
} from './lib/mcpTarball.mjs';
import { noticeFiles } from './lib/notices.mjs';
import { orExit } from './lib/orExit.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = join(root, 'packages', 'mcp-server');
const out = resolve(process.argv[2] ?? '.');
const stage = mkdtempSync(join(tmpdir(), 'propslab-mcp-'));

try {
  mkdirSync(join(stage, 'dist'));
  orExit(
    () => {
      for (const file of ['index.js', 'simulateWorker.js', 'pcre2.wasm']) {
        copyFileSync(join(server, 'dist', file), join(stage, 'dist', file));
      }
    },
    `The build is not in ${join(server, 'dist')}. Run \`npm run build\` in packages/mcp-server first.`,
  );

  const manifest = publishManifest(JSON.parse(readFileSync(join(server, 'package.json'), 'utf8')));
  writeFileSync(join(stage, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const readme = readFileSync(join(server, 'README.md'), 'utf8');
  writeFileSync(join(stage, 'README.md'), releaseReadme(readme, `mcp-v${manifest.version}`));
  copyFileSync(join(root, 'LICENSE'), join(stage, 'LICENSE'));
  for (const { fileName, from } of noticeFiles(root, server)) copyFileSync(from, join(stage, fileName));

  const bundled = ['index.js.map', 'simulateWorker.js.map'].flatMap((map) =>
    bundledPackageDirs(join(server, 'dist', map)),
  );
  const packageDirs = [...new Set(bundled)].sort();
  writeFileSync(join(stage, 'THIRD-PARTY-LICENCES.txt'), thirdPartyLicences(packageDirs));

  const npmSbom = execSync('npm sbom --sbom-format=cyclonedx --omit=dev --loglevel=error', {
    cwd: server,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const sbom = bundleSbom(JSON.parse(npmSbom), packageDirs);

  // Through a shell, so that Windows finds npm.cmd. The command is fixed text:
  // a path in it would be shell syntax, so the tarball is packed in the stage
  // and then copied to `out`.
  const packed = execSync('npm pack --json --loglevel=error', {
    cwd: stage,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [{ filename }] = JSON.parse(packed);
  mkdirSync(out, { recursive: true });
  copyFileSync(join(stage, filename), join(out, filename));
  writeFileSync(join(out, filename.replace(/\.tgz$/, '.cdx.json')), `${JSON.stringify(sbom, null, 2)}\n`);
  console.log(join(out, filename));
} finally {
  rmSync(stage, { recursive: true, force: true });
}
