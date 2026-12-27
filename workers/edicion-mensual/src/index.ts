// Arma la Edición del Mes el último día de cada mes (hora de Perú).
//
// - Crea la edición si no existe y hay al menos una nota publicada ese mes.
// - Completa hasta 10 notas. Nunca quita ni reordena las que ya puso la redacción.
// - Es idempotente: correrla dos veces no duplica nada.

interface Env {
  DB: D1Database;
}

const MAX_ARTICLES = 10;
const LIMA_OFFSET_MS = 5 * 3_600_000;
const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// articles.published_at se guarda en UTC sin zona.
const naiveUtc = (ms: number) => new Date(ms).toISOString().replace("Z", "000");

export async function buildEdition(db: D1Database, scheduledTime: number) {
  // Dos horas antes de cualquiera de las dos corridas todavía es el mes que cierra en Perú.
  const lima = new Date(scheduledTime - LIMA_OFFSET_MS - 2 * 3_600_000);
  const year = lima.getUTCFullYear();
  const month = lima.getUTCMonth() + 1;
  const start = naiveUtc(Date.UTC(year, month - 1, 1) + LIMA_OFFSET_MS);
  const end = naiveUtc(Math.min(Date.UTC(year, month, 1) + LIMA_OFFSET_MS, scheduledTime));
  const now = new Date().toISOString();
  const name = MONTHS[month - 1];
  const slug = `${name}-${year}`;

  const [created, added] = await db.batch([
    db.prepare(
      `INSERT INTO editions (id, slug, year, month, edition_number, hero_description, is_published, published_at, created_at, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?4, ?5, 1, ?6, ?7, ?7
       WHERE EXISTS (SELECT 1 FROM articles WHERE status = 'published' AND published_at >= ?8 AND published_at < ?9)
       ON CONFLICT DO NOTHING`,
    ).bind(
      crypto.randomUUID(), slug, year, month,
      `Las noticias más relevantes de ${name} de ${year}.`,
      new Date(Date.UTC(year, month, 1)).toISOString(), now, start, end,
    ),
    // Misma prioridad de siempre: humanas, destacadas, tendencia, fijadas, visitas y recencia.
    db.prepare(
      `INSERT INTO edition_articles (id, edition_id, article_id, position, created_at)
       WITH e AS (
         SELECT ed.id,
                (SELECT COUNT(*) FROM edition_articles WHERE edition_id = ed.id) AS total,
                (SELECT COALESCE(MAX(position), 0) FROM edition_articles WHERE edition_id = ed.id) AS last
         FROM editions ed WHERE ed.year = ?1 AND ed.month = ?2
       ), ranked AS (
         SELECT a.id, lower(hex(randomblob(16))) AS h, ROW_NUMBER() OVER (
           ORDER BY COALESCE(a.source, '') = 'AI', COALESCE(a.is_featured, 0) DESC, COALESCE(a.is_trending, 0) DESC,
                    COALESCE(a.is_pinned, 0) DESC, COALESCE(a.views, 0) DESC, a.published_at DESC, a.id
         ) AS rank
         FROM articles a
         WHERE a.status = 'published' AND a.published_at >= ?3 AND a.published_at < ?4
           AND a.id NOT IN (SELECT article_id FROM edition_articles WHERE edition_id = (SELECT id FROM e))
       )
       SELECT substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-4' || substr(h, 14, 3) || '-a' || substr(h, 18, 3) || '-' || substr(h, 21, 12),
              e.id, ranked.id, e.last + ranked.rank, ?5
       FROM ranked CROSS JOIN e
       WHERE ranked.rank <= ?6 - e.total AND e.last + ranked.rank <= 50`,
    ).bind(year, month, start, end, now, MAX_ARTICLES),
  ]);

  return { slug, created: created.meta.changes > 0, added: added.meta.changes };
}

export default {
  async scheduled(controller, env) {
    const result = await buildEdition(env.DB, controller.scheduledTime);
    console.log("[edicion-mensual]", JSON.stringify(result));
  },
} satisfies ExportedHandler<Env>;
