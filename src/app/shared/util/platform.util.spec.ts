import { isMacPlatform } from './platform.util';

describe('isMacPlatform', () => {
  it('recunoaște macOS', () => {
    expect(
      isMacPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      ),
    ).toBe(true);
  });

  it('recunoaște iPhone și iPad', () => {
    expect(isMacPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true);
    expect(isMacPlatform('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe(true);
  });

  it('nu confundă Windows sau Linux cu macOS', () => {
    expect(isMacPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    expect(isMacPlatform('Mozilla/5.0 (X11; Linux x86_64)')).toBe(false);
  });
});
