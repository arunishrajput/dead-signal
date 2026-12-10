/**
 * `third-party-licenses.txt` (P19.3): every npm package whose code ships in the build (the main
 * bundle's and the workers' modules), with its version, its license and its license file's text, as
 * MIT and Apache-2.0 ask of anyone who distributes the code. The credits link to it. Assets have
 * their own ledger, `credits.json` (ASSETS §7).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export const LICENSES_FILE = 'third-party-licenses.txt';

export type PackageLicense = {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  /** The package's own license file, when it ships one. */
  readonly text: string | undefined;
  /** For a package without a file: the holder its MIT text names. */
  readonly copyright?: string;
};

const TEXTS = join(import.meta.dirname, 'licenses');

/** A package's license text: its own file, else the standard text of its license. */
export function licenseText(p: PackageLicense): string {
  if (p.text !== undefined) return p.text;
  if (p.license === 'MIT') {
    return readFileSync(join(TEXTS, 'MIT.txt'), 'utf8')
      .replace('{copyright}', `Copyright (c) ${p.copyright ?? `the ${p.name} authors`}`)
      .trim();
  }
  if (p.license === 'Apache-2.0') {
    const notice = p.copyright === undefined ? '' : `Copyright ${p.copyright}\n\n`;
    return `${notice}${readFileSync(join(TEXTS, 'Apache-2.0.txt'), 'utf8').trim()}`;
  }
  return `(No license file ships with the package; its package.json declares ${p.license}.)`;
}

/** Packages whose package.json leaves out the license their repository states. */
const LICENSE_FIXES: Readonly<Record<string, string>> = {
  '@react-three/rapier': 'MIT', // github.com/pmndrs/react-three-rapier: LICENSE, MIT
};

/** Code inside three's package with licenses of its own (three's LICENSE covers only three). */
export function embeddedLicenses(nodeModules: string): PackageLicense[] {
  const meshopt = join(nodeModules, 'meshoptimizer/LICENSE.md');
  return [
    {
      name: 'Basis Universal transcoder (three/examples/jsm/libs/basis, run by KTX2Loader)',
      version: 'as shipped with three',
      license: 'Apache-2.0',
      text: undefined,
      copyright: 'Binomial LLC (github.com/BinomialLLC/basis_universal)',
    },
    {
      name: 'meshoptimizer decoder (three/examples/jsm/libs/meshopt_decoder.module.js)',
      version: 'as shipped with three',
      license: 'MIT',
      text: existsSync(meshopt) ? readFileSync(meshopt, 'utf8').trim() : undefined,
      copyright: 'Arseny Kapoulkine',
    },
  ];
}

/** The `node_modules/<name>` folder a bundled module id lives in, or undefined for our own code. */
export function packageRootOf(id: string): string | undefined {
  const path = id.replace(/^\0/, '').split('?')[0] ?? '';
  const marker = '/node_modules/';
  const at = path.lastIndexOf(marker);
  if (at < 0) return undefined;
  const [scope, name] = path.slice(at + marker.length).split('/');
  if (!scope) return undefined;
  const pkg = scope.startsWith('@') && name ? `${scope}/${name}` : scope;
  return `${path.slice(0, at + marker.length)}${pkg}`;
}

function readPackage(root: string): PackageLicense | undefined {
  const manifest = join(root, 'package.json');
  if (!existsSync(manifest)) return undefined;
  const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as {
    name?: string;
    version?: string;
    license?: string | { type?: string };
    author?: string | { name?: string };
  };
  const name = pkg.name ?? root;
  const file = readdirSync(root).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  return {
    name,
    version: pkg.version ?? '?',
    license:
      (typeof pkg.license === 'string' ? pkg.license : pkg.license?.type) ??
      LICENSE_FIXES[name] ??
      'unstated',
    text: file === undefined ? undefined : readFileSync(join(root, file), 'utf8').trim(),
    ...(author === undefined ? {} : { copyright: author }),
  };
}

/** The file: a header, then one section per package, sorted by name. */
export function renderLicenses(packages: readonly PackageLicense[]): string {
  const rule = '-'.repeat(78);
  const sections = [...packages]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) =>
      [rule, `${p.name} ${p.version}`, `License: ${p.license}`, '', licenseText(p)].join('\n'),
    );
  return [
    'Dead Signal: third-party software licenses',
    '',
    'The open-source code that runs in this game, with the license each package is under.',
    'Assets (models, textures, sounds, fonts, voices) are credited in credits.json and in the',
    "game's Credits.",
    '',
    ...sections,
    rule,
    '',
  ].join('\n');
}

/**
 * One collector for the main build and the worker builds (`worker.plugins`): each records the
 * packages its chunks hold; the main build, whose bundle closes after its workers', writes the file.
 */
export function thirdPartyLicenses(nodeModules: string): {
  main: () => Plugin;
  worker: () => Plugin;
} {
  const roots = new Set<string>();
  const collect = (bundle: Record<string, { type: string; moduleIds?: readonly string[] }>) => {
    for (const output of Object.values(bundle)) {
      if (output.type !== 'chunk') continue;
      for (const id of output.moduleIds ?? []) {
        const root = packageRootOf(id);
        if (root) roots.add(root);
      }
    }
  };
  return {
    worker: () => ({
      name: 'ds:third-party-licenses:worker',
      apply: 'build',
      generateBundle: (_options, bundle) => collect(bundle),
    }),
    main: () => ({
      name: 'ds:third-party-licenses',
      apply: 'build',
      generateBundle(_options, bundle) {
        collect(bundle);
        const packages = [...roots]
          .map(readPackage)
          .filter((p): p is PackageLicense => p !== undefined);
        // A package can sit in node_modules more than once (two versions, or pnpm's links).
        const unique = new Map(packages.map((p) => [`${p.name}@${p.version}`, p]));
        this.emitFile({
          type: 'asset',
          fileName: LICENSES_FILE,
          source: renderLicenses([...unique.values(), ...embeddedLicenses(nodeModules)]),
        });
      },
    }),
  };
}
