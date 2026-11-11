/**
 * Layer check: enforces the import rules of ARCHITECTURE §4 (hard) over `src/`.
 * Run by `pnpm check` (`node scripts/check-layers.ts`); exits 1 on any violation.
 *
 * Static imports are found by line-anchored matching. That is reliable because Biome formats every
 * `import`/`export … from` statement to start at column 0. `import type` / `export type` count as
 * type-only. Inline `{ type X }` specifiers do not: under `verbatimModuleSyntax` they still load
 * the module at runtime.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

export type Layer = 'app' | 'ui' | 'game' | 'engine' | 'content' | 'workers' | 'generated';

export type ImportRef = {
  readonly specifier: string;
  readonly typeOnly: boolean;
  readonly line: number;
};

export type Violation = {
  readonly file: string;
  readonly line: number;
  readonly specifier: string;
  readonly reason: string;
};

type Rule = {
  /** Paths under `src/` (a layer, or a layer subfolder) this layer may import at runtime. */
  readonly value: readonly string[];
  /** Extra paths allowed through `import type` / `export type` only. */
  readonly typeOnly: readonly string[];
  /** Third-party packages allowed for runtime imports. Type-only imports of any package are fine. */
  readonly packages: 'any' | readonly string[];
};

/** ARCHITECTURE §4. Change the doc and this table together. */
export const RULES: Readonly<Record<Layer, Rule>> = {
  app: {
    value: ['app', 'ui', 'game', 'engine', 'content', 'generated'],
    typeOnly: [],
    packages: 'any',
  },
  ui: { value: ['ui', 'game', 'content', 'generated'], typeOnly: ['engine'], packages: 'any' },
  game: { value: ['game', 'engine', 'content', 'generated'], typeOnly: [], packages: 'any' },
  engine: { value: ['engine'], typeOnly: [], packages: 'any' },
  content: { value: ['content'], typeOnly: ['engine', 'generated'], packages: ['zod'] },
  workers: {
    value: [
      'workers',
      'engine/procgen',
      'engine/audio/dsp',
      'engine/nav',
      'engine/streaming/worker-host',
      'content',
      'generated',
    ],
    typeOnly: ['engine'],
    packages: 'any',
  },
  generated: { value: ['generated'], typeOnly: [], packages: [] },
};

const LAYERS = Object.keys(RULES) as readonly Layer[];

const ALIASES: Readonly<Record<string, Layer>> = {
  '@app/': 'app',
  '@ui/': 'ui',
  '@engine/': 'engine',
  '@game/': 'game',
  '@content/': 'content',
  '@workers/': 'workers',
  '@generated/': 'generated',
};

const STATIC_IMPORT = /^(import|export)\s+(type\s+)?(?:[^;'"]*?\s+from\s+)?['"]([^'"\n]+)['"]/gm;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
// Blank out whole-line comments so `import('…')` mentioned in prose isn't counted.
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*).*$/gm;

function lineOf(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

/** Every import specifier in a TS/TSX source, with its line and whether it is type-only. */
export function extractImports(source: string): ImportRef[] {
  const refs: ImportRef[] = [];
  for (const m of source.matchAll(STATIC_IMPORT)) {
    const specifier = m[3];
    if (specifier)
      refs.push({ specifier, typeOnly: m[2] !== undefined, line: lineOf(source, m.index) });
  }
  const code = source.replace(COMMENT_LINE, (c) => ' '.repeat(c.length));
  for (const m of code.matchAll(DYNAMIC_IMPORT)) {
    const specifier = m[1];
    if (specifier) refs.push({ specifier, typeOnly: false, line: lineOf(code, m.index) });
  }
  return refs.sort((a, b) => a.line - b.line);
}

/** Layer of a file, from its path relative to `src/` (posix). Root files (`main.tsx`) are app. */
export function layerOf(srcPath: string): Layer | undefined {
  const [first, ...rest] = srcPath.split('/');
  if (rest.length === 0) return 'app';
  return LAYERS.find((l) => l === first);
}

type Target =
  | { readonly kind: 'local'; readonly path: string }
  | { readonly kind: 'package'; readonly name: string }
  | { readonly kind: 'builtin' }
  | { readonly kind: 'asset' }
  | { readonly kind: 'outside' };

/** Classifies a specifier imported from `fromSrcPath` (a path relative to `src/`). */
export function resolveTarget(fromSrcPath: string, specifier: string): Target {
  const spec = specifier.split('?')[0] ?? specifier;
  if (spec.startsWith('node:')) return { kind: 'builtin' };
  if (spec.startsWith('/') || spec.startsWith('virtual:')) return { kind: 'asset' };
  for (const [prefix, layer] of Object.entries(ALIASES)) {
    if (spec.startsWith(prefix))
      return { kind: 'local', path: `${layer}/${spec.slice(prefix.length)}` };
  }
  if (spec.startsWith('.')) {
    const path = posix.normalize(posix.join(posix.dirname(fromSrcPath), spec));
    return path.startsWith('..') ? { kind: 'outside' } : { kind: 'local', path };
  }
  const parts = spec.split('/');
  const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? spec);
  return { kind: 'package', name };
}

function allows(paths: readonly string[], target: string): boolean {
  return paths.some((p) => target === p || target.startsWith(`${p}/`));
}

/** Checks one file's imports against the layer rules. `srcPath` is relative to `src/` (posix). */
export function checkFile(srcPath: string, source: string): Violation[] {
  const layer = layerOf(srcPath);
  if (!layer) {
    return [
      { file: srcPath, line: 1, specifier: '', reason: 'file is not inside a known layer folder' },
    ];
  }
  const rule = RULES[layer];
  const violations: Violation[] = [];
  for (const ref of extractImports(source)) {
    const target = resolveTarget(srcPath, ref.specifier);
    const fail = (reason: string): void => {
      violations.push({ file: srcPath, line: ref.line, specifier: ref.specifier, reason });
    };
    switch (target.kind) {
      case 'asset':
        break;
      case 'builtin':
        fail('src/ is browser code: Node built-ins are not allowed');
        break;
      case 'outside':
        fail('relative import escapes src/');
        break;
      case 'package':
        if (!ref.typeOnly && rule.packages !== 'any' && !rule.packages.includes(target.name)) {
          fail(`${layer} may only import these packages: ${rule.packages.join(', ') || 'none'}`);
        }
        break;
      case 'local': {
        if (allows(rule.value, target.path)) break;
        if (ref.typeOnly && allows(rule.typeOnly, target.path)) break;
        const typeHint = allows(rule.typeOnly, target.path)
          ? ' (type-only imports are allowed)'
          : '';
        fail(`${layer} must not import ${target.path.split('/')[0]}${typeHint}`);
        break;
      }
    }
  }
  return violations;
}

function listSources(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx|mts)$/.test(e.name))
    .map((e) => join(e.parentPath, e.name));
}

function main(): void {
  const srcDir = join(import.meta.dirname, '..', 'src');
  const files = listSources(srcDir);
  const violations = files.flatMap((abs) => {
    const srcPath = relative(srcDir, abs).split(sep).join('/');
    return checkFile(srcPath, readFileSync(abs, 'utf8'));
  });
  for (const v of violations) {
    console.error(`src/${v.file}:${v.line}  '${v.specifier}'  ${v.reason}`);
  }
  if (violations.length > 0) {
    console.error(`\nLayer check failed: ${violations.length} violation(s). See ARCHITECTURE §4.`);
    process.exitCode = 1;
  } else {
    console.log(`Layer check passed (${files.length} files).`);
  }
}

if (import.meta.main) main();
