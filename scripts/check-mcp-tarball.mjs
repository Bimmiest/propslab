// ---------------------------------------------------------------------------
// check-mcp-tarball.mjs
//
// Proves that a release tarball of the MCP server works as a user gets it
// (ADR 0024): it holds no source map and names no dependency, and the server
// in it starts with nothing installed and answers `initialize` and one
// `simulate` call correctly. It needs no network.
//
// It imports nothing outside Node, so it runs on the lowest Node of `engines`,
// where the dev dependencies of the package do not install.
//
//   node scripts/check-mcp-tarball.mjs <path of the .tgz>
// ---------------------------------------------------------------------------

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const tarball = resolve(process.argv[2] ?? '');
const dir = mkdtempSync(join(tmpdir(), 'propslab-mcp-check-'));
const TIMEOUT_MS = 60_000;

const requests = [
  {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'tarball-check', version: '0' } },
  },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: {
      name: 'simulate',
      arguments: {
        raw: '2026-12-01 10:00:00 shop order=17 total=12.50\n  item=tea qty=2\n2026-12-01 10:00:05 shop order=18 total=3.00\n  item=milk qty=1\n',
        sourcetype: 'shop:orders',
        props_conf:
          '[shop:orders]\nSHOULD_LINEMERGE = false\nLINE_BREAKER = ([\\r\\n]+)(?=\\d{4}-\\d{2}-\\d{2} )\nTIME_FORMAT = %Y-%m-%d %H:%M:%S\nEXTRACT-order = order=(?<order>\\d+)\n',
      },
    },
  },
];

/** The answers to the requests that have an id, by id. */
function answers(server) {
  return new Promise((done, fail) => {
    const byId = new Map();
    const timer = setTimeout(() => fail(new Error(`The server did not answer within ${TIMEOUT_MS} ms.`)), TIMEOUT_MS);
    server.on('error', fail);
    server.on('exit', (code) => fail(new Error(`The server stopped with code ${code} before it answered.`)));
    createInterface({ input: server.stdout }).on('line', (line) => {
      const message = JSON.parse(line);
      if (message.id !== undefined) byId.set(message.id, message);
      if (byId.size === 2) {
        clearTimeout(timer);
        done(byId);
      }
    });
    for (const request of requests) server.stdin.write(`${JSON.stringify(request)}\n`);
  });
}

try {
  execFileSync('tar', ['-xzf', tarball, '-C', dir]);
  const pkg = join(dir, 'package');

  const manifest = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
  assert.equal(
    manifest.dependencies,
    undefined,
    'The manifest names dependencies, so an install is not only the tarball.',
  );
  assert.equal(manifest.private, undefined, 'The manifest is private, so npm refuses to install it.');
  assert.deepEqual(readdirSync(join(pkg, 'dist')).sort(), ['index.js', 'pcre2.wasm', 'simulateWorker.js']);
  for (const notice of ['LICENSE', 'NOTICE.txt', 'LICENCE-PCRE2.txt', 'THIRD-PARTY-LICENCES.txt']) {
    assert.ok(existsSync(join(pkg, notice)), `The tarball has no ${notice}.`);
  }

  const server = spawn(process.execPath, [join(pkg, manifest.bin['propslab-mcp'])], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  try {
    const byId = await answers(server);
    assert.equal(
      byId.get(1).result.serverInfo.version,
      manifest.version,
      'The server reports a version that is not the version of the manifest.',
    );
    const result = byId.get(2).result;
    assert.ok(!result.isError, `simulate failed: ${JSON.stringify(result.content).slice(0, 500)}`);
    const { eventCount, events } = result.structuredContent;
    assert.equal(eventCount, 2);
    assert.deepEqual(
      events.map((e) => e._time),
      ['2026-12-01T10:00:00.000Z', '2026-12-01T10:00:05.000Z'],
    );
    assert.deepEqual(
      events.map((e) => e.fields.order),
      ['17', '18'],
    );
  } finally {
    server.removeAllListeners('exit');
    server.kill();
  }
  console.log(
    `${tarball}: ${manifest.name}@${manifest.version} starts on Node ${process.version} and answers simulate.`,
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
