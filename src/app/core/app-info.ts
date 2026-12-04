/** Identificatorul GitHub al depozitului public. */
export const REPO_SLUG: string = 'alextanase24/wedding-tracker';

/** Endpoint-ul GitHub Releases pentru ultimul release. */
export const LATEST_RELEASE_URL: string = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;

/** Cheia de cache pentru ultima verificare a versiunii. */
export const UPDATE_CACHE_KEY: string = 'wt:update-check';

/** Intervalul minim între verificări (24h). */
export const UPDATE_CHECK_INTERVAL_MS: number = 86_400_000;

/** O versiune nouă publicată, cu link către pagina release-ului. */
export interface UpdateInfo {
  version: string;
  url: string;
}
