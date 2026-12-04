/** Codul de rezervă când eticheta nu conține caractere utilizabile. */
const FALLBACK_CODE = 'valoare';

/** Transformă o etichetă într-un cod snake_case ASCII, fără diacritice. */
export function slugify(label: string): string {
  const folded: string = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return folded.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Codul liber din lista dată: adaugă sufixul `_2`, `_3`… la coliziune. */
export function uniqueCode(label: string, taken: readonly string[]): string {
  const base: string = slugify(label) || FALLBACK_CODE;
  const used = new Set<string>(
    taken.map((code: string) => code.trim().toLowerCase()),
  );
  if (!used.has(base)) {
    return base;
  }
  let suffix: number = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}
