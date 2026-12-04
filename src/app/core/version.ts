function parse(value: string): number[] | null {
  const trimmed: string = value.trim().replace(/^v/i, '');
  const core: string = trimmed.split('-')[0];
  if (core === '') return null;
  const parts: string[] = core.split('.');
  const numbers: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    numbers.push(Number(part));
  }
  while (numbers.length < 3) numbers.push(0);
  return numbers;
}

/** Returnează `true` dacă `candidate` este strict mai nouă decât `current` (`x.y.z`). */
export function isNewerVersion(candidate: string, current: string): boolean {
  const next: number[] | null = parse(candidate);
  const base: number[] | null = parse(current);
  if (!next || !base) return false;
  const length: number = Math.max(next.length, base.length);
  for (let i: number = 0; i < length; i++) {
    const a: number = next[i] ?? 0;
    const b: number = base[i] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}
