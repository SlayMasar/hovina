// WhatsApp Cloud API (Meta, direct): send messages and read media.
import type { Env } from './types.ts';
import type { Reply } from './logic.ts';

const API = 'https://graph.facebook.com/v21.0';

export interface SendResult { ok: boolean; id?: string; error?: string; code?: number }

async function post(env: Env, payload: unknown, version = 'v21.0'): Promise<SendResult> {
  if (env.WHATSAPP_DRY_RUN) {
    console.log('DRY_RUN send', JSON.stringify(payload));
    return { ok: true, id: 'dry-' + crypto.randomUUID() };
  }
  if (!env.WHATSAPP_TOKEN) return { ok: false, error: 'WHATSAPP_TOKEN is not set on the Worker' };
  const r = await fetch(`${API.replace('v21.0', version)}/${env.PHONE_NUMBER_ID}/messages`, {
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
  if (reply.type === 'flow') {
    // A WhatsApp Flow (a small form inside WhatsApp), here the tick boxes for "what should the bot do".
    const flowId = env.BOT_JOBS_FLOW_ID;
    if (!flowId) return Promise.resolve({ ok: false, error: 'BOT_JOBS_FLOW_ID is not set' });
    return post(env, {
      messaging_product: 'whatsapp',
      to,
      type: 'interactive',
      interactive: {
        type: 'flow',
        body: { text: reply.body.slice(0, 1024) },
        action: { name: 'flow', parameters: { flow_message_version: '3', flow_token: `bot_jobs_${to}_${Date.now()}`, flow_id: flowId, flow_cta: reply.cta.slice(0, 20), flow_action: 'navigate', flow_action_payload: { screen: reply.screen } } },
      },
    });
  }
  if (reply.type === 'list') {
    return post(env, {
      messaging_product: 'whatsapp',
      to,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: reply.body.slice(0, 1024) },
        action: {
          button: reply.button.slice(0, 20),
          sections: [{ title: 'Options', rows: reply.rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }],
        },
      },
    });
  }
  if (reply.type === 'carousel') {
    // Swipeable cards, each with a photo, a short text and the same reply buttons (needs a newer API version).
    return post(env, {
      messaging_product: 'whatsapp',
      to,
      type: 'interactive',
      interactive: {
        type: 'carousel',
        body: { text: reply.body.slice(0, 1024) },
        action: {
          cards: reply.cards.slice(0, 10).map((c, i) => ({
            card_index: i,
            type: 'button',
            header: { type: 'image', image: { link: c.image } },
            body: { text: c.body.slice(0, 160) },
            action: { buttons: c.buttons.slice(0, 2).map((b) => ({ type: 'quick_reply', quick_reply: { id: b.id, title: b.title.slice(0, 20) } })) },
          })),
        },
      },
    }, 'v23.0');
  }
  if (reply.type === 'video') {
    return post(env, { messaging_product: 'whatsapp', to, type: 'video', video: { link: reply.link, caption: reply.caption.slice(0, 1024) } });
  }
  return post(env, {
    messaging_product: 'whatsapp',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      ...(reply.type === 'card' ? { header: { type: 'image', image: { link: reply.image } } } : {}),
      body: { text: reply.body.slice(0, 1024) },
      action: { buttons: reply.buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  });
}

/** An approved message template (works outside the 24-hour window; Meta charges for it and needs a payment method on the account). */
export function sendTemplate(env: Env, to: string, name: string, params: string[], lang = 'en'): Promise<SendResult> {
  return post(env, {
    messaging_product: 'whatsapp', to, type: 'template',
    template: { name, language: { code: lang }, components: params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: text.slice(0, 200) })) }] : [] },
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

/** What WhatsApp accepts from us, by kind (Meta's limits). */
export const MEDIA_RULES: { kind: 'image' | 'video' | 'audio' | 'document'; max: number; types: RegExp }[] = [
  { kind: 'image', max: 5 * 1024 * 1024, types: /^image\/(jpeg|png)$/ },
  { kind: 'video', max: 16 * 1024 * 1024, types: /^video\/(mp4|3gpp)$/ },
  { kind: 'audio', max: 16 * 1024 * 1024, types: /^audio\/(aac|mp4|mpeg|amr|ogg)$/ },
  { kind: 'document', max: 100 * 1024 * 1024, types: /^(application|text)\// },
];

export function mediaKind(mime: string): (typeof MEDIA_RULES)[number] | null {
  return MEDIA_RULES.find((r) => r.types.test(mime)) ?? null;
}

/** Upload a file to WhatsApp, then send it. Returns the message id and the media id (to show it in the inbox). */
export async function sendFile(env: Env, to: string, file: File, caption: string): Promise<SendResult & { mediaId?: string; kind?: string }> {
  const rule = mediaKind(file.type);
  if (!rule) return { ok: false, error: 'WhatsApp can’t send that kind of file. Use a photo (JPG/PNG), MP4 video, audio, PDF or Office document.' };
  if (file.size > rule.max) return { ok: false, error: `That ${rule.kind} is too big for WhatsApp (max ${Math.round(rule.max / 1048576)} MB).` };
  let mediaId: string;
  if (env.WHATSAPP_DRY_RUN) mediaId = 'dry-media-' + crypto.randomUUID();
  else {
    if (!env.WHATSAPP_TOKEN) return { ok: false, error: 'WHATSAPP_TOKEN is not set on the Worker' };
    const fd = new FormData();
    fd.append('messaging_product', 'whatsapp');
    fd.append('type', file.type);
    fd.append('file', file, file.name || 'file');
    const r = await fetch(`${API}/${env.PHONE_NUMBER_ID}/media`, { method: 'POST', headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, body: fd });
    const j = (await r.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    if (!r.ok || !j.id) return { ok: false, error: j.error?.message ?? `Upload failed (HTTP ${r.status})` };
    mediaId = j.id;
  }
  const media: Record<string, string> = { id: mediaId };
  if (caption && rule.kind !== 'audio') media.caption = caption.slice(0, 1024);
  if (rule.kind === 'document') media.filename = (file.name || 'document').slice(0, 240);
  const sent = await post(env, { messaging_product: 'whatsapp', to, type: rule.kind, [rule.kind]: media });
  return { ...sent, mediaId, kind: rule.kind };
}
