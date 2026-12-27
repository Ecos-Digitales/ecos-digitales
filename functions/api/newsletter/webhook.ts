// POST /api/newsletter/webhook
// Recibe webhooks de Resend para tracking de eventos (opens, clicks, bounces, etc.)

import type { NewsletterEnv } from "../../_lib/newsletter";
import { jsonOk, jsonError } from "../../_lib/newsletter";

interface ResendWebhookPayload {
  type: string;
  data: {
    email_id?: string;
    to?: string[];
    from?: string;
    subject?: string;
    created_at?: string;
    click?: { link?: string };
  };
}

// Mapa de tipos de evento Resend → nuestro schema
const EVENT_MAP: Record<string, string> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.opened": "opened",
  "email.clicked": "clicked",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.delivery_delayed": "failed",
};

// Verificación básica del webhook via Svix
async function verifyWebhook(
  secret: string,
  headers: Headers,
  body: string,
): Promise<boolean> {
  const svixId = headers.get("svix-id");
  const svixTimestamp = headers.get("svix-timestamp");
  const svixSignature = headers.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature || !secret) return false;

  // Verificar que el timestamp no sea demasiado viejo (5 minutos)
  const ts = parseInt(svixTimestamp, 10);
  if (Math.abs(Date.now() / 1000 - ts) > 300) return false;

  try {
    // El secret tiene prefijo "whsec_" — hay que quitarlo y decodificar base64
    const rawSecret = secret.replace(/^whsec_/, "");
    const keyBytes = Uint8Array.from(atob(rawSecret), (c) => c.charCodeAt(0));

    const key = await crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );

    const msg = new TextEncoder().encode(`${svixId}.${svixTimestamp}.${body}`);
    const sig = await crypto.subtle.sign("HMAC", key, msg);
    const computed = `v1,${btoa(String.fromCharCode(...new Uint8Array(sig)))}`;

    // Resend puede enviar varias firmas separadas por espacio
    return svixSignature.split(" ").some((s) => s === computed);
  } catch (e) {
    console.error("[webhook] Signature verification error:", e);
    return false;
  }
}

export const onRequestPost: PagesFunction<NewsletterEnv> = async ({ request, env }) => {
  const body = await request.text();

  // Sin secret configurado se rechaza todo: el preview comparte la base de producción.
  const valid = await verifyWebhook(env.RESEND_WEBHOOK_SECRET ?? "", request.headers, body);
  if (!valid) {
    return jsonError("Invalid webhook signature", 401);
  }

  let payload: ResendWebhookPayload;
  try {
    payload = JSON.parse(body) as ResendWebhookPayload;
  } catch {
    return jsonError("Invalid JSON", 400);
  }

  const eventType = EVENT_MAP[payload.type];
  if (!eventType) {
    // Evento no mapeado — ignorar silenciosamente
    return jsonOk({ received: true });
  }

  const email = payload.data?.to?.[0]?.trim().toLowerCase();
  if (!email) {
    return jsonOk({ received: true });
  }

  try {
    const subscriber = await env.DB.prepare("SELECT id FROM subscribers WHERE email = ?")
      .bind(email).first<{ id: string }>();
    const now = new Date().toISOString();

    const statements = [
      env.DB.prepare(
        "INSERT INTO email_events (id, subscriber_id, email, event_type, resend_email_id, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), subscriber?.id ?? null, email, eventType, payload.data.email_id ?? null, JSON.stringify(payload.data), now),
    ];

    // Actualizar suscriptor según tipo de evento
    if (subscriber) {
      const assignment: Record<string, string> = {
        bounced: "status = 'bounced'",
        complained: "status = 'complained'",
        sent: "last_email_sent_at = ?1",
        opened: "last_email_opened_at = ?1",
      };
      if (assignment[eventType]) {
        statements.push(
          env.DB.prepare(`UPDATE subscribers SET ${assignment[eventType]}, updated_at = ?1 WHERE id = ?2`).bind(now, subscriber.id),
        );
      }
    }

    await env.DB.batch(statements);
    return jsonOk({ received: true });
  } catch (error) {
    // 500 para que Resend reintente
    console.error("[webhook]", error);
    return jsonError("Error interno", 500);
  }
};
