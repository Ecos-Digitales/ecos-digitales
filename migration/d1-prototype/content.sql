-- PROTOTYPE ONLY: no production traffic or real data. Auth, RLS, search and newsletter are not implemented.
-- UUIDs and normalized timestamps must be supplied by the importer or application.
PRAGMA foreign_keys = ON;
CREATE TABLE authors (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
  email TEXT, bio TEXT, avatar_url TEXT, twitter_handle TEXT, is_active INTEGER DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  auth_uid TEXT, role TEXT DEFAULT 'editor'
);
CREATE TABLE categories (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, description TEXT,
  parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL, display_order INTEGER DEFAULT 0,
  is_active INTEGER DEFAULT 1 CHECK(is_active IN (0,1)), created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE articles (
  id TEXT PRIMARY KEY NOT NULL, legacy_id INTEGER UNIQUE, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
  subtitle TEXT, content TEXT NOT NULL, excerpt TEXT,
  author_id TEXT REFERENCES authors(id) ON DELETE SET NULL, category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  featured_image_url TEXT, featured_image_alt TEXT, video_platform TEXT, video_code TEXT, video_embed_url TEXT,
  published_at TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft','published','archived','scheduled')),
  views INTEGER DEFAULT 0, likes INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, reading_time_minutes INTEGER,
  meta_title TEXT, meta_description TEXT, meta_keywords TEXT, og_image_url TEXT,
  is_featured INTEGER DEFAULT 0 CHECK(is_featured IN (0,1)), is_trending INTEGER DEFAULT 0 CHECK(is_trending IN (0,1)), article_tags TEXT, source TEXT,
  is_pinned INTEGER DEFAULT 0 CHECK(is_pinned IN (0,1)), pinned_order INTEGER DEFAULT 0, link_source TEXT,
  published_to_socials INTEGER DEFAULT 0 CHECK(published_to_socials IN (0,1)), socials_published_at TEXT
);
CREATE TABLE sponsors (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, logo_url TEXT NOT NULL,
  tagline TEXT, website_url TEXT, is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE editions (
  id TEXT PRIMARY KEY NOT NULL, slug TEXT NOT NULL UNIQUE, year INTEGER NOT NULL CHECK(year BETWEEN 2000 AND 2100),
  month INTEGER NOT NULL CHECK(month BETWEEN 1 AND 12), edition_number INTEGER, title TEXT, hero_description TEXT NOT NULL,
  cover_image_url TEXT, meta_title TEXT, meta_description TEXT,
  sponsor_id TEXT REFERENCES sponsors(id) ON DELETE SET NULL, sponsored_article_id TEXT REFERENCES articles(id) ON DELETE SET NULL,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK(is_published IN (0,1)), published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(year, month)
);
CREATE TABLE edition_articles (
  id TEXT PRIMARY KEY NOT NULL, edition_id TEXT NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE, position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 50),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(edition_id, article_id), UNIQUE(edition_id, position)
);
CREATE TABLE related_articles (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  related_article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE, relevance_score REAL DEFAULT 1.0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(article_id, related_article_id), CHECK(article_id <> related_article_id)
);
CREATE TABLE redirects (
  id TEXT PRIMARY KEY NOT NULL, from_path TEXT NOT NULL UNIQUE, to_path TEXT NOT NULL,
  redirect_type INTEGER DEFAULT 301 CHECK(redirect_type IN (301,302)), is_active INTEGER DEFAULT 1 CHECK(is_active IN (0,1)),
  hit_count INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE site_settings (
  id INTEGER PRIMARY KEY NOT NULL DEFAULT 1 CHECK(id = 1), featured_video_url TEXT, featured_video_title TEXT,
  featured_video_description TEXT, is_video_active INTEGER NOT NULL DEFAULT 0 CHECK(is_video_active IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  banner_image_url TEXT, banner_link_url TEXT, banner_alt_text TEXT, is_banner_active INTEGER NOT NULL DEFAULT 0 CHECK(is_banner_active IN (0,1))
);
CREATE TABLE tags (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX articles_public_listing ON articles(status, is_pinned DESC, pinned_order, published_at DESC);
-- Experimental index for the paginated ordering; measure D1 reads before use.
CREATE INDEX articles_page_order ON articles(
  status, (CASE WHEN is_pinned IS NULL THEN 0 WHEN is_pinned = 1 THEN 1 ELSE 2 END),
  (pinned_order IS NULL), COALESCE(pinned_order, 0), published_at DESC, id
);

-- Experimental category index; validate cost and foreign keys before any use.
CREATE INDEX articles_category_order ON articles(category_id, status,
  (CASE WHEN is_pinned IS NULL THEN 0 WHEN is_pinned = 1 THEN 1 ELSE 2 END),
  (pinned_order IS NULL), COALESCE(pinned_order, 0), published_at DESC, id);
CREATE INDEX categories_name ON categories(name);
