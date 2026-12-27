-- Local prototype; bind validated cursor.
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
  a.featured_image_url, a.featured_image_alt, a.published_at,
  a.reading_time_minutes, a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name,
  CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END AS sort_pin,
  (a.pinned_order IS NULL) AS sort_null, COALESCE(a.pinned_order, 0) AS sort_order
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
 AND (CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END) = ?1 AND (a.pinned_order IS NULL) = ?2 AND COALESCE(a.pinned_order, 0) = ?3 AND a.published_at = ?4 AND a.id > ?5
UNION ALL
-- Local prototype; bind validated cursor.
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
  a.featured_image_url, a.featured_image_alt, a.published_at,
  a.reading_time_minutes, a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name,
  CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END AS sort_pin,
  (a.pinned_order IS NULL) AS sort_null, COALESCE(a.pinned_order, 0) AS sort_order
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
 AND (CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END) = ?1 AND (a.pinned_order IS NULL) = ?2 AND COALESCE(a.pinned_order, 0) = ?3 AND a.published_at < ?4
UNION ALL
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
  a.featured_image_url, a.featured_image_alt, a.published_at,
  a.reading_time_minutes, a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name,
  CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END AS sort_pin,
  (a.pinned_order IS NULL) AS sort_null, COALESCE(a.pinned_order, 0) AS sort_order
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
 AND (CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END) = ?1 AND (a.pinned_order IS NULL) = ?2 AND COALESCE(a.pinned_order, 0) > ?3
UNION ALL
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
  a.featured_image_url, a.featured_image_alt, a.published_at,
  a.reading_time_minutes, a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name,
  CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END AS sort_pin,
  (a.pinned_order IS NULL) AS sort_null, COALESCE(a.pinned_order, 0) AS sort_order
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
 AND (CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END) = ?1 AND (a.pinned_order IS NULL) > ?2
UNION ALL
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
  a.featured_image_url, a.featured_image_alt, a.published_at,
  a.reading_time_minutes, a.is_pinned, a.pinned_order,
  COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name,
  CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END AS sort_pin,
  (a.pinned_order IS NULL) AS sort_null, COALESCE(a.pinned_order, 0) AS sort_order
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
 AND (CASE WHEN a.is_pinned IS NULL THEN 0 WHEN a.is_pinned = 1 THEN 1 ELSE 2 END) > ?1
ORDER BY 14, 15, 16, 8 DESC, 1 LIMIT ?6;
