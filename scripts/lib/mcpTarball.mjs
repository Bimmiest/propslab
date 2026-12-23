// The release tarball of the MCP server (ADR 0024): what its manifest says,
// and which packages its licence file must name. The build bundles each
// dependency with esbuild, so the tarball installs nothing, and the notices
// of the bundled code go with it.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * The manifest that the tarball carries. It names no dependencies, because
 * they are in the bundle, and it is not `private`, because npm must install it.
 * @param {{ name: string, version: string, description: string, license: string, bin: Record<string, string>, engines: Record<string, string> }} pkg The package.json of the server.
 */
export function publishManifest(pkg) {
  const { name, version, description, license, bin, engines } = pkg;
  return {
    name,
    version,
    description,
    license,
    repository: {
      type: 'git',
      url: 'git+https://github.com/Bimmiest/propslab.git',
      directory: 'packages/mcp-server',
    },
    bin,
    engines,
  };
}

/**
 * The directory of each package that a source map of the build names, sorted.
 * A nested copy counts as its own package.
 * @param {string} mapPath The path of a `.js.map` file that esbuild wrote.
 * @returns {string[]}
 */
export function bundledPackageDirs(mapPath) {
  const { sources } = JSON.parse(readFileSync(mapPath, 'utf8'));
  const dirs = new Set();
  for (const source of sources) {
    const at = source.lastIndexOf('node_modules/');
    if (at === -1) continue;
    const [first, second] = source.slice(at + 'node_modules/'.length).split('/');
    const name = first.startsWith('@') ? `${first}/${second}` : first;
    dirs.add(resolve(dirname(mapPath), source.slice(0, at), 'node_modules', name));
  }
  return [...dirs].sort();
}

/**
 * The licence text of each bundled package, in one file. A package with no
 * licence file is an error: its licence asks for the text to go with the code.
 * @param {string[]} packageDirs
 * @returns {string}
 */
export function thirdPartyLicences(packageDirs) {
  const sections = packageDirs.map((dir) => {
    const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const file = readdirSync(dir).find((f) => /^licen[cs]e(\.|$)/i.test(f));
    if (file === undefined) throw new Error(`${name}@${version} is in the bundle and has no licence file in ${dir}.`);
    return `${name}@${version} (${license})\n\n${readFileSync(join(dir, file), 'utf8').trim()}\n`;
  });
  const rule = `\n${'-'.repeat(74)}\n\n`;
  return `The code of these packages is in dist/ of this tarball.\n${rule}${sections.join(rule)}`;
}

const README_URL = (tag) => `https://github.com/Bimmiest/propslab/blob/${tag}/packages/mcp-server/README.md`;
/** A target that starts with no scheme and no `#` is a path, which only the repository resolves. */
const RELATIVE = /^(?![a-z][a-z0-9+.-]*:|#)/i;

/**
 * The README as the tarball carries it. The package holds no file that the
 * README links, so each relative link becomes a link to GitHub at the release
 * tag. A relative link in a form that this does not rewrite is an error.
 * @param {string} markdown The README of the server.
 * @param {string} tag The tag of the release.
 */
export function releaseReadme(markdown, tag) {
  const readme = markdown.replace(/(\]\()([^)\s]+)/g, (link, open, target) =>
    RELATIVE.test(target) ? `${open}${new URL(target, README_URL(tag)).href}` : link,
  );
  // Reference definitions and HTML attributes, and an inline link that has a form the line above missed.
  const left = [...readme.matchAll(/(?:\]\(\s*<?|^ {0,3}\[[^\]]+\]:\s*<?|\b(?:href|src)=["'])([^)\s>"']+)/gm)]
    .map((match) => match[1])
    .filter((target) => RELATIVE.test(target));
  if (left.length > 0) throw new Error(`The README of the tarball has relative links: ${left.join(', ')}`);
  return readme;
}

/**
 * The SBOM of the bundle: the SBOM of `npm sbom`, which reads the lockfile,
 * cut to the packages that the bundle holds. It takes the same directories as
 * the licence file, so the two name the same packages.
 * @param {{ metadata: { component: { 'bom-ref': string } }, components: { 'bom-ref': string }[], dependencies: { ref: string, dependsOn: string[] }[] }} sbom
 * @param {string[]} packageDirs
 */
export function bundleSbom(sbom, packageDirs) {
  const bundled = new Set(
    packageDirs.map((dir) => {
      const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      return `${name}@${version}`;
    }),
  );
  const components = sbom.components.filter((c) => bundled.has(c['bom-ref']));
  const listed = new Set(components.map((c) => c['bom-ref']));
  const missing = [...bundled].filter((ref) => !listed.has(ref));
  if (missing.length > 0) throw new Error(`In the bundle and not in the SBOM of npm: ${missing.join(', ')}`);
  const kept = new Set([sbom.metadata.component['bom-ref'], ...listed]);
  const dependencies = sbom.dependencies
    .filter((d) => kept.has(d.ref))
    .map((d) => ({ ...d, dependsOn: d.dependsOn.filter((ref) => kept.has(ref)) }));
  return { ...sbom, components, dependencies };
}
