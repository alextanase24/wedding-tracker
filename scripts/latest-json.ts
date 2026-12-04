// Construiește și îmbină manifestul latest.json pentru tauri-plugin-updater v2.
export interface PlatformEntry {
  signature: string;
  url: string;
}

export interface Artifact {
  name: string;
  signature: string | null;
}

const PLATFORM_KEYS = {
  windows: 'windows-x86_64',
  macos: 'darwin-aarch64',
} as const;

function isPlatformEntry(value: unknown): value is PlatformEntry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return typeof entry['signature'] === 'string' && typeof entry['url'] === 'string';
}

function parsePlatforms(json: string | null): Record<string, PlatformEntry> {
  if (json === null) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  const platforms = (parsed as Record<string, unknown>)['platforms'];
  if (typeof platforms !== 'object' || platforms === null || Array.isArray(platforms)) {
    return {};
  }
  const result: Record<string, PlatformEntry> = {};
  for (const [key, value] of Object.entries(platforms as Record<string, unknown>)) {
    if (isPlatformEntry(value)) {
      result[key] = { signature: value.signature, url: value.url };
    }
  }
  return result;
}

/** Serializează manifestul; versiunea trebuie fără prefixul v. */
export function buildManifest(input: {
  version: string;
  notes: string;
  pubDate: string;
  platforms: Record<string, PlatformEntry>;
}): string {
  if (!/^\d+\.\d+\.\d+$/.test(input.version)) {
    throw new Error(`versiune invalidă pentru latest.json: ${input.version} (fără prefix v)`);
  }
  return `${JSON.stringify(
    {
      version: input.version,
      notes: input.notes,
      pub_date: input.pubDate,
      platforms: input.platforms,
    },
    null,
    2,
  )}\n`;
}

/** Păstrează platformele existente și le suprascrie pe cele primite. */
export function mergePlatforms(
  existing: string | null,
  incoming: Record<string, PlatformEntry>,
): Record<string, PlatformEntry> {
  return { ...parsePlatforms(existing), ...incoming };
}

/** Numele fără versiune (ex. app.tar.gz) trece; un nume versionat trebuie să aibă versiunea curentă. */
export function isCurrentArtifact(name: string, version: string): boolean {
  return !/_\d+\.\d+\.\d+_/.test(name) || name.includes(`_${version}_`);
}

/** Extrage intrările de updater din artefactele semnate ale versiunii. */
export function platformEntries(
  repo: string,
  tag: string,
  version: string,
  artifacts: Artifact[],
): Record<string, PlatformEntry> {
  const rules: Array<{ key: string; suffix: string }> = [
    { key: PLATFORM_KEYS.windows, suffix: '-setup.nsis.zip' },
    { key: PLATFORM_KEYS.macos, suffix: '.app.tar.gz' },
  ];
  const result: Record<string, PlatformEntry> = {};
  for (const rule of rules) {
    const candidates = artifacts.filter(
      (item) => item.name.endsWith(rule.suffix) && item.signature !== null,
    );
    const versioned = candidates.filter((item) => item.name.includes(`_${version}_`));
    const pool = versioned.length > 0 ? versioned : candidates;
    if (pool.length > 1) {
      throw new Error(
        `Artefacte ambigue pentru ${rule.key}: ${pool.map((item) => item.name).join(', ')}. Păstrează un singur build al versiunii ${version}.`,
      );
    }
    const artifact = pool[0];
    if (artifact === undefined || artifact.signature === null) {
      continue;
    }
    result[rule.key] = {
      signature: artifact.signature,
      url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(artifact.name)}`,
    };
  }
  return result;
}
