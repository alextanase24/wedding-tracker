import { describe, it, expect } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { bump, run } from './increment-version';

const FILES = [
  'package.json',
  'src-tauri/Cargo.toml',
  'src-tauri/tauri.conf.json',
  'src-tauri/Cargo.lock',
];
const FRONTEND = ['package.json'];
const BACKEND = ['src-tauri/Cargo.toml', 'src-tauri/Cargo.lock'];
const ALL = [...FRONTEND, ...BACKEND];
const TAURI_VERSION = '../package.json';
const LEVELS = ['major', 'minor', 'patch'] as const;
const SCOPES = ['frontend', 'backend', 'all'] as const;

type Files = Record<string, string>;

/** Fixture minim, independent de versiunile reale din repo. */
function fixture(frontend = '1.2.3', backend = '1.2.3'): Files {
  return {
    'package.json': [
      '{',
      '  "name": "app",',
      `  "version": "${frontend}",`,
      '  "scripts": {',
      '    "tauri": "tauri"',
      '  }',
      '}',
      '',
    ].join('\n'),
    'src-tauri/Cargo.toml': [
      '[package]',
      'name = "app"',
      `version = "${backend}"`,
      'edition = "2024"',
      '',
      '[lib]',
      'name = "app_lib"',
      'crate-type = ["staticlib", "cdylib", "rlib"]',
      '',
    ].join('\n'),
    'src-tauri/tauri.conf.json': [
      '{',
      '  "productName": "app",',
      `  "version": "${TAURI_VERSION}",`,
      '  "identifier": "com.app.dev"',
      '}',
      '',
    ].join('\n'),
    'src-tauri/Cargo.lock': [
      'version = 4',
      '',
      '[[package]]',
      'name = "other"',
      'version = "0.4.0"',
      '',
      '[[package]]',
      'name = "app"',
      `version = "${backend}"`,
      'dependencies = [',
      ' "chrono",',
      ']',
      '',
    ].join('\n'),
  };
}

interface Fixture {
  dir: string;
  original: Map<string, string>;
}

/** Creează un director temporar cu fișierele date. */
function make(files: Files = fixture()): Fixture {
  const dir = mkdtempSync(join(tmpdir(), 'wt-increment-'));
  for (const file of FILES) {
    const dest = join(dir, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, files[file] ?? '', 'utf8');
  }
  return { dir, original: snapshot(dir) };
}

function snapshot(dir: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const file of FILES) {
    map.set(file, readFileSync(join(dir, file), 'utf8'));
  }
  return map;
}

function cleanup(target: Fixture): void {
  rmSync(target.dir, { recursive: true, force: true });
}

function read(dir: string, file: string): string {
  return readFileSync(join(dir, file), 'utf8');
}

function write(dir: string, file: string, text: string): void {
  writeFileSync(join(dir, file), text, 'utf8');
}

function versionOf(dir: string): string {
  return (JSON.parse(read(dir, 'package.json')) as { version: string }).version;
}

function tauriVersionOf(dir: string): string {
  return (JSON.parse(read(dir, 'src-tauri/tauri.conf.json')) as { version: string }).version;
}

function cargoOf(dir: string): string {
  const match = read(dir, 'src-tauri/Cargo.toml').match(/\[package\][\s\S]*?version = "([^"]+)"/);
  return match?.[1] ?? '';
}

function lockOf(dir: string): string {
  const match = read(dir, 'src-tauri/Cargo.lock').match(/name = "app"\nversion = "([^"]+)"/);
  return match?.[1] ?? '';
}

function expectFrontend(dir: string, version: string): void {
  expect(versionOf(dir)).toBe(version);
}

function expectBackend(dir: string, version: string): void {
  expect(cargoOf(dir)).toBe(version);
  expect(lockOf(dir)).toBe(version);
}

function untouched(target: Fixture, written: string[]): void {
  for (const file of FILES) {
    if (written.includes(file)) continue;
    expect(read(target.dir, file)).toBe(target.original.get(file));
  }
}

function unchanged(target: Fixture): void {
  for (const file of FILES) {
    expect(read(target.dir, file)).toBe(target.original.get(file));
  }
}

describe('bump', () => {
  it('calculează major', () => {
    expect(bump('0.1.0', 'major')).toEqual({ from: '0.1.0', to: '1.0.0' });
  });

  it('calculează minor', () => {
    expect(bump('0.1.0', 'minor')).toEqual({ from: '0.1.0', to: '0.2.0' });
  });

  it('calculează patch', () => {
    expect(bump('0.1.0', 'patch')).toEqual({ from: '0.1.0', to: '0.1.1' });
  });

  it('respinge o versiune invalidă', () => {
    expect(() => bump('x.y.z', 'patch')).toThrow();
  });
});

describe('run pe scope × nivel', () => {
  for (const scope of SCOPES) {
    for (const level of LEVELS) {
      it(`${scope} ${level}`, () => {
        const target = make();
        try {
          const feFrom = versionOf(target.dir);
          const beFrom = cargoOf(target.dir);
          expect(run([scope, level], target.dir)).toBe(0);
          if (scope === 'frontend' || scope === 'all') {
            expectFrontend(target.dir, bump(feFrom, level).to);
          }
          if (scope === 'backend' || scope === 'all') {
            expectBackend(target.dir, bump(beFrom, level).to);
          }
          const written = scope === 'all' ? ALL : scope === 'frontend' ? FRONTEND : BACKEND;
          untouched(target, written);
        } finally {
          cleanup(target);
        }
      });
    }
  }

  it('frontend nu atinge fișierele backend', () => {
    const target = make();
    try {
      expect(run(['frontend'], target.dir)).toBe(0);
      untouched(target, FRONTEND);
    } finally {
      cleanup(target);
    }
  });

  it('backend nu atinge fișierele frontend', () => {
    const target = make();
    try {
      expect(run(['backend'], target.dir)).toBe(0);
      untouched(target, BACKEND);
    } finally {
      cleanup(target);
    }
  });

  it('frontend ignoră un Cargo.lock stricat', () => {
    const target = make();
    try {
      write(target.dir, 'src-tauri/Cargo.lock', 'stricat');
      expect(run(['frontend'], target.dir)).toBe(0);
      expectFrontend(target.dir, '1.2.4');
    } finally {
      cleanup(target);
    }
  });
});

describe('versiuni divergente', () => {
  it('frontend pornește din propria versiune', () => {
    const target = make(fixture('2.3.4', '0.9.7'));
    try {
      expect(run(['frontend', 'minor'], target.dir)).toBe(0);
      expectFrontend(target.dir, '2.4.0');
      untouched(target, FRONTEND);
    } finally {
      cleanup(target);
    }
  });

  it('backend pornește din propria versiune', () => {
    const target = make(fixture('2.3.4', '0.9.7'));
    try {
      expect(run(['backend', 'major'], target.dir)).toBe(0);
      expectBackend(target.dir, '1.0.0');
      untouched(target, BACKEND);
    } finally {
      cleanup(target);
    }
  });

  it('all crește fiecare parte din propria versiune', () => {
    const target = make(fixture('2.3.4', '0.9.7'));
    try {
      expect(run(['all', 'minor'], target.dir)).toBe(0);
      expectFrontend(target.dir, '2.4.0');
      expectBackend(target.dir, '0.10.0');
    } finally {
      cleanup(target);
    }
  });
});

describe('argumente invalide', () => {
  it('scope necunoscut -> 1, fără scrieri', () => {
    const target = make();
    try {
      expect(run(['nope', 'patch'], target.dir)).toBe(1);
      unchanged(target);
    } finally {
      cleanup(target);
    }
  });

  it('nivel necunoscut -> 1, fără scrieri', () => {
    const target = make();
    try {
      expect(run(['all', 'huge'], target.dir)).toBe(1);
      unchanged(target);
    } finally {
      cleanup(target);
    }
  });

  it('scope lipsă -> 1, fără scrieri', () => {
    const target = make();
    try {
      expect(run([], target.dir)).toBe(1);
      unchanged(target);
    } finally {
      cleanup(target);
    }
  });
});

describe('erori de formă', () => {
  it('all nu modifică tauri.conf.json, care indică package.json', () => {
    const target = make();
    try {
      expect(tauriVersionOf(target.dir)).toBe(TAURI_VERSION);
      expect(run(['all', 'patch'], target.dir)).toBe(0);
      expect(tauriVersionOf(target.dir)).toBe(TAURI_VERSION);
      expect(read(target.dir, 'src-tauri/tauri.conf.json')).toBe(
        target.original.get('src-tauri/tauri.conf.json'),
      );
    } finally {
      cleanup(target);
    }
  });

  it('entry app lipsă din Cargo.lock -> 1, fără scrieri parțiale', () => {
    const target = make();
    try {
      const broken = '[[package]]\nname = "other"\nversion = "1.0.0"\n';
      write(target.dir, 'src-tauri/Cargo.lock', broken);
      target.original.set('src-tauri/Cargo.lock', broken);
      expect(run(['backend', 'patch'], target.dir)).toBe(1);
      unchanged(target);
    } finally {
      cleanup(target);
    }
  });

  it('[package] lipsă din Cargo.toml -> 1, fără scrieri parțiale', () => {
    const target = make();
    try {
      const broken = '[lib]\nname = "app_lib"\n';
      write(target.dir, 'src-tauri/Cargo.toml', broken);
      target.original.set('src-tauri/Cargo.toml', broken);
      expect(run(['backend', 'patch'], target.dir)).toBe(1);
      unchanged(target);
    } finally {
      cleanup(target);
    }
  });
});
