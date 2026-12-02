// ---------------------------------------------------------------------------
// pack-mcp-server.mjs
//
// Makes the release tarball of the MCP server (ADR 0024) from the build in
// packages/mcp-server/dist: the three files of the bundle without their
// source maps, a manifest with no dependencies, the README, the licence of
// this project, the notices that the site serves, and the licence of each
// package that the bundle holds. `npm pack` writes it, so that npm and npx
// install it from its URL.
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
import { bundledPackageDirs, publishManifest, thirdPartyLicences } from './lib/mcpTarball.mjs';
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
  copyFileSync(join(server, 'README.md'), join(stage, 'README.md'));
  copyFileSync(join(root, 'LICENSE'), join(stage, 'LICENSE'));
  for (const { fileName, from } of noticeFiles(root, server)) copyFileSync(from, join(stage, fileName));

  const bundled = ['index.js.map', 'simulateWorker.js.map'].flatMap((map) =>
    bundledPackageDirs(join(server, 'dist', map)),
  );
  writeFileSync(join(stage, 'THIRD-PARTY-LICENCES.txt'), thirdPartyLicences([...new Set(bundled)].sort()));

  mkdirSync(out, { recursive: true });
  // Through a shell, so that Windows finds npm.cmd.
  execSync(`npm pack --loglevel=error --pack-destination ${JSON.stringify(out)}`, {
    cwd: stage,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  console.log(join(out, `${manifest.name}-${manifest.version}.tgz`));
} finally {
  rmSync(stage, { recursive: true, force: true });
}
