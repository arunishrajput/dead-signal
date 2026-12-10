/**
 * Reads `public/_headers` (Cloudflare Pages' format, P19.2) so `vite preview` can send the site's
 * headers too: the e2e build and the perf tools then run under the deployed Content-Security-Policy,
 * and a violation fails a spec here instead of reaching players.
 */
import { readFileSync } from 'node:fs';

export type HeaderRules = ReadonlyMap<string, Readonly<Record<string, string>>>;

/** `path` lines start a rule; indented `Name: value` lines belong to it; `#` lines are comments. */
export function parseHeadersFile(text: string): HeaderRules {
  const rules = new Map<string, Record<string, string>>();
  let current: Record<string, string> | undefined;
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = {};
      rules.set(line.trim(), current);
      continue;
    }
    const colon = line.indexOf(':');
    if (current === undefined || colon < 0)
      throw new Error(`_headers: stray line "${line.trim()}"`);
    current[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return rules;
}

/** The headers of the site-wide `/*` rule of a `_headers` file. */
export function siteHeaders(file: string): Record<string, string> {
  return { ...parseHeadersFile(readFileSync(file, 'utf8')).get('/*') };
}
