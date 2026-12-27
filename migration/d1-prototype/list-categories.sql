-- Synthetic prototype only; mirrors categories from public dated articles.
SELECT DISTINCT COALESCE(c.name, 'General') AS name
FROM articles AS a
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.status = 'published' AND a.published_at IS NOT NULL
ORDER BY name;
