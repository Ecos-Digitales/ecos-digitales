import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleMeta } from "./ArticleMeta";
describe("ArticleMeta missing date", () => {
  it("shows no invented date in either layout", () => {
    for (const variant of ["large", "default"] as const) {
      const html = renderToStaticMarkup(<ArticleMeta author="Redacción" publishedDate={null} readingTime={3} variant={variant} />);
      expect(html).toContain("Sin fecha");
      expect(html).not.toContain("1970");
    }
  });
  it("still formats a civil timestamp for both layouts", () => {
    for (const variant of ["large", "default"] as const) {
      const html = renderToStaticMarkup(<ArticleMeta author="Redacción" publishedDate="2026-01-01T12:00:00.000000" readingTime={3} variant={variant} />);
      expect(html).toContain("1 ene");
    }
  });
});
