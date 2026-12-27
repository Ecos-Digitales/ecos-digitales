-- Synthetic published row with no date, to exercise the missing-date preview.
INSERT INTO articles (id,slug,title,content,status,published_at) VALUES ('nodate','sin-fecha','Sin fecha','Contenido','published',NULL);

-- Extra synthetic entries for pagination preview; never production data.
WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<25)
INSERT INTO articles(id,slug,title,content,status,published_at,is_pinned,category_id)
SELECT printf('demo%02d',x),printf('demo-%02d',x),printf('Demo %02d',x),'Contenido de prueba','published','2025-01-01T00:00:00.000000',0,'tech' FROM n;
