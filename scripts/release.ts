// Publică pe GitHub release-ul versiunii din package.json, cu instalerele deja construite.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifest, isCurrentArtifact, mergePlatforms, platformEntries } from './latest-json';
import type { Artifact } from './latest-json';

/** Rezultatul unei comenzi gh. */
interface GhResult {
  status: number;
  stdout: string;
  stderr: string;
}

const BUNDLE_DIR = 'src-tauri/target/release/bundle';
const TAURI_CONF = 'src-tauri/tauri.conf.json';
const EXCLUDED = /\.blockmap$/i;

type Platform = 'windows' | 'macos' | 'linux';

const PLATFORMS: Platform[] = ['windows', 'macos', 'linux'];

const PLATFORM_GLOBS: Record<Platform, string[]> = {
  windows: ['**/*.{msi,exe,zip,sig}'],
  macos: ['**/*.{dmg,tar.gz,sig}'],
  linux: ['**/*.{deb,rpm,AppImage}'],
};

function usage(): string {
  return [
    'usage: bun run release [--platform windows|macos|linux] [--help]',
    '       bun scripts/release.ts [windows|macos|linux]',
    '',
    'Publică release-ul v<versiune> pe GitHub cu instalerele platformei alese',
    `din ${BUNDLE_DIR}.`,
    '',
    'Platforma implicită se detectează din sistemul curent:',
    '  windows  msi, exe',
    '  macos    dmg, app.tar.gz',
    '  linux    deb, rpm, AppImage',
    '',
    'Scripturi:',
    '  bun run release            # platforma curentă',
    '  bun run release:windows    # --platform windows',
    '  bun run release:macos      # --platform macos',
    '',
    'Necesită GitHub CLI (`gh`) autentificat. Dacă release-ul există deja,',
    'instalerele se adaugă cu --clobber (util pentru al doilea OS).',
    '',
    'Construiește întâi instalerele: bun run installer',
  ].join('\n');
}

function isPlatform(value: string): value is Platform {
  return (PLATFORMS as string[]).includes(value);
}

function defaultPlatform(): Platform {
  switch (process.platform) {
    case 'win32':
      return 'windows';
    case 'darwin':
      return 'macos';
    default:
      return 'linux';
  }
}

/** Extrage platforma din argumente; null dacă argumentele sunt invalide. */
function parsePlatform(args: string[]): Platform | null {
  let platform: Platform | null = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;
    let value: string | undefined;
    if (arg === '--platform') {
      value = args[i + 1];
      i += 1;
    } else if (arg.startsWith('--platform=')) {
      value = arg.slice('--platform='.length);
    } else if (isPlatform(arg)) {
      value = arg;
    } else {
      return null;
    }
    if (value === undefined || !isPlatform(value)) {
      return null;
    }
    platform = value;
  }
  return platform ?? defaultPlatform();
}

function versionField(text: string, file: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${file}:1 JSON invalid`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${file}:1 structură invalidă`);
  }
  const version = (parsed as Record<string, unknown>)['version'];
  if (typeof version !== 'string' || version === '') {
    throw new Error(`${file} cheia "version" lipsă sau invalidă`);
  }
  return version;
}

function versionOf(root: string): string {
  const version = versionField(readFileSync(join(root, 'package.json'), 'utf8'), 'package.json');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('package.json cheia "version" lipsă sau invalidă');
  }
  return version;
}

/** Versiunea efectivă din tauri.conf.json, urmărind o referință către un fișier JSON. */
function tauriVersionOf(root: string): string {
  const declared = versionField(readFileSync(join(root, TAURI_CONF), 'utf8'), TAURI_CONF);
  if (!declared.endsWith('.json')) {
    if (!/^\d+\.\d+\.\d+$/.test(declared)) {
      throw new Error(`${TAURI_CONF} cheia "version" lipsă sau invalidă`);
    }
    return declared;
  }
  const ref = resolve(root, 'src-tauri', declared);
  const version = versionField(readFileSync(ref, 'utf8'), declared);
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`${declared} cheia "version" lipsă sau invalidă`);
  }
  return version;
}

function quote(arg: string): string {
  return /^[\w@%+=:,./\\-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
}

function command(args: string[]): string {
  return ['gh', ...args].map(quote).join(' ');
}

function gh(root: string, args: string[], inherit: boolean): GhResult {
  try {
    const proc = Bun.spawnSync({
      cmd: ['gh', ...args],
      cwd: root,
      stdout: inherit ? 'inherit' : 'pipe',
      stderr: inherit ? 'inherit' : 'pipe',
    });
    return {
      status: proc.exitCode ?? 1,
      stdout: proc.stdout === undefined ? '' : proc.stdout.toString(),
      stderr: proc.stderr === undefined ? '' : proc.stderr.toString(),
    };
  } catch (error) {
    return { status: 127, stdout: '', stderr: error instanceof Error ? error.message : String(error) };
  }
}

function checkGh(root: string): number {
  if (gh(root, ['--version'], false).status !== 0) {
    process.stderr.write(
      [
        'GitHub CLI (`gh`) nu este instalat sau nu poate fi rulat.',
        '  Windows: winget install GitHub.cli',
        '  macOS:   brew install gh',
        '  Linux:   https://github.com/cli/cli#installation',
        '',
      ].join('\n'),
    );
    return 1;
  }
  if (gh(root, ['auth', 'status'], false).status !== 0) {
    process.stderr.write('`gh` nu este autentificat. Rulează `gh auth login` și reîncearcă.\n');
    return 1;
  }
  return 0;
}

function artifacts(root: string, version: string, platform: Platform): string[] {
  const dir = join(root, BUNDLE_DIR);
  if (!existsSync(dir)) {
    return [];
  }
  const files: string[] = [];
  for (const pattern of PLATFORM_GLOBS[platform]) {
    const glob = new Bun.Glob(pattern);
    for (const rel of glob.scanSync({ cwd: dir, onlyFiles: true })) {
      const name = basename(rel);
      if (!EXCLUDED.test(name) && isCurrentArtifact(name, version)) {
        files.push(join(dir, rel));
      }
    }
  }
  return files.sort();
}

function signedArtifacts(files: string[]): Artifact[] {
  return files.map((file) => {
    const name = basename(file);
    return name.endsWith('.sig')
      ? { name: name.slice(0, -'.sig'.length), signature: readFileSync(file, 'utf8').trim() }
      : { name, signature: null };
  });
}

/** Generează latest.json din artefactele semnate, îmbinând manifestul existent al release-ului. */
function publishLatest(root: string, platform: Platform, tag: string, version: string, files: string[]): number {
  if (platform === 'linux') {
    return 0;
  }
  const repo = gh(root, ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], false);
  const nameWithOwner = repo.stdout.trim();
  if (repo.status !== 0 || nameWithOwner === '') {
    process.stderr.write('Nu pot determina repository-ul GitHub (gh repo view).\n');
    return 1;
  }
  const incoming = platformEntries(nameWithOwner, tag, version, signedArtifacts(files));
  if (Object.keys(incoming).length === 0) {
    process.stderr.write(
      `Nu am găsit semnături ${platform} pentru ${version}. Setează TAURI_SIGNING_PRIVATE_KEY la build.\n`,
    );
    return 1;
  }
  const notes = gh(root, ['release', 'view', tag, '--json', 'body', '--jq', '.body'], false).stdout.trim();
  const work = mkdtempSync(join(tmpdir(), 'wt-latest-'));
  const existingDir = join(work, 'existing');
  mkdirSync(existingDir, { recursive: true });
  gh(root, ['release', 'download', tag, '-p', 'latest.json', '-D', existingDir], false);
  const existingPath = join(existingDir, 'latest.json');
  const existing = existsSync(existingPath) ? readFileSync(existingPath, 'utf8') : null;
  const manifestPath = join(work, 'latest.json');
  writeFileSync(
    manifestPath,
    buildManifest({
      version,
      notes,
      pubDate: new Date().toISOString(),
      platforms: mergePlatforms(existing, incoming),
    }),
  );
  const args = ['release', 'upload', tag, manifestPath, '--clobber'];
  process.stdout.write(`${command(args)}\n`);
  return gh(root, args, true).status;
}

/** Rulează publicarea pentru argumentele date, în directorul root. */
export function run(args: string[], root: string): number {
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }

  const platform = parsePlatform(args);
  if (platform === null) {
    process.stderr.write(`${usage()}\n`);
    return 1;
  }

  let version: string;
  try {
    version = versionOf(root);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  const tag = `v${version}`;

  let tauriVersion: string;
  try {
    tauriVersion = tauriVersionOf(root);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  if (tauriVersion !== version) {
    process.stderr.write(
      `Versiunea din tauri.conf.json (${tauriVersion}) nu coincide cu package.json (${version}). Folosește "version": "../package.json" în tauri.conf.json.\n`,
    );
    return 1;
  }

  const ghStatus = checkGh(root);
  if (ghStatus !== 0) {
    return ghStatus;
  }

  const files = artifacts(root, version, platform);
  if (files.length === 0) {
    process.stderr.write(
      `Nu am găsit instalatoare ${platform} pentru versiunea ${version}. Rulează \`bun run installer\`.\n`,
    );
    return 1;
  }

  const exists = gh(root, ['release', 'view', tag], false).status === 0;
  if (!exists) {
    const createArgs = ['release', 'create', tag, '--title', tag, '--generate-notes', '--draft'];
    process.stdout.write(`${command(createArgs)}\n`);
    const created = gh(root, createArgs, true);
    if (created.status !== 0) {
      return created.status;
    }
  }

  const uploadArgs = ['release', 'upload', tag, ...files, '--clobber'];
  process.stdout.write(`${command(uploadArgs)}\n`);
  const uploaded = gh(root, uploadArgs, true);
  if (uploaded.status !== 0) {
    return uploaded.status;
  }

  const manifestStatus = publishLatest(root, platform, tag, version, files);
  if (manifestStatus !== 0) {
    return manifestStatus;
  }

  const publishArgs = ['release', 'edit', tag, '--draft=false'];
  process.stdout.write(`${command(publishArgs)}\n`);
  return gh(root, publishArgs, true).status;
}

const invokedDirectly = (() => {
  try {
    return (
      process.argv[1] !== undefined &&
      resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  process.exit(run(process.argv.slice(2), resolve(import.meta.dir, '..')));
}
