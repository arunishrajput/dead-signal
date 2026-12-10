import { describe, expect, it } from 'vitest';
import { deployArgs, PROJECT, previewBranch, readCredentials } from './site.ts';

describe('readCredentials', () => {
  it('reads both values', () => {
    const text = 'ELEVENLABS_API_KEY=x\nCLOUDFLARE_API_TOKEN=tok\nCLOUDFLARE_ACCOUNT_ID= acc \n';
    expect(readCredentials(text)).toEqual({ token: 'tok', account: 'acc' });
  });

  it('names what is missing or empty', () => {
    expect(readCredentials('CLOUDFLARE_API_TOKEN=\n')).toEqual({
      missing: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
    });
    expect(readCredentials('CLOUDFLARE_API_TOKEN=tok')).toEqual({
      missing: ['CLOUDFLARE_ACCOUNT_ID'],
    });
  });
});

describe('previewBranch', () => {
  it('accepts subdomain-safe names, lowercased', () => {
    expect(previewBranch('P19-qa')).toBe('p19-qa');
  });

  it('refuses production, spaces and over-long names', () => {
    expect(() => previewBranch('main')).toThrow(/not "main"/);
    expect(() => previewBranch('a b')).toThrow();
    expect(() => previewBranch('-x')).toThrow();
    expect(() => previewBranch('x'.repeat(29))).toThrow();
  });
});

describe('deployArgs', () => {
  it('uploads dist/ to the project on the branch, with the commit', () => {
    expect(
      deployArgs({ branch: 'main', commitHash: 'abc', commitMessage: 'feat: x', dirty: false }),
    ).toEqual([
      'pages',
      'deploy',
      'dist',
      `--project-name=${PROJECT}`,
      '--branch=main',
      '--commit-hash=abc',
      '--commit-message=feat: x',
      '--commit-dirty=false',
    ]);
  });
});
