INSERT INTO articles(id,slug,title,content,status,published_at,is_pinned) VALUES
('public','publico','Público','Contenido','published','2026-01-01T00:00:00.000000',1),
('public2','publico-2','Segundo','Contenido','published','2026-01-01T00:00:00.000000',1),
('draft','borrador','Borrador','Privado','draft','2026-01-02T00:00:00.000000',0);

INSERT INTO categories (id,name,slug) VALUES ('tech','Tecnología','tech');
INSERT INTO articles (id,slug,title,content,status,published_at,is_pinned,category_id) VALUES ('tech1','tech-1','Uno','A','published','2025-01-02T00:00:00.000000',0,'tech'), ('tech2','tech-2','Dos','B','published','2025-01-01T00:00:00.000000',0,'tech');

INSERT INTO categories(id,name,slug) VALUES ('techB','Tecnología','tech-b'),('g','General','general');
INSERT INTO articles(id,slug,title,content,status,published_at,is_pinned,category_id) VALUES ('tech3','tech-3','Tres','C','published','2025-01-01T12:00:00.000000',0,'techB'),('g1','general-1','General','G','published','2024-01-01T00:00:00.000000',0,'g');

UPDATE articles SET article_tags='uno,dos' WHERE id='public';
-- Synthetic sponsorship data; never production data.
INSERT INTO sponsors (id,name,slug,logo_url) VALUES ('s','Marca','marca','https://example.invalid/logo');
INSERT INTO editions (id,slug,year,month,edition_number,title,hero_description,sponsor_id,sponsored_article_id,is_published) VALUES
('e0','old',2023,1,1,'Old','Synthetic',NULL,'public',1),
('e1','latest',2024,2,2,'Latest','Synthetic','s','public',1),
('e2','unpublished',2025,3,3,'Draft','Synthetic','s','public',0),
('e3','hidden-article',2026,4,4,'Hidden','Synthetic','s','draft',1),
('e4','no-sponsor',2027,5,5,'No sponsor','Synthetic',NULL,'public2',1);
INSERT INTO sponsors (id,name,slug,logo_url,is_active) VALUES ('s0','Oculto','oculto','https://example.invalid/private',0);
INSERT INTO editions (id,slug,year,month,edition_number,title,hero_description,sponsor_id,sponsored_article_id,is_published) VALUES ('e5','inactive',2028,6,6,'Inactive','Synthetic','s0','tech1',1);
