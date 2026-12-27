import { useParams, Navigate } from "react-router-dom";
import { useEffect, useRef } from "react";
import DOMPurify from "dompurify";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { TagPill } from "@/components/TagPill";
import { ArticleMeta } from "@/components/ArticleMeta";
import { RelatedArticles } from "@/components/RelatedArticles";
import { InlineRelatedArticles } from "@/components/InlineRelatedArticles";
import { OptimizedImage } from "@/components/OptimizedImage";
import { VideoEmbed } from "@/components/VideoEmbed";
import { ArticleDetailSkeleton } from "@/components/ArticleDetailSkeleton";
import { SEO } from "@/components/SEO";
import { useArticleBySlug, useArticles } from "@/hooks/useArticles";
import { localD1Enabled, useLocalD1Article, useLocalD1Related, useLocalD1Sponsorship } from "@/hooks/useLocalD1Article";
import { useArticleSponsorship } from "@/hooks/useEditions";
import { splitContentBlocks } from "@/lib/splitContentBlocks";
import { Link } from "react-router-dom";
import { Megaphone } from "lucide-react";

const Article = () => {
  const { slug } = useParams<{ slug: string }>();

  const legacyArticle = useArticleBySlug(slug || "", !localD1Enabled);
  const localArticle = useLocalD1Article(slug || "");
  const { data: article, isLoading: isArticleLoading } = localD1Enabled ? localArticle : legacyArticle;
  const { data: allArticles } = useArticles(!localD1Enabled);
  const localRelated = useLocalD1Related(article?.category_name, article?.slug);
  const relatedPool = localD1Enabled ? localRelated.data : allArticles;
  const { data: legacySponsorship } = useArticleSponsorship(localD1Enabled ? undefined : article?.slug);
  const localSponsorship = useLocalD1Sponsorship(slug || "");
  const sponsorship = localD1Enabled ? localSponsorship.data : legacySponsorship;

  // Inline related: 2 articles from same category
  const inlineRelatedArticles = article && relatedPool
    ? relatedPool
        .filter(a => a.category_name === article.category_name && a.slug !== article.slug)
        .slice(0, 2)
    : [];

  const inlineSlugs = new Set(inlineRelatedArticles.map(a => a.slug));

  // Related articles: same category, excluding inline ones
  const relatedArticles = article && relatedPool
    ? relatedPool
        .filter(a => a.category_name === article.category_name && a.slug !== article.slug && !inlineSlugs.has(a.slug))
        .slice(0, 9)
    : [];

  const contentRef = useRef<HTMLDivElement>(null);

  // Load Twitter widgets.js and render tweet embeds after DOM paint
  useEffect(() => {
    if (!contentRef.current) return;
    const tweetBlocks = contentRef.current.querySelectorAll("blockquote.twitter-tweet");
    if (tweetBlocks.length === 0) return;

    const container = contentRef.current;

    // Script already loaded and ready — just re-render embeds (SPA navigation)
    const twttr = (window as any).twttr;
    if (twttr?.widgets) {
      twttr.widgets.load(container);
      return;
    }

    // Script tag exists but hasn't finished loading yet — wait for it
    const existingScript = document.querySelector(
      'script[src="https://platform.twitter.com/widgets.js"]'
    ) as HTMLScriptElement | null;
    if (existingScript) {
      const onLoad = () => (window as any).twttr?.widgets?.load(container);
      existingScript.addEventListener("load", onLoad);
      return () => existingScript.removeEventListener("load", onLoad);
    }

    // First time — inject the script
    const script = document.createElement("script");
    script.src = "https://platform.twitter.com/widgets.js";
    script.async = true;
    script.charset = "utf-8";
    document.body.appendChild(script);
  }, [article?.content]);

  if (isArticleLoading || (localD1Enabled && !!slug && localSponsorship.isLoading)) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container py-8">
          <ArticleDetailSkeleton />
        </main>
        <Footer />
      </div>
    );
  }

  if (localD1Enabled && localArticle.isError) {
    return <div className="min-h-screen bg-background"><Header /><main className="container py-8">No se pudo cargar el artículo en la prueba local.</main><Footer /></div>;
  }

  if (localD1Enabled && localSponsorship.isError) {
    return <div className="min-h-screen bg-background"><Header /><main className="container py-8">No se pudo verificar el patrocinio en la prueba local.</main><Footer /></div>;
  }

  if (!article) {
    return <Navigate to="/" replace />;
  }

  // Split HTML content into top-level blocks and inject inline related at ~50%
  const renderContent = (htmlContent: string) => {
    const sanitized = DOMPurify.sanitize(htmlContent, {
      ADD_TAGS: ["iframe"],
      ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "src", "width", "height", "class", "data-lang", "data-theme", "data-dnt", "data-variant"],
      ALLOW_DATA_ATTR: true,
    });

    const blocks = splitContentBlocks(sanitized);
    if (blocks.length === 0) return null;

    const showInline = blocks.length >= 4 && inlineRelatedArticles.length > 0;
    const midpoint = Math.floor(blocks.length / 2);

    const firstHalf = blocks.slice(0, showInline ? midpoint : blocks.length).join("");
    const secondHalf = showInline ? blocks.slice(midpoint).join("") : "";

    return (
      <>
        <div dangerouslySetInnerHTML={{ __html: firstHalf }} />
        {showInline && (
          <InlineRelatedArticles articles={inlineRelatedArticles} currentSlug={article.slug} />
        )}
        {secondHalf && (
          <div dangerouslySetInnerHTML={{ __html: secondHalf }} />
        )}
        {!showInline && inlineRelatedArticles.length > 0 && (
          <InlineRelatedArticles articles={inlineRelatedArticles} currentSlug={article.slug} />
        )}
      </>
    );
  };

  const seoDescription = article.excerpt
    || article.content
      ?.replace(/[#*`>\[\]()|\-]/g, '')
      ?.replace(/<[^>]*>/g, '')
      ?.replace(/\n+/g, ' ')
      ?.replace(/\s+/g, ' ')
      ?.trim()
      ?.substring(0, 155)
      ?.trim() + '...'
    || `Lee ${article.title} en Ecos Digitales`;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "headline": article.title,
    "image": article.featured_image_url || undefined,
    "datePublished": article.published_at ?? undefined,
    "dateModified": article.updated_at || article.published_at || undefined,
    "author": {
      "@type": "Person",
      "name": article.author_name,
    },
    "publisher": {
      "@type": "Organization",
      "name": "Ecos Digitales",
      "url": "https://ecosdigitales.com",
    },
    "description": seoDescription,
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": `https://ecosdigitales.com/noticias/${article.slug}`,
    },
  };

  return (
    <>
      <SEO
        title={article.title}
        description={seoDescription}
        image={article.featured_image_url || undefined}
        url={`https://ecosdigitales.com/noticias/${article.slug}`}
        type="article"
        publishedTime={article.published_at ?? undefined}
        author={article.author_name}
        category={article.category_name}
        jsonLd={articleJsonLd}
      />
      <div className="min-h-screen bg-background">
        <Header showShare shareTitle={article.title} />

        <main className="container py-8">
          <article className="mx-auto max-w-3xl">
            {/* Sponsored content notice — appears when this article is the
                sponsored slot of any published edition. */}
            {sponsorship && (
              <Link
                to={`/ediciones/${sponsorship.edition_slug}`}
                className="mb-4 flex items-center gap-2.5 rounded-lg border border-border bg-secondary/40 px-4 py-2.5 text-xs hover:border-primary/30 transition-colors group"
              >
                <Megaphone className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="font-semibold uppercase tracking-wider text-foreground">
                  Contenido patrocinado
                </span>
                {sponsorship.sponsor_name && (
                  <>
                    <span className="text-muted-foreground">·</span>
                    <span className="text-muted-foreground">
                      Presentado por{" "}
                      <strong className="text-foreground">
                        {sponsorship.sponsor_name}
                      </strong>
                    </span>
                  </>
                )}
                <span className="ml-auto text-muted-foreground group-hover:text-primary transition-colors hidden sm:inline">
                  Ver edición →
                </span>
              </Link>
            )}

            <div className="mb-4">
              <TagPill category={article.category_name} />
            </div>

            <h1 className="mb-6 text-[28px] font-bold leading-tight text-foreground sm:text-[34px] lg:text-[46px]">
              {article.title}
            </h1>

            <div className="mb-8">
              <ArticleMeta
                author={article.author_name}
                publishedDate={article.published_at}
                readingTime={article.reading_time_minutes}
                variant="large"
                showShare
              />
            </div>

            {/* Si la nota tiene video embebido, lo mostramos en vez de la imagen
                destacada. La imagen destacada se sigue usando para SEO/OG. */}
            {(article.video_embed_url || (article.video_platform && article.video_code)) ? (
              <div className="mb-10">
                <VideoEmbed
                  url={article.video_embed_url}
                  platform={article.video_platform}
                  code={article.video_code}
                  title={article.title}
                />
              </div>
            ) : (
              article.featured_image_url && (
                <div className="mb-10">
                  <div className="overflow-hidden rounded-2xl">
                    <OptimizedImage
                      src={article.featured_image_url}
                      alt={article.featured_image_alt || article.title}
                      className="aspect-video w-full object-cover"
                      priority
                      sizes="(max-width: 768px) 100vw, 768px"
                    />
                  </div>
                </div>
              )
            )}

            <div ref={contentRef} className="article-content prose prose-lg max-w-none dark:prose-invert">
              {renderContent(article.content)}
            </div>

            {localD1Enabled && localRelated.isError && <p>No se pudieron cargar los relacionados en la prueba local.</p>}
          <RelatedArticles articles={relatedArticles} />
          </article>
        </main>

        <Footer />
      </div>
    </>
  );
};

export default Article;
