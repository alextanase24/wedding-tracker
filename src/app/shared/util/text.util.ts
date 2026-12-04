/** Întoarce textul fără spații sau `null` dacă este gol. */
export function trimOrNull(value: string): string | null {
  const trimmed: string = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
