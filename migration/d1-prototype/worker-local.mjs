// For synthetic local testing only; never deploy this prototype.
import page from './list-articles-page.sql';
import same from './list-next-same.sql';
import older from './list-next-older.sql';
import order from './list-next-order.sql';
import nul from './list-next-null.sql';
import pin from './list-next-pin.sql';
import detail from './article-by-slug.sql';
import categories from './list-categories.sql';
import related from './related-by-category.sql';
import sponsorship from './sponsorship-by-slug.sql';
import { handlePublicRequest } from './public-api.mjs';
// Fixed SQL variants; names are bound, never interpolated.
// Non-General uses category IDs and requires validated foreign keys.
const withCategory = (statement, parameter, general) => {
  if ((statement.match(/ORDER BY/g) || []).length !== 1 || (statement.match(/FROM articles AS a/g) || []).length !== 1) throw new Error("SQL shape");
  const predicate = general ? "COALESCE(c.name, 'General') = ?" + parameter : "a.category_id IN (SELECT id FROM categories WHERE name = ?" + parameter + ")";
  if (!general) statement = statement.replace("FROM articles AS a", "FROM articles AS a INDEXED BY articles_category_order");
  return statement.replace("ORDER BY", "AND " + predicate + "\nORDER BY");
};
const filteredPage = withCategory(page, 8, false);
const filteredNext = [same, older, order, nul, pin].map(q => withCategory(q, 7, false));
const generalPage = withCategory(page, 8, true);
const generalNext = [same, older, order, nul, pin].map(q => withCategory(q, 7, true));
export default {
  fetch(request, env) {
    return handlePublicRequest(request, env.DB, { page, next: [same, older, order, nul, pin], filteredPage, filteredNext, generalPage, generalNext, detail, categories, related, sponsorship });
  },
};
