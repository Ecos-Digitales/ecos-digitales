// GET /api/newsletter/confirm?token=xxx
// Confirma la suscripción y envía email de bienvenida.

import type { NewsletterEnv } from "../../_lib/newsletter";
import {
  sendEmail,
  welcomeEmailHtml,
  getSiteUrl,
} from "../../_lib/newsletter";

interface Subscriber {
  id: string;
  email: string;
  status: string;
  unsubscribe_token: string;
}

export const onRequestGet: PagesFunction<NewsletterEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const siteUrl = getSiteUrl(env);

  if (!token) {
    return Response.redirect(`${siteUrl}/newsletter/error?reason=notfound`, 302);
  }

  let subscriber: Subscriber | null;
  try {
    subscriber = await env.DB.prepare(
      "SELECT id, email, status, unsubscribe_token FROM subscribers WHERE confirmation_token = ?",
    ).bind(token).first<Subscriber>();

    if (!subscriber) {
      return Response.redirect(`${siteUrl}/newsletter/error?reason=notfound`, 302);
    }

    // La condición de status evita enviar dos bienvenidas si el enlace se abre dos veces a la vez.
    const now = new Date().toISOString();
    const updated = await env.DB.prepare(
      "UPDATE subscribers SET status = 'confirmed', confirmed_at = ?, updated_at = ? WHERE id = ? AND status <> 'confirmed'",
    ).bind(now, now, subscriber.id).run();
    if (updated.meta.changes === 0) {
      return Response.redirect(`${siteUrl}/newsletter/error?reason=already-confirmed`, 302);
    }
  } catch (error) {
    console.error("[confirm]", error);
    return Response.redirect(`${siteUrl}/newsletter/error`, 302);
  }

  // Enviar email de bienvenida
  const unsubscribeUrl = `${siteUrl}/api/newsletter/unsubscribe?token=${subscriber.unsubscribe_token}`;
  await sendEmail(env, {
    to: subscriber.email,
    subject: "Bienvenido a Ecos Digitales",
    html: welcomeEmailHtml(siteUrl, unsubscribeUrl),
  });

  return Response.redirect(`${siteUrl}/newsletter/confirmado`, 302);
};
