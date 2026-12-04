/** Identificatorul GitHub al depozitului public. */
export const REPO_SLUG: string = 'alextanase24/wedding-tracker';

/** Endpoint-ul GitHub Releases pentru ultimul release. */
export const LATEST_RELEASE_URL: string = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;

/** O versiune nouă publicată, cu link către pagina release-ului. */
export interface UpdateInfo {
  version: string;
  url: string;
}
