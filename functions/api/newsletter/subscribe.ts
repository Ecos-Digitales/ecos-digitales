// POST /api/newsletter/subscribe
// Registra un suscriptor con status 'pending' y envía email de confirmación.

import type { NewsletterEnv } from "../../_lib/newsletter";
import {
  sendEmail,
  confirmationEmailHtml,
  getSiteUrl,
  isValidEmail,
  jsonOk,
  jsonError,
} from "../../_lib/newsletter";

interface SubscribeBody {
  email?: string;
  source?: string;
  website?: string; // honeypot
}

interface Subscriber {
  id: string;
  status: string;
  confirmation_token: string;
  created_at: string;
  last_email_sent_at: string | null;
}

const CHECK_INBOX = "Revisa tu correo para confirmar la suscripción.";

async function sendConfirmation(env: NewsletterEnv, id: string, email: string, token: string): Promise<void> {
  const result = await sendEmail(env, {
    to: email,
    subject: "Confirma tu suscripción — Ecos Digitales",
    html: confirmationEmailHtml(`${getSiteUrl(env)}/api/newsletter/confirm?token=${token}`),
  });
  if (result.error) {
    // El suscriptor ya existe: puede volver a pedir el correo.
    console.error("[subscribe] Email send error:", result.error);
    return;
  }
  await env.DB.prepare("UPDATE subscribers SET last_email_sent_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), id).run();
}

export const onRequestPost: PagesFunction<NewsletterEnv> = async ({ request, env }) => {
  let body: SubscribeBody;
  try {
    body = (await request.json()) as SubscribeBody;
  } catch {
    return jsonError("Cuerpo de la solicitud inválido", 400);
  }

  // Honeypot: si el campo oculto tiene contenido, devolver éxito falso
  if (body.website) {
    return jsonOk({ success: true, message: "Revisa tu correo para confirmar la suscripción." });
  }

  const email = (typeof body.email === "string" ? body.email : "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return jsonError("Ingresa un email válido", 400);
  }

  const source = typeof body.source === "string" && body.source ? body.source.slice(0, 100) : "footer";
  const ip = request.headers.get("CF-Connecting-IP") || null;
  const referer = request.headers.get("referer") || null;
  const now = new Date().toISOString();

  try {
    // Rate limiting: max 3 suscripciones por IP en el último minuto
    if (ip) {
      const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE ip_address = ? AND created_at >= ?")
        .bind(ip, new Date(Date.now() - 60_000).toISOString()).first<{ n: number }>();
      if ((recent?.n ?? 0) >= 3) {
        return jsonError("Demasiadas solicitudes. Intenta en un momento.", 429);
      }
    }

    const token = crypto.randomUUID();
    const id = crypto.randomUUID();
    const inserted = await env.DB.prepare(
      `INSERT INTO subscribers (id, email, status, confirmation_token, unsubscribe_token, source, referrer_url, ip_address, created_at, updated_at)
       VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`,
    ).bind(id, email, token, crypto.randomUUID(), source, referer, ip, now, now).run();

    if (inserted.meta.changes > 0) {
      await sendConfirmation(env, id, email, token);
      return jsonOk({ success: true, message: CHECK_INBOX });
    }

    // El email ya existía
    const subscriber = await env.DB.prepare(
      "SELECT id, status, confirmation_token, created_at, last_email_sent_at FROM subscribers WHERE email = ?",
    ).bind(email).first<Subscriber>();
    if (!subscriber) return jsonError("Hubo un problema. Inténtalo de nuevo en un momento.", 500);

    if (subscriber.status === "confirmed") {
      return jsonOk({ success: true, message: "Ya estás suscrito. ¡Gracias!" });
    }

    // Máximo un correo de confirmación por minuto a la misma dirección
    const lastSent = new Date(subscriber.last_email_sent_at ?? subscriber.created_at).getTime();
    if (Date.now() - lastSent < 60_000) {
      return jsonOk({ success: true, message: "Ya enviamos un correo de confirmación. Revisa tu bandeja." });
    }

    if (subscriber.status === "unsubscribed") {
      // Reactivar: generar nuevos tokens y volver a pending
      await env.DB.prepare(
        `UPDATE subscribers SET status = 'pending', confirmation_token = ?, unsubscribe_token = ?,
           unsubscribed_at = NULL, unsubscribe_reason = NULL, source = ?, updated_at = ? WHERE id = ?`,
      ).bind(token, crypto.randomUUID(), source, now, subscriber.id).run();
      await sendConfirmation(env, subscriber.id, email, token);
      return jsonOk({ success: true, message: CHECK_INBOX });
    }

    await sendConfirmation(env, subscriber.id, email, subscriber.confirmation_token);
    return jsonOk({ success: true, message: CHECK_INBOX });
  } catch (error) {
    console.error("[subscribe]", error);
    return jsonError("Hubo un problema. Inténtalo de nuevo en un momento.", 500);
  }
};
