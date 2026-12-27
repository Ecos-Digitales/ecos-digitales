-- Prototype only. Bind slug as ?1; do not interpolate it.
SELECT a.id, a.slug, a.title, a.subtitle, a.content, a.excerpt,
       a.featured_image_url, a.featured_image_alt, a.published_at,
       a.updated_at, a.created_at, a.status, a.views, a.likes, a.clicks,
       a.reading_time_minutes, a.is_featured, a.is_trending, a.is_pinned,
       a.pinned_order, a.article_tags, a.meta_title, a.meta_description,
       a.og_image_url, a.video_platform, a.video_code, a.video_embed_url,
       COALESCE(au.name, 'Redacción') AS author_name, COALESCE(c.name, 'General') AS category_name
FROM articles AS a
LEFT JOIN authors AS au ON au.id = a.author_id
LEFT JOIN categories AS c ON c.id = a.category_id
WHERE a.slug = ?1 AND a.status = 'published'
LIMIT 1;
