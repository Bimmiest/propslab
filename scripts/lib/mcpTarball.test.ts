import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundledPackageDirs, publishManifest, thirdPartyLicences } from './mcpTarball.mjs';

// What the release tarball of the MCP server says and carries (ADR 0024).
// scripts/check-mcp-tarball.mjs proves the packed tarball itself.

/** A package directory with a manifest, and a licence file if `licenceFile` names one. */
function packageDir(root: string, name: string, licenceFile?: string): string {
  const dir = join(root, 'node_modules', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.2.3', license: 'MIT' }));
  if (licenceFile !== undefined) writeFileSync(join(dir, licenceFile), `The licence of ${name}.\n`);
  return dir;
}

describe('publishManifest', () => {
  it('keeps what npm needs to install and start the server, and names no dependency', () => {
    // The package.json of the server has more keys than the manifest keeps.
    const pkg = {
      name: 'propslab-mcp',
      private: true,
      version: '0.1.0',
      description: 'd',
      license: 'MIT',
      engines: { node: '>=22.13.0' },
      devEngines: { runtime: { name: 'node' } },
      bin: { 'propslab-mcp': 'dist/index.js' },
      scripts: { build: 'x' },
      dependencies: { zod: '^4.0.0' },
      devDependencies: { vitest: '^5.0.0' },
    };
    const manifest = publishManifest(pkg);
    expect(Object.keys(manifest)).toEqual([
      'name',
      'version',
      'description',
      'license',
      'repository',
      'bin',
      'engines',
    ]);
    expect(manifest.bin).toEqual({ 'propslab-mcp': 'dist/index.js' });
    expect(manifest.engines).toEqual({ node: '>=22.13.0' });
    expect(manifest.repository.directory).toBe('packages/mcp-server');
  });
});

describe('bundledPackageDirs', () => {
  it('names each package of the source map one time, with a scope and a nested copy, and no source of the server', () => {
    const root = mkdtempSync(join(tmpdir(), 'mcp-tarball-'));
    mkdirSync(join(root, 'dist'));
    const map = join(root, 'dist', 'index.js.map');
    writeFileSync(
      map,
      JSON.stringify({
        sources: [
          '../src/index.ts',
          '../node_modules/zod/v4/core/util.js',
          '../node_modules/zod/index.js',
          '../node_modules/@scope/pkg/dist/a.js',
          '../node_modules/ajv/node_modules/json-schema-traverse/index.js',
        ],
      }),
    );
    expect(bundledPackageDirs(map)).toEqual([
      join(root, 'node_modules', '@scope', 'pkg'),
      join(root, 'node_modules', 'ajv', 'node_modules', 'json-schema-traverse'),
      join(root, 'node_modules', 'zod'),
    ]);
  });
});

describe('thirdPartyLicences', () => {
  it('gives the name, the version, the licence and the licence text of each package', () => {
    const root = mkdtempSync(join(tmpdir(), 'mcp-tarball-'));
    const text = thirdPartyLicences([packageDir(root, 'one', 'LICENSE'), packageDir(root, 'two', 'licence.md')]);
    expect(text).toContain('one@1.2.3 (MIT)\n\nThe licence of one.');
    expect(text).toContain('two@1.2.3 (MIT)\n\nThe licence of two.');
  });

  it('fails for a bundled package that has no licence file, and names it', () => {
    const root = mkdtempSync(join(tmpdir(), 'mcp-tarball-'));
    expect(() => thirdPartyLicences([packageDir(root, 'bare')])).toThrow(
      /bare@1\.2\.3 is in the bundle and has no licence file/,
    );
  });
});
