import { describe, expect, it } from 'vitest';
import { licenseText, packageRootOf, renderLicenses } from './third-party-licenses.ts';

describe('packageRootOf', () => {
  it('finds the package folder of a bundled module, scoped or not, through pnpm', () => {
    expect(packageRootOf('/r/node_modules/.pnpm/three@1/node_modules/three/build/x.js?v=1')).toBe(
      '/r/node_modules/.pnpm/three@1/node_modules/three',
    );
    expect(packageRootOf('\0/r/node_modules/@react-three/fiber/dist/index.js')).toBe(
      '/r/node_modules/@react-three/fiber',
    );
  });

  it('is undefined for our own code', () => {
    expect(packageRootOf('/r/src/main.tsx')).toBeUndefined();
  });
});

describe('licenseText', () => {
  it("prefers the package's own file", () => {
    expect(licenseText({ name: 'a', version: '1', license: 'MIT', text: 'OWN' })).toBe('OWN');
  });

  it('fills the MIT text with the author, or names the authors', () => {
    const withAuthor = licenseText({
      name: 'a',
      version: '1',
      license: 'MIT',
      text: undefined,
      copyright: 'Jane Doe',
    });
    expect(withAuthor).toMatch(/^MIT License\n\nCopyright \(c\) Jane Doe\n\nPermission is hereby/);
    expect(licenseText({ name: 'b', version: '1', license: 'MIT', text: undefined })).toContain(
      'Copyright (c) the b authors',
    );
  });

  it('gives the full Apache-2.0 text, after the holder', () => {
    const text = licenseText({
      name: 'c',
      version: '1',
      license: 'Apache-2.0',
      text: undefined,
      copyright: 'Binomial LLC',
    });
    expect(text.startsWith('Copyright Binomial LLC\n\n')).toBe(true);
    expect(text).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  });
});

describe('renderLicenses', () => {
  it('lists each package once, by name, with version and license', () => {
    const out = renderLicenses([
      { name: 'zod', version: '4', license: 'MIT', text: 'Z' },
      { name: 'three', version: '0.186.1', license: 'MIT', text: 'T' },
    ]);
    expect(out.indexOf('three 0.186.1\nLicense: MIT\n\nT')).toBeLessThan(
      out.indexOf('zod 4\nLicense: MIT\n\nZ'),
    );
    expect(out.startsWith('Dead Signal: third-party software licenses')).toBe(true);
  });
});
