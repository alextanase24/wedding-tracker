/**
 * Utilitare de paginare reutilizate de tabelele cu `p-paginator`.
 * Sursa de adevăr rămâne lista completă; pagina e doar o fereastră peste ea.
 */

/** O opțiune de mărime a paginii: număr de rânduri sau „toate”. */
export type PageSizeOption = number | { showAll: string };

/** O opțiune gata de afișat într-un `p-select` de mărime a paginii. */
export interface PageSizeSelectOption {
  label: string;
  value: number;
}

/** Opțiunile comune de paginare, cu eticheta „toate” tradusă. */
export function pageSizeOptions(allLabel: string): PageSizeOption[] {
  return [10, 25, 50, 100, { showAll: allLabel }];
}

/** Mapează opțiunile paginatorului la perechi `label`/`value` pentru `p-select`. */
export function pageSizeSelectOptions(
  options: readonly PageSizeOption[],
  totalRows: number,
): PageSizeSelectOption[] {
  return options.map((option) =>
    typeof option === 'number'
      ? { label: String(option), value: option }
      : { label: option.showAll, value: Math.max(1, totalRows) },
  );
}

/** Textul „afișate X–Y din TOTAL”, cu X/Y calculate din pagina curentă. */
export function rangeText(
  template: string,
  first: number,
  pageSize: number,
  totalRows: number,
): string {
  const from: number = totalRows === 0 ? 0 : first + 1;
  const to: number = Math.min(first + pageSize, totalRows);
  return template
    .replace('{from}', String(from))
    .replace('{to}', String(to))
    .replace('{total}', String(totalRows));
}

/** Frânează indicele primei înregistrări la ultima pagină validă, după ștergeri. */
export function clampPageFirst(first: number, totalRows: number, pageSize: number): number {
  const lastPageFirst: number =
    Math.max(0, Math.ceil(totalRows / Math.max(1, pageSize)) - 1) * pageSize;
  return Math.min(Math.max(0, first), lastPageFirst);
}

/** Extrage pagina curentă din lista completă de rânduri. */
export function slicePage<T>(
  rows: readonly T[],
  first: number,
  pageSize: number,
): readonly T[] {
  return rows.slice(first, first + pageSize);
}

/**
 * Regrupare consecutivă: rândurile cu aceeași cheie de grup, alături în pagină,
 * intră în același grup; ordinea grupurilor rămâne cea a paginii.
 */
export function regroupPage<T, K extends string | number | null>(
  page: readonly { row: T; group: K }[],
): { key: K; rows: T[] }[] {
  const buckets: { key: K; rows: T[] }[] = [];
  for (const entry of page) {
    const last = buckets[buckets.length - 1];
    if (last && last.key === entry.group) {
      last.rows.push(entry.row);
      continue;
    }
    buckets.push({ key: entry.group, rows: [entry.row] });
  }
  return buckets;
}
