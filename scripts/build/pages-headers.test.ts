import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseHeadersFile, siteHeaders } from './pages-headers.ts';

describe('parseHeadersFile', () => {
  it('reads rules, their headers, and skips comments', () => {
    const rules = parseHeadersFile(
      '# c\n/assets/*\n  Cache-Control: public, max-age=1\n\n/*\n  A: b: c\n  # inner\n  X: y\n',
    );
    expect([...rules.keys()]).toEqual(['/assets/*', '/*']);
    expect(rules.get('/assets/*')).toEqual({ 'Cache-Control': 'public, max-age=1' });
    expect(rules.get('/*')).toEqual({ A: 'b: c', X: 'y' });
  });

  it('refuses a header outside a rule', () => {
    expect(() => parseHeadersFile('  A: b\n')).toThrow(/stray line/);
  });
});

describe("the site's _headers", () => {
  const file = join(resolve(import.meta.dirname, '../..'), 'public/_headers');

  it('has a CSP that keeps requests to our own origin', () => {
    const csp = siteHeaders(file)['Content-Security-Policy'] ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self' data: blob:");
    expect(csp).toContain("object-src 'none'");
  });

  it('caches only assets/ as immutable, in one rule', () => {
    // Rules that match one request add up (comma-joined): only /assets/* may set Cache-Control.
    const rules = parseHeadersFile(readFileSync(file, 'utf8'));
    const cached = [...rules].filter(([, headers]) => 'Cache-Control' in headers);
    expect(cached).toEqual([
      ['/assets/*', { 'Cache-Control': 'public, max-age=31536000, immutable' }],
    ]);
  });
});
