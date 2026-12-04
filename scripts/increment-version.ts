// Sincronizează versiunea în 4 fișiere din ambele sub-proiecte; `npm version` nu poate face asta.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Tip de incrementare semantică. */
export type BumpLevel = 'major' | 'minor' | 'patch';

/** Partea de proiect care se actualizează. */
export type Scope = 'frontend' | 'backend' | 'all';

/** Rezultatul calculului unei versiuni noi. */
export interface BumpResult {
  from: string;
  to: string;
}

/** Versiunile noi, câte una pentru fiecare parte. */
export interface VersionPair {
  frontend: string;
  backend: string;
}

/** Modificare planificată pentru un fișier. */
export interface Plan {
  path: string;
  before: string;
  after: string;
}

const BACKEND_FILES = [
  'src-tauri/Cargo.toml',
  'src-tauri/tauri.conf.json',
  'src-tauri/Cargo.lock',
] as const;

const NEWLINE = /\r\n|\n|\r/;

/** Calculează următoarea versiune semantică. */
export function bump(version: string, level: BumpLevel): BumpResult {
  const parts = version.split('.');
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) {
    throw new Error(`versiune invalidă: ${version}`);
  }
  const major = Number(parts[0]);
  const minor = Number(parts[1]);
  const patch = Number(parts[2]);
  let next: [number, number, number];
  if (level === 'major') {
    next = [major + 1, 0, 0];
  } else if (level === 'minor') {
    next = [major, minor + 1, 0];
  } else {
    next = [major, minor, patch + 1];
  }
  return { from: version, to: next.join('.') };
}

function linesOf(text: string): { eol: string; lines: string[] } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return { eol, lines: text.split(NEWLINE) };
}

function errorLine(text: string, message: string): number {
  const line = message.match(/line (\d+)/);
  if (line) {
    return Number(line[1]);
  }
  const position = message.match(/position (\d+)/);
  if (position) {
    return text.slice(0, Number(position[1])).split(NEWLINE).length;
  }
  return 1;
}

function parseJson(text: string, file: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${file}:${errorLine(text, message)} JSON invalid`);
  }
}

function asObject(value: unknown, file: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${file}:1 structură invalidă`);
  }
  return value as Record<string, unknown>;
}

function quoted(value: string): string {
  return JSON.stringify(value);
}

function semver(value: unknown, file: string): string {
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) {
    throw new Error(`${file} cheia "version" lipsă sau invalidă`);
  }
  return value;
}

function read(root: string, path: string): string {
  return readFileSync(resolve(root, path), 'utf8');
}

/** Citește versiunea frontend din package.json. */
export function frontendVersion(root: string): string {
  const path = 'package.json';
  const text = read(root, path);
  const pkg = asObject(parseJson(text, path), path);
  return semver(pkg.version, `${path}:${lineOfKey(text, /"version"\s*:/)}`);
}

/** Citește versiunea backend din secțiunea [package] din Cargo.toml. */
export function backendVersion(root: string): string {
  const path = 'src-tauri/Cargo.toml';
  const { lines } = linesOf(read(root, path));
  const pkgIdx = lines.findIndex((l) => /^\s*\[package\]\s*$/.test(l));
  if (pkgIdx < 0) {
    throw new Error(`${path}:1 secțiunea [package] lipsă`);
  }
  const verIdx = lines.findIndex((l, i) => i > pkgIdx && /^\s*version\s*=/.test(l));
  if (verIdx < 0) {
    throw new Error(`${path}:${pkgIdx + 1} cheia version lipsă în [package]`);
  }
  const match = lines[verIdx].match(/version\s*=\s*"((?:[^"\\]|\\.)*)"/);
  if (!match) {
    throw new Error(`${path}:${verIdx + 1} cheia version invalidă`);
  }
  return semver(match[1], `${path}:${verIdx + 1}`);
}

function lineOfKey(text: string, pattern: RegExp): number {
  const idx = linesOf(text).lines.findIndex((l) => pattern.test(l));
  return idx < 0 ? 1 : idx + 1;
}

function replaceLine(lines: string[], idx: number, pattern: RegExp, value: string): string[] {
  const next = lines.slice();
  next[idx] = next[idx].replace(pattern, value);
  return next;
}

function planPackage(root: string, version: string): Plan {
  const path = 'package.json';
  const text = read(root, path);
  const pkg = asObject(parseJson(text, path), path);
  semver(pkg.version, `${path}:${lineOfKey(text, /^\s*"version"\s*:/)}`);
  const { eol, lines } = linesOf(text);
  const idx = lines.findIndex((l) => /^\s*"version"\s*:/.test(l));
  if (idx < 0) {
    throw new Error(`${path}:1 cheia "version" lipsă`);
  }
  const next = replaceLine(
    lines,
    idx,
    /"version"\s*:\s*"(?:[^"\\]|\\.)*"/,
    `"version": ${quoted(version)}`,
  );
  return { path, before: text, after: next.join(eol) };
}

function planCargoToml(root: string, version: string): Plan {
  const path = 'src-tauri/Cargo.toml';
  const text = read(root, path);
  const { eol, lines } = linesOf(text);
  const pkgIdx = lines.findIndex((l) => /^\s*\[package\]\s*$/.test(l));
  if (pkgIdx < 0) {
    throw new Error(`${path}:1 secțiunea [package] lipsă`);
  }
  const verIdx = lines.findIndex((l, i) => i > pkgIdx && /^\s*version\s*=/.test(l));
  if (verIdx < 0) {
    throw new Error(`${path}:${pkgIdx + 1} cheia version lipsă în [package]`);
  }
  const next = replaceLine(
    lines,
    verIdx,
    /version\s*=\s*"(?:[^"\\]|\\.)*"/,
    `version = ${quoted(version)}`,
  );
  return { path, before: text, after: next.join(eol) };
}

function planTauriConf(root: string, version: string): Plan {
  const path = 'src-tauri/tauri.conf.json';
  const text = read(root, path);
  const conf = asObject(parseJson(text, path), path);
  semver(conf.version, `${path}:${lineOfKey(text, /^\s*"version"\s*:/)}`);
  const { eol, lines } = linesOf(text);
  const idx = lines.findIndex((l) => /^\s*"version"\s*:/.test(l));
  if (idx < 0) {
    throw new Error(`${path}:1 cheia "version" lipsă`);
  }
  const next = replaceLine(
    lines,
    idx,
    /"version"\s*:\s*"(?:[^"\\]|\\.)*"/,
    `"version": ${quoted(version)}`,
  );
  return { path, before: text, after: next.join(eol) };
}

function planCargoLock(root: string, version: string): Plan {
  const path = 'src-tauri/Cargo.lock';
  const text = read(root, path);
  const { eol, lines } = linesOf(text);
  const appIdx = lines.findIndex((l) => /^\s*name\s*=\s*"app"\s*$/.test(l));
  if (appIdx < 0) {
    throw new Error(`${path}:1 entry name = "app" lipsă`);
  }
  let verIdx = -1;
  for (let i = appIdx + 1; i < lines.length; i += 1) {
    if (/^\s*\[\[package\]\]\s*$/.test(lines[i])) {
      break;
    }
    if (/^\s*version\s*=/.test(lines[i])) {
      verIdx = i;
      break;
    }
  }
  if (verIdx < 0) {
    throw new Error(`${path}:${appIdx + 1} cheia version lipsă în entry app`);
  }
  const next = replaceLine(
    lines,
    verIdx,
    /version\s*=\s*"(?:[^"\\]|\\.)*"/,
    `version = ${quoted(version)}`,
  );
  return { path, before: text, after: next.join(eol) };
}

/** Construiește planul de scriere doar pentru scope-ul cerut, fără a atinge discul. */
export function applyVersion(root: string, scope: Scope, versions: VersionPair): Plan[] {
  const plans: Plan[] = [];
  if (scope === 'frontend' || scope === 'all') {
    plans.push(planPackage(root, versions.frontend));
  }
  if (scope === 'backend' || scope === 'all') {
    plans.push(planCargoToml(root, versions.backend));
    plans.push(planTauriConf(root, versions.backend));
    plans.push(planCargoLock(root, versions.backend));
  }
  for (const plan of plans) {
    if (plan.before === plan.after) {
      throw new Error(`${plan.path}:1 nicio modificare nu s-ar aplica`);
    }
  }
  return plans;
}

/** Scrie planul complet, după ce toate fișierele au fost validate. */
export function writePlan(root: string, plans: Plan[]): void {
  for (const plan of plans) {
    writeFileSync(resolve(root, plan.path), plan.after, 'utf8');
  }
}

function usage(): string {
  return 'usage: bun run increment-version <frontend|backend|all> [major|minor|patch]';
}

function isScope(value: string | undefined): value is Scope {
  return value === 'frontend' || value === 'backend' || value === 'all';
}

function isLevel(value: string | undefined): value is BumpLevel {
  return value === 'major' || value === 'minor' || value === 'patch';
}

/** Execută incrementarea pentru argumentele date, în directorul root. */
export function run(args: string[], root: string): number {
  const scope = args[0];
  if (!isScope(scope)) {
    process.stderr.write(`${usage()}\n`);
    return 1;
  }
  const level = args[1];
  if (level !== undefined && !isLevel(level)) {
    process.stderr.write(`${usage()}\n`);
    return 1;
  }
  const bumpLevel: BumpLevel = level ?? 'patch';

  let plans: Plan[];
  let from: string;
  let to: string;
  try {
    const frontend = scope === 'backend' ? '' : frontendVersion(root);
    const backend = scope === 'frontend' ? '' : backendVersion(root);
    const nextFrontend = frontend === '' ? '' : bump(frontend, bumpLevel).to;
    const nextBackend = backend === '' ? '' : bump(backend, bumpLevel).to;
    if (scope === 'frontend') {
      from = frontend;
      to = nextFrontend;
    } else if (scope === 'backend') {
      from = backend;
      to = nextBackend;
    } else {
      from = `${frontend}/${backend}`;
      to = `${nextFrontend}/${nextBackend}`;
    }
    plans = applyVersion(root, scope, { frontend: nextFrontend, backend: nextBackend });
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  writePlan(root, plans);
  process.stdout.write(`${from} -> ${to}\n`);
  return 0;
}

const invokedDirectly = (() => {
  try {
    return process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  process.exit(run(process.argv.slice(2), process.cwd()));
}
