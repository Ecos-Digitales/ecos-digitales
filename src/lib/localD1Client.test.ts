import { describe, expect, it, vi } from "vitest";
import { fetchLocalArticle, fetchLocalRelated, fetchLocalPage } from "./localD1Client";
const row = {
  id: "1", slug: "a", title: "A", author_name: "Redacción", category_name: "General",
  published_at: "2026-01-01T00:00:00.000000", status: "published", content: "Texto", article_tags: null,
};
function response(body: unknown, status = 200) {
  const mock = vi.fn(async () => ({ status, ok: status >= 200 && status < 300, json: async () => body }));
  return { mock, fetcher: mock as unknown as typeof fetch };
}
describe("local D1 synthetic client", () => {
  it("encodes a slug and omits credentials", async () => {
    const { mock, fetcher } = response(row);
    expect(await fetchLocalArticle("a/b ?#", fetcher)).toEqual(row);
    expect(mock).toHaveBeenCalledWith("/_d1/api/articles/a%2Fb%20%3F%23", { credentials: "omit", headers: { Accept: "application/json" } });
  });
  it("distinguishes 404 from server failure", async () => {
    expect(await fetchLocalArticle("x", response({}, 404).fetcher)).toBeNull();
    await expect(fetchLocalArticle("x", response({}, 500).fetcher)).rejects.toThrow("request failed");
  });
  it("rejects uncertain timestamp, tags, and unpublished content", async () => {
    for (const published_at of ["2026-01-01", "2026-01-01T00:00:00Z"]) {
      await expect(fetchLocalArticle("a", response({ ...row, published_at }).fetcher)).rejects.toThrow("timestamp");
    }
    await expect(fetchLocalArticle("a", response({ ...row, published_at: null }).fetcher)).resolves.toMatchObject({ published_at: null });
    await expect(fetchLocalPage(null, null, 19, response({ items: [{ ...row, published_at: null }], nextCursor: null }).fetcher)).rejects.toThrow("timestamp");
    await expect(fetchLocalArticle("a", response({ ...row, article_tags: "uno,dos" }).fetcher)).resolves.toMatchObject({ article_tags: "uno,dos" });
    await expect(fetchLocalArticle("a", response({ ...row, article_tags: ["uno", "dos"] }).fetcher)).rejects.toThrow("article_tags");
    await expect(fetchLocalArticle("a", response({ ...row, status: "draft" }).fetcher)).rejects.toThrow("Invalid local article");
  });
  it('encodes filtered pages and validates the envelope', async () => {
    const { mock, fetcher } = response({ items: [row], nextCursor: 'abc_123' });
    expect(await fetchLocalPage('IA & ciencia', 'abc_123', 9, fetcher)).toEqual({ items: [row], nextCursor: 'abc_123' });
    const [path, options] = mock.mock.calls[0] as unknown as [string, RequestInit];
    const url = new URL(path, 'http://local');
    expect(url.searchParams.get('category')).toBe('IA & ciencia');
    expect(url.searchParams.get('cursor')).toBe('abc_123');
    expect(url.searchParams.get('limit')).toBe('9');
    expect(options.credentials).toBe('omit');
    await expect(fetchLocalPage(null, null, 19, response({ items: [], nextCursor: 'bad!' }).fetcher)).rejects.toThrow('Invalid local D1 page');
    await expect(fetchLocalPage(null, null, 19, response({ items: 'bad', nextCursor: null }).fetcher)).rejects.toThrow('Invalid local D1 page');
    await expect(fetchLocalPage(null, null, 19, response({}, 500).fetcher)).rejects.toThrow('request failed');
  });
  it("encodes related criteria and validates the envelope", async () => {
    const { mock, fetcher } = response({ items: [row] });
    expect(await fetchLocalRelated("IA & ciencia", "a/b", fetcher)).toEqual([row]);
    const [path, options] = mock.mock.calls[0] as unknown as [string, RequestInit];
    const url = new URL(path, "http://local");
    expect(url.pathname).toBe("/_d1/api/related");
    expect(url.searchParams.get("category")).toBe("IA & ciencia");
    expect(url.searchParams.get("exclude")).toBe("a/b");
    expect(url.searchParams.get("limit")).toBe("11");
    expect(options.credentials).toBe("omit");
    await expect(fetchLocalRelated("x", "a", response({ items: "bad" }).fetcher)).rejects.toThrow("Invalid local D1 response");
  });
});
