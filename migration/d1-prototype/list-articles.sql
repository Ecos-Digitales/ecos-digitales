-- Prototype only; public list, no admin or private columns.
SELECT a.id, a.slug, a.title, a.excerpt, a.content,
       a.featured_image_url, a.featured_image_alt, a.published_at,
       a.reading_time_minutes, a.is_pinned, a.pinned_order,
       COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
ORDER BY (a.is_pinned IS NULL) DESC, a.is_pinned DESC, (a.pinned_order IS NULL), a.pinned_order ASC,
         a.published_at DESC;
