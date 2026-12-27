// Prototype only. Whitelist fields selected by the public queries.
function booleanOrNull(value) {
  if (value === null) return null;
  if (value === 0 || value === 1) return value === 1;
  throw new Error('Invalid D1 boolean');
}
export function mapListing(r) {
  return {
    id: r.id, slug: r.slug, title: r.title, excerpt: r.excerpt,
    content: r.content, featured_image_url: r.featured_image_url,
    featured_image_alt: r.featured_image_alt, published_at: r.published_at,
    reading_time_minutes: r.reading_time_minutes,
    is_pinned: booleanOrNull(r.is_pinned), pinned_order: r.pinned_order,
    author_name: r.author_name, category_name: r.category_name,
  };
}
export function mapArticle(r) {
  return {
    ...mapListing(r), subtitle: r.subtitle, updated_at: r.updated_at,
    created_at: r.created_at, status: r.status, views: r.views,
    likes: r.likes, clicks: r.clicks,
    is_featured: booleanOrNull(r.is_featured),
    is_trending: booleanOrNull(r.is_trending),
    article_tags: r.article_tags, meta_title: r.meta_title,
    meta_description: r.meta_description, og_image_url: r.og_image_url,
    video_platform: r.video_platform, video_code: r.video_code,
    video_embed_url: r.video_embed_url,
  };
}
