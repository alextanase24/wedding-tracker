// Publică pe GitHub release-ul versiunii din package.json, cu instalerele deja construite.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Rezultatul unei comenzi gh. */
interface GhResult {
  status: number;
  stdout: string;
  stderr: string;
}

const BUNDLE_DIR = 'src-tauri/target/release/bundle';
const EXCLUDED = /\.(blockmap|sig)$/i;

type Platform = 'windows' | 'macos' | 'linux';

const PLATFORMS: Platform[] = ['windows', 'macos', 'linux'];

const PLATFORM_GLOBS: Record<Platform, string[]> = {
  windows: ['**/*.{msi,exe}'],
  macos: ['**/*.dmg', '**/*.app.tar.gz'],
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

function versionOf(root: string): string {
  const text = readFileSync(join(root, 'package.json'), 'utf8');
  const pkg: unknown = JSON.parse(text);
  if (typeof pkg !== 'object' || pkg === null || Array.isArray(pkg)) {
    throw new Error('package.json:1 structură invalidă');
  }
  const version = (pkg as Record<string, unknown>)['version'];
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error('package.json cheia "version" lipsă sau invalidă');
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
      if (!EXCLUDED.test(name) && name.includes(`_${version}_`)) {
        files.push(join(dir, rel));
      }
    }
  }
  return files.sort();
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
  const ghArgs = exists
    ? ['release', 'upload', tag, ...files, '--clobber']
    : ['release', 'create', tag, '--title', tag, '--generate-notes', ...files];

  process.stdout.write(`${command(ghArgs)}\n`);
  const result = gh(root, ghArgs, true);
  return result.status;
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
