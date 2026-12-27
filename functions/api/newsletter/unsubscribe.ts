// GET /api/newsletter/unsubscribe?token=xxx
// Desuscribe al usuario con un solo clic (estándar Gmail/Yahoo 2024).

import type { NewsletterEnv } from "../../_lib/newsletter";
import { getSiteUrl } from "../../_lib/newsletter";

export const onRequestGet: PagesFunction<NewsletterEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const siteUrl = getSiteUrl(env);

  if (!token) {
    return Response.redirect(`${siteUrl}/newsletter/error?reason=notfound`, 302);
  }

  try {
    const subscriber = await env.DB.prepare("SELECT id FROM subscribers WHERE unsubscribe_token = ?")
      .bind(token).first<{ id: string }>();
    if (!subscriber) {
      return Response.redirect(`${siteUrl}/newsletter/error?reason=notfound`, 302);
    }

    // Si ya estaba desuscrito no cambia nada y se conserva la fecha original.
    const now = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ?, updated_at = ? WHERE id = ? AND status <> 'unsubscribed'",
    ).bind(now, now, subscriber.id).run();
    return Response.redirect(`${siteUrl}/newsletter/desuscrito`, 302);
  } catch (error) {
    console.error("[unsubscribe]", error);
    return Response.redirect(`${siteUrl}/newsletter/error`, 302);
  }
};
