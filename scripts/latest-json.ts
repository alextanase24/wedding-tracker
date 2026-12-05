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

/** Alege un singur artefact semnat pentru sufixul dat, preferând versiunea curentă. */
function selectArtifact(
  key: string,
  artifacts: Artifact[],
  suffix: string,
  version: string,
): { artifact: Artifact; signature: string; exact: boolean } | null {
  const candidates = artifacts.filter(
    (item) => item.name.endsWith(suffix) && item.signature !== null,
  );
  if (candidates.length === 0) {
    return null;
  }
  const versioned = candidates.filter((item) => item.name.includes(`_${version}_`));
  const pool = versioned.length > 0 ? versioned : candidates;
  if (pool.length > 1) {
    throw new Error(
      `Artefacte ambigue pentru ${key}: ${pool.map((item) => item.name).join(', ')}. Păstrează un singur build al versiunii ${version}.`,
    );
  }
  const [artifact] = pool;
  return artifact === undefined || artifact.signature === null
    ? null
    : { artifact, signature: artifact.signature, exact: versioned.length > 0 };
}

/** Windows: updaterul instalează NSIS (.exe), nu MSI; .nsis.zip rămâne fallback legacy. */
const WINDOWS_ARTIFACT = /(-setup\.exe|-setup\.nsis\.zip|\.msi)$/;

/** Extrage intrările de updater din artefactele semnate ale versiunii. */
export function platformEntries(
  repo: string,
  tag: string,
  version: string,
  artifacts: Artifact[],
): Record<string, PlatformEntry> {
  const url = (name: string): string =>
    `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(name)}`;
  const result: Record<string, PlatformEntry> = {};

  const exe = selectArtifact(PLATFORM_KEYS.windows, artifacts, '-setup.exe', version);
  const legacy = selectArtifact(PLATFORM_KEYS.windows, artifacts, '-setup.nsis.zip', version);
  const windows = exe?.exact === true ? exe : legacy?.exact === true ? legacy : (exe ?? legacy);
  if (windows !== null) {
    result[PLATFORM_KEYS.windows] = {
      signature: windows.signature,
      url: url(windows.artifact.name),
    };
  } else if (artifacts.some((item) => WINDOWS_ARTIFACT.test(item.name))) {
    throw new Error(
      `Nu am găsit installer .exe semnat pentru ${PLATFORM_KEYS.windows}; .msi nu poate fi instalat de updater. Setează TAURI_SIGNING_PRIVATE_KEY la build.`,
    );
  }

  const macos = selectArtifact(PLATFORM_KEYS.macos, artifacts, '.app.tar.gz', version);
  if (macos !== null) {
    result[PLATFORM_KEYS.macos] = {
      signature: macos.signature,
      url: url(macos.artifact.name),
    };
  }

  return result;
}
