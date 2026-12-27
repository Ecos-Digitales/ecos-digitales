// Local prototype only; fixed SQL and a local D1 binding supplied by caller.
import { mapListing, mapArticle } from './public-mapping.mjs';
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8' },
});
function validCursor(c) {
  return Array.isArray(c) && c.length === 5 && [0,1,2].includes(c[0]) &&
    [0,1].includes(c[1]) && Number.isSafeInteger(c[2]) && (c[1] === 0 || c[2] === 0) &&
    typeof c[3] === 'string' && /^[0-9T:. +Z-]{1,80}$/.test(c[3]) &&
    typeof c[4] === 'string' && /^[A-Za-z0-9-]{1,128}$/.test(c[4]);
}
function decodeCursor(s, category) {
  if (!/^[A-Za-z0-9_-]{1,4096}$/.test(s)) throw new Error('cursor');
  const c = JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));
  if (!Array.isArray(c) || c.length !== 2 || c[1] !== (category === null ? null : encodeURIComponent(category)) || !validCursor(c[0])) throw new Error('cursor');
  return c[0];
}
function encodeCursor(r, category) {
  const c = [r.is_pinned == null ? 0 : r.is_pinned === 1 ? 1 : 2,
    r.pinned_order == null ? 1 : 0, r.pinned_order ?? 0, r.published_at, r.id];
  if (!validCursor(c)) throw new Error('invalid sort key');
  return btoa(JSON.stringify([c, category === null ? null : encodeURIComponent(category)])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function handlePublicRequest(request, db, sql) {
  const url = new URL(request.url), path = url.pathname;
  const isList = path === '/api/articles';
  const isDetail = path.startsWith('/api/articles/') && path.length > '/api/articles/'.length;
  const isCategories = path === '/api/categories';
  const isRelated = path === '/api/related';
  const isSponsorship = path.startsWith('/api/sponsorship/') && path.length > '/api/sponsorship/'.length;
  if (!isList && !isDetail && !isCategories && !isRelated && !isSponsorship) return json({ error: 'Not found' }, 404);
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (isSponsorship) {
    let slug;
    try {
      if ([...url.searchParams.keys()].length) throw new Error();
      slug = decodeURIComponent(path.slice('/api/sponsorship/'.length));
      if (!slug || slug.length > 256) throw new Error();
    } catch { return json({ error: 'Invalid query' }, 400); }
    try {
      const row = await db.prepare(sql.sponsorship).bind(slug).first();
      if (!row) return json({ sponsorship: null });
      const { edition_slug, edition_year, edition_month, edition_number, sponsor_name, sponsor_logo } = row;
      return json({ sponsorship: { edition_slug, edition_year, edition_month, edition_number, sponsor_name, sponsor_logo } });
    } catch { return json({ error: 'Internal error' }, 500); }
  }
  if (isCategories) {
    if ([...url.searchParams.keys()].length) return json({ error: 'Invalid query' }, 400);
    try {
      const rows = (await db.prepare(sql.categories).all()).results;
      return json({ items: rows.map(r => r.name).sort() });
    } catch { return json({ error: 'Internal error' }, 500); }
  }
  if (isRelated) {
    let category, exclude, limit;
    try {
      const params = url.searchParams;
      if ([...params.keys()].some(k => !['category','exclude','limit'].includes(k)) ||
          params.getAll('category').length !== 1 || params.getAll('exclude').length !== 1 ||
          params.getAll('limit').length > 1) throw new Error();
      category = params.get('category'); exclude = params.get('exclude');
      const raw = params.get('limit') ?? '11';
      if (!category || category.length > 200 || !exclude || exclude.length > 256 ||
          !/^[1-9][0-9]?$/.test(raw) || Number(raw) > 20) throw new Error();
      limit = Number(raw);
    } catch { return json({ error: 'Invalid query' }, 400); }
    try {
      const rows = (await db.prepare(sql.related).bind(category, exclude, limit).all()).results;
      return json({ items: rows.map(mapListing) });
    } catch { return json({ error: 'Internal error' }, 500); }
  }
  if (isList) {
    let limit, cursor, category;
    try {
      if ([...url.searchParams.keys()].some(k => k !== 'limit' && k !== 'cursor' && k !== 'category') ||
          url.searchParams.getAll('limit').length > 1 || url.searchParams.getAll('cursor').length > 1 || url.searchParams.getAll('category').length > 1) throw new Error();
      const raw = url.searchParams.get('limit') ?? '50';
      if (!/^[1-9][0-9]{0,2}$/.test(raw) || Number(raw) > 100) throw new Error();
      limit = Number(raw);
      category = url.searchParams.get('category');
      if (category !== null && (!category || category.length > 200)) throw new Error();
      cursor = url.searchParams.has('cursor') ? decodeCursor(url.searchParams.get('cursor'), category) : null;
    } catch { return json({ error: 'Invalid pagination' }, 400); }
    try {
      let rows;
      if (!cursor) {
        const params = [0, 0, 0, 0, '', '', limit + 1];
        if (category !== null) params.push(category);
        rows = (await db.prepare(category === null ? sql.page : category === 'General' ? sql.generalPage : sql.filteredPage).bind(...params).all()).results;
      } else {
        const params = [...cursor, limit + 1];
        if (category !== null) params.push(category);
        const statements = (category === null ? sql.next : category === 'General' ? sql.generalNext : sql.filteredNext).map(q => db.prepare(q).bind(...params));
        const results = await db.batch(statements);
        rows = results.flatMap(r => r.results).slice(0, limit + 1);
      }
      const page = rows.slice(0, limit);
      return json({ items: page.map(mapListing), nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1], category) : null });
    } catch { return json({ error: 'Internal error' }, 500); }
  }
  let slug;
  try { slug = decodeURIComponent(path.slice('/api/articles/'.length)); }
  catch { return json({ error: 'Invalid slug' }, 400); }
  if (slug.length > 256) return json({ error: 'Invalid slug' }, 400);
  try {
    const row = await db.prepare(sql.detail).bind(slug).first();
    return row ? json(mapArticle(row)) : json({ error: 'Not found' }, 404);
  } catch { return json({ error: 'Internal error' }, 500); }
}
