-- Synthetic local prototype only; do not deploy without policy review.
SELECT e.slug AS edition_slug, e.year AS edition_year, e.month AS edition_month,
       e.edition_number, s.name AS sponsor_name, s.logo_url AS sponsor_logo
FROM articles AS a
JOIN editions AS e ON e.sponsored_article_id = a.id
LEFT JOIN sponsors AS s ON s.id = e.sponsor_id AND s.is_active = 1
WHERE a.slug = ?1 AND a.status = 'published' AND e.is_published = 1
ORDER BY e.year DESC, e.month DESC
LIMIT 1;
