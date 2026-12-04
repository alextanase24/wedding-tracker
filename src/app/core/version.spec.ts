import { describe, expect, it } from 'vitest';

import { isNewerVersion } from './version';

describe('isNewerVersion', () => {
  it('detectează o versiune mai nouă', () => {
    expect(isNewerVersion('0.8.1', '0.8.0')).toBe(true);
    expect(isNewerVersion('v0.9.0', '0.8.9')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.99.99')).toBe(true);
  });

  it('nu consideră mai nouă aceeași versiune sau una mai veche', () => {
    expect(isNewerVersion('0.8.0', '0.8.0')).toBe(false);
    expect(isNewerVersion('0.7.9', '0.8.0')).toBe(false);
  });

  it('ignoră sufixele de prerelease', () => {
    expect(isNewerVersion('0.8.1-beta.1', '0.8.0')).toBe(true);
  });

  it('respinge tag-urile nenumerice', () => {
    expect(isNewerVersion('release-1', '0.8.0')).toBe(false);
    expect(isNewerVersion('', '0.8.0')).toBe(false);
  });
});
