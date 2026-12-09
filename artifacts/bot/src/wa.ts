// WhatsApp Cloud API (Meta, direct): send messages and read media.
import type { Env } from './types.ts';
import type { Reply } from './logic.ts';

const API = 'https://graph.facebook.com/v21.0';

export interface SendResult { ok: boolean; id?: string; error?: string; code?: number }

async function post(env: Env, payload: unknown): Promise<SendResult> {
  if (env.WHATSAPP_DRY_RUN) {
    console.log('DRY_RUN send', JSON.stringify(payload));
    return { ok: true, id: 'dry-' + crypto.randomUUID() };
  }
  if (!env.WHATSAPP_TOKEN) return { ok: false, error: 'WHATSAPP_TOKEN is not set on the Worker' };
  const r = await fetch(`${API}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
  if (!r.ok) return { ok: false, error: j.error?.message ?? `HTTP ${r.status}`, code: j.error?.code };
  return { ok: true, id: j.messages?.[0]?.id };
}

export function sendReply(env: Env, to: string, reply: Reply): Promise<SendResult> {
  if (reply.type === 'text') {
    return post(env, { messaging_product: 'whatsapp', to, type: 'text', text: { body: reply.body, preview_url: true } });
  }
  return post(env, {
    messaging_product: 'whatsapp',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: reply.body.slice(0, 1024) },
      action: { buttons: reply.buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  });
}

export function sendText(env: Env, to: string, body: string): Promise<SendResult> {
  return sendReply(env, to, { type: 'text', body });
}

export async function markRead(env: Env, waId: string): Promise<void> {
  if (env.WHATSAPP_DRY_RUN || !env.WHATSAPP_TOKEN) return;
  await fetch(`${API}/${env.PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: waId }),
  }).catch(() => {});
}

/** Download a photo, voice note or document a customer sent (for the inbox). */
export async function fetchMedia(env: Env, mediaId: string): Promise<Response> {
  if (!env.WHATSAPP_TOKEN) return new Response('No token', { status: 503 });
  const meta = await fetch(`${API}/${encodeURIComponent(mediaId)}`, { headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` } });
  if (!meta.ok) return new Response('Not found', { status: 404 });
  const { url, mime_type } = (await meta.json()) as { url: string; mime_type?: string };
  const file = await fetch(url, { headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` } });
  return new Response(file.body, { headers: { 'Content-Type': mime_type ?? 'application/octet-stream', 'Cache-Control': 'private, max-age=3600' } });
}

/** Meta signs each webhook call with the app secret (X-Hub-Signature-256). Checked when APP_SECRET is set. */
export async function validSignature(env: Env, raw: string, header: string | null): Promise<boolean> {
  if (!env.APP_SECRET) return true;
  if (!header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
  const want = header.slice(7);
  if (want.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
