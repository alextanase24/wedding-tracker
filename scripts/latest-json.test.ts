import { describe, it, expect } from 'bun:test';
import { buildManifest, isCurrentArtifact, mergePlatforms, platformEntries } from './latest-json';
import type { PlatformEntry } from './latest-json';

const DARWIN: PlatformEntry = {
  signature: 'sig-darwin',
  url: 'https://github.com/o/r/releases/download/v1.2.3/app.app.tar.gz',
};
const WINDOWS: PlatformEntry = {
  signature: 'sig-windows',
  url: 'https://github.com/o/r/releases/download/v1.2.3/app_1.2.3_x64-setup.nsis.zip',
};

function manifest(platforms: Record<string, PlatformEntry>): Record<string, unknown> {
  return JSON.parse(
    buildManifest({
      version: '1.2.3',
      notes: 'note de release',
      pubDate: '2026-12-05T10:00:00.000Z',
      platforms,
    }),
  ) as Record<string, unknown>;
}

describe('buildManifest', () => {
  it('produce manifestul Tauri v2 complet', () => {
    expect(manifest({ 'darwin-aarch64': DARWIN, 'windows-x86_64': WINDOWS })).toEqual({
      version: '1.2.3',
      notes: 'note de release',
      pub_date: '2026-12-05T10:00:00.000Z',
      platforms: { 'darwin-aarch64': DARWIN, 'windows-x86_64': WINDOWS },
    });
  });

  it('păstrează URL-ul encodat', () => {
    const encoded: PlatformEntry = {
      signature: 'sig',
      url: 'https://github.com/o/r/releases/download/v1.2.3/app%20name_1.2.3_x64-setup.nsis.zip',
    };
    const parsed = manifest({ 'windows-x86_64': encoded });
    expect((parsed['platforms'] as Record<string, PlatformEntry>)['windows-x86_64']?.url).toBe(
      encoded.url,
    );
  });

  it('respinge o versiune care începe cu v', () => {
    expect(() =>
      buildManifest({
        version: 'v1.2.3',
        notes: '',
        pubDate: '2026-12-05T10:00:00.000Z',
        platforms: {},
      }),
    ).toThrow();
  });
});

describe('mergePlatforms', () => {
  it('returnează intrarea nouă când nu există manifest', () => {
    expect(mergePlatforms(null, { 'darwin-aarch64': DARWIN })).toEqual({
      'darwin-aarch64': DARWIN,
    });
  });

  it('păstrează platforma existentă și adaugă cea nouă', () => {
    const existing = JSON.stringify({
      version: '1.2.3',
      notes: '',
      pub_date: '2026-12-04T10:00:00.000Z',
      platforms: { 'darwin-aarch64': DARWIN },
    });
    expect(mergePlatforms(existing, { 'windows-x86_64': WINDOWS })).toEqual({
      'darwin-aarch64': DARWIN,
      'windows-x86_64': WINDOWS,
    });
  });

  it('ignoră un JSON invalid și returnează intrarea nouă', () => {
    expect(mergePlatforms('{ nu json', { 'windows-x86_64': WINDOWS })).toEqual({
      'windows-x86_64': WINDOWS,
    });
  });
});

describe('isCurrentArtifact', () => {
  it('ignoră semnătura unei versiuni vechi', () => {
    expect(isCurrentArtifact('app_1.2.2_x64-setup.nsis.zip.sig', '1.2.3')).toBe(false);
    expect(isCurrentArtifact('app_1.2.3_x64-setup.nsis.zip.sig', '1.2.3')).toBe(true);
  });

  it('acceptă .app.tar.gz fără versiune în nume', () => {
    expect(isCurrentArtifact('wedding-tracker.app.tar.gz', '1.2.3')).toBe(true);
  });
});

describe('platformEntries', () => {
  it('ia semnătura Windows din *-setup.exe.sig', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.3_x64-setup.exe', signature: 'sig-windows' },
        { name: 'app_1.2.3_x64_en-US.msi', signature: 'sig-msi' },
      ]),
    ).toEqual({
      'windows-x86_64': {
        signature: 'sig-windows',
        url: 'https://github.com/o/r/releases/download/v1.2.3/app_1.2.3_x64-setup.exe',
      },
    });
  });

  it('aruncă dacă există doar .msi.sig, fără .exe semnat', () => {
    expect(() =>
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.3_x64_en-US.msi', signature: 'sig-msi' },
      ]),
    ).toThrow(/msi/i);
  });

  it('preferă .exe.sig al versiunii curente în locul unui .exe.sig vechi', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.2_x64-setup.exe', signature: 'sig-old' },
        { name: 'app_1.2.3_x64-setup.exe', signature: 'sig-windows' },
      ]),
    ).toEqual({
      'windows-x86_64': {
        signature: 'sig-windows',
        url: 'https://github.com/o/r/releases/download/v1.2.3/app_1.2.3_x64-setup.exe',
      },
    });
  });

  it('preferă .exe.sig în locul unui .nsis.zip.sig legacy', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.3_x64-setup.nsis.zip', signature: 'sig-legacy' },
        { name: 'app_1.2.3_x64-setup.exe', signature: 'sig-windows' },
      ]),
    ).toEqual({
      'windows-x86_64': {
        signature: 'sig-windows',
        url: 'https://github.com/o/r/releases/download/v1.2.3/app_1.2.3_x64-setup.exe',
      },
    });
  });

  it('acceptă *-setup.nsis.zip.sig legacy când lipsește .exe', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.3_x64-setup.nsis.zip', signature: 'sig-legacy' },
        { name: 'app_1.2.3_x64-setup.exe', signature: null },
      ]),
    ).toEqual({
      'windows-x86_64': {
        signature: 'sig-legacy',
        url: 'https://github.com/o/r/releases/download/v1.2.3/app_1.2.3_x64-setup.nsis.zip',
      },
    });
  });

  it('ia semnătura Windows din *-setup.nsis.zip.sig', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.3_x64-setup.nsis.zip', signature: 'sig-windows' },
        { name: 'app_1.2.3_x64-setup.exe', signature: null },
      ]),
    ).toEqual({ 'windows-x86_64': WINDOWS });
  });

  it('ia semnătura macOS din *.app.tar.gz.sig', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app.app.tar.gz', signature: 'sig-darwin' },
        { name: 'app_1.2.3_aarch64.dmg', signature: null },
      ]),
    ).toEqual({ 'darwin-aarch64': DARWIN });
  });

  it('preferă artefactul versiunii curente în locul unei semnături vechi', () => {
    expect(
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app_1.2.2_x64-setup.nsis.zip', signature: 'sig-old' },
        { name: 'app_1.2.3_x64-setup.nsis.zip', signature: 'sig-windows' },
      ]),
    ).toEqual({ 'windows-x86_64': WINDOWS });
  });

  it('aruncă la doi candidați fără versiune în nume', () => {
    expect(() =>
      platformEntries('o/r', 'v1.2.3', '1.2.3', [
        { name: 'app-x64-setup.nsis.zip', signature: 'sig-a' },
        { name: 'app-other-x64-setup.nsis.zip', signature: 'sig-b' },
      ]),
    ).toThrow(/ambigue/);
  });
});
