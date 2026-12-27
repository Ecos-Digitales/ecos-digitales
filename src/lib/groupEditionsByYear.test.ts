import { describe, expect, it } from "vitest";
import { groupEditionsByYear } from "./groupEditionsByYear";

const ed = (year: number, month: number) => ({ year, month });

describe("groupEditionsByYear", () => {
  it("mantiene 2026 como año principal en enero, cuando aún no hay ediciones de 2027", () => {
    const { latest, archive } = groupEditionsByYear([ed(2024, 12), ed(2026, 11), ed(2026, 12)]);
    expect(latest).toEqual({ year: 2026, editions: [ed(2026, 12), ed(2026, 11)] });
    expect(archive.map((g) => g.year)).toEqual([2024]);
  });

  it("pasa 2026 al archivo cuando sale la primera edición de 2027", () => {
    const { latest, archive } = groupEditionsByYear([ed(2027, 1), ed(2026, 12), ed(2024, 12)]);
    expect(latest?.year).toBe(2027);
    expect(archive.map((g) => g.year)).toEqual([2026, 2024]);
  });

  it("no falla sin ediciones", () => {
    expect(groupEditionsByYear([])).toEqual({ latest: undefined, archive: [] });
  });
});
