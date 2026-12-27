-- Local prototype only. Cursor values and limit are bound after validation.
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
  a.featured_image_url, a.featured_image_alt, a.published_at,
  a.reading_time_minutes, a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
  AND (?1 = 0 OR
    CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END > ?2 OR
    (CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END = ?2 AND (
      (a.pinned_order IS NULL) > ?3 OR
      ((a.pinned_order IS NULL) = ?3 AND (
        COALESCE(a.pinned_order, 0) > ?4 OR
        (COALESCE(a.pinned_order, 0) = ?4 AND (
          a.published_at < ?5 OR (a.published_at = ?5 AND a.id > ?6)
        ))
      ))
    )))
ORDER BY CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END,
  (a.pinned_order IS NULL), COALESCE(a.pinned_order, 0), a.published_at DESC, a.id
LIMIT ?7;
