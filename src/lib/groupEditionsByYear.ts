/**
 * Agrupa ediciones por año, del más reciente al más antiguo.
 *
 * `latest` es el año más reciente con ediciones publicadas, no el año del
 * calendario: en enero todavía no hay ediciones del año nuevo y las del
 * anterior deben seguir a la vista.
 */
export function groupEditionsByYear<T extends { year: number; month: number }>(editions: T[]) {
  const byYear = new Map<number, T[]>();
  for (const edition of [...editions].sort((a, b) => b.year - a.year || b.month - a.month)) {
    byYear.set(edition.year, [...(byYear.get(edition.year) ?? []), edition]);
  }
  const [latest, ...archive] = Array.from(byYear, ([year, items]) => ({ year, editions: items }));
  return { latest, archive };
}
