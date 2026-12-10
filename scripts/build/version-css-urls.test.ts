import { describe, expect, it } from 'vitest';
import { versionCssUrls } from './version-css-urls.ts';

describe('versionCssUrls', () => {
  const hashOf = (path: string): string | undefined =>
    path === '/assets/fonts/a/latin.woff2' ? '0123456789ab' : undefined;

  it('versions public asset URLs, quoted or not', () => {
    const css =
      '@font-face{src:url("/assets/fonts/a/latin.woff2") format("woff2")}' +
      "b{src:url('/assets/fonts/a/latin.woff2')}c{src:url(/assets/fonts/a/latin.woff2)}";
    expect(versionCssUrls(css, hashOf)).toBe(
      '@font-face{src:url("/assets/fonts/a/latin.woff2?v=0123456789ab") format("woff2")}' +
        "b{src:url('/assets/fonts/a/latin.woff2?v=0123456789ab')}" +
        'c{src:url(/assets/fonts/a/latin.woff2?v=0123456789ab)}',
    );
  });

  it('leaves unknown files, relative URLs and already-versioned URLs alone', () => {
    const css =
      'a{src:url("/assets/fonts/missing.woff2")}b{src:url("./local.png")}' +
      'c{src:url("/assets/fonts/a/latin.woff2?v=fedcba987654")}';
    expect(versionCssUrls(css, hashOf)).toBe(css);
  });
});
