// hovina.co.zw Worker: the website (static files) plus the WhatsApp bot webhook (/webhook) and the team inbox (/Ctrl).
import type { Env, ExecutionContext } from './types.ts';
import { decide, teamReplied, type Contact, type Incoming } from './logic.ts';
import { fetchMedia, markRead, sendReply, sendText, validSignature } from './wa.ts';
import { inboxPage, loginPage } from './admin.ts';

const now = () => Date.now();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const owners = (env: Env) => (env.OWNER_PHONES || '').split(',').map((s) => s.replace(/\D/g, '')).filter(Boolean);
const base = (req: Request) => new URL(req.url).origin;

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (p === '/webhook') return await webhook(req, env, ctx);
      if (p === '/Ctrl' || p.startsWith('/Ctrl/')) return await ctrl(req, env, url, p);
    } catch (e) {
      console.error('error', p, e);
      return json({ error: 'Something went wrong' }, 500);
    }
    return env.ASSETS.fetch(req);
  },
};

// ---------- webhook ----------

interface WaMessage {
  from: string; id: string; timestamp: string; type: string;
  text?: { body: string };
  button?: { text: string; payload?: string };
  interactive?: { type: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
  image?: { id: string; caption?: string }; document?: { id: string; caption?: string; filename?: string };
  audio?: { id: string }; video?: { id: string; caption?: string }; sticker?: { id: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  referral?: { headline?: string; source_url?: string; source_type?: string };
}

async function webhook(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && !!env.VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.VERIFY_TOKEN;
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '') : new Response('Forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const raw = await req.text();
  if (!(await validSignature(env, raw, req.headers.get('x-hub-signature-256')))) return new Response('Bad signature', { status: 401 });
  const body = JSON.parse(raw || '{}');
  const work: Promise<unknown>[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      if (v.metadata?.phone_number_id && String(v.metadata.phone_number_id) !== String(env.PHONE_NUMBER_ID)) continue;
      const names: Record<string, string> = {};
      for (const ct of v.contacts ?? []) names[ct.wa_id] = ct.profile?.name;
      for (const m of (v.messages ?? []) as WaMessage[]) work.push(onMessage(env, req, m, names[m.from]));
      for (const s of v.statuses ?? []) {
        work.push(env.DB.prepare('UPDATE messages SET status = ? WHERE wa_id = ?').bind(s.status === 'failed' ? `failed: ${s.errors?.[0]?.title ?? ''}` : s.status, s.id).run());
      }
    }
  }
  ctx.waitUntil(Promise.allSettled(work));
  return new Response('ok');
}

function describe(m: WaMessage): { kind: string; text: string; buttonId?: string; media?: string } {
  switch (m.type) {
    case 'text': return { kind: 'text', text: m.text?.body ?? '' };
    case 'button': return { kind: 'button', text: m.button?.text ?? '', buttonId: m.button?.payload };
    case 'interactive': {
      const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
      return { kind: 'button', text: r?.title ?? '', buttonId: r?.id };
    }
    case 'image': return { kind: 'image', text: m.image?.caption ?? '', media: m.image?.id };
    case 'document': return { kind: 'document', text: m.document?.caption || m.document?.filename || '', media: m.document?.id };
    case 'audio': return { kind: 'voice note', text: '', media: m.audio?.id };
    case 'video': return { kind: 'video', text: m.video?.caption ?? '', media: m.video?.id };
    case 'sticker': return { kind: 'sticker', text: '', media: m.sticker?.id };
    case 'location': {
      const l = m.location!;
      return { kind: 'location', text: `${l.name ?? ''} ${l.address ?? ''} https://maps.google.com/?q=${l.latitude},${l.longitude}`.trim() };
    }
    default: return { kind: m.type, text: '' };
  }
}

async function getContact(env: Env, phone: string): Promise<Contact | null> {
  return env.DB.prepare('SELECT * FROM contacts WHERE phone = ?').bind(phone).first<Contact>();
}

async function patchContact(env: Env, phone: string, patch: Record<string, unknown>): Promise<void> {
  const keys = Object.keys(patch).filter((k) => /^[a-z_]+$/.test(k));
  if (!keys.length) return;
  await env.DB.prepare(`UPDATE contacts SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE phone = ?`).bind(...keys.map((k) => patch[k] ?? null), phone).run();
}

async function logMessage(env: Env, phone: string, dir: 'in' | 'out', by: string, kind: string, body: string, extra: { media?: string; wa_id?: string; status?: string } = {}): Promise<void> {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO messages (phone, dir, by, kind, body, media_id, wa_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(phone, dir, by, kind, body, extra.media ?? null, extra.wa_id ?? null, extra.status ?? null, t),
    env.DB.prepare(`UPDATE contacts SET last_at = ?, last_dir = ?, last_text = ?${dir === 'in' ? ', last_in_at = ?, unread = unread + 1, status = \'open\'' : ''} WHERE phone = ?`)
      .bind(...(dir === 'in' ? [t, dir, preview(kind, body), t, phone] : [t, dir, preview(kind, body), phone])),
  ]);
}

const preview = (kind: string, body: string) => (kind === 'text' || kind === 'button' || kind === 'buttons' ? body : `[${kind}]${body ? ' ' + body : ''}`).slice(0, 160);

async function onMessage(env: Env, req: Request, m: WaMessage, name?: string): Promise<void> {
  // Meta can deliver the same message twice: handle each once.
  const fresh = await env.DB.prepare('INSERT OR IGNORE INTO seen (wa_id, at) VALUES (?, ?)').bind(m.id, now()).run();
  if (!fresh.meta?.changes) return;
  const phone = m.from;
  const t = now();
  await env.DB.prepare('INSERT OR IGNORE INTO contacts (phone, name, created_at) VALUES (?, ?, ?)').bind(phone, name ?? null, t).run();
  if (name) await env.DB.prepare('UPDATE contacts SET name = ? WHERE phone = ?').bind(name, phone).run();
  const d = describe(m);
  await logMessage(env, phone, 'in', 'customer', d.kind, d.text, { media: d.media, wa_id: m.id });
  await markRead(env, m.id);

  // The owner asking for an inbox link.
  if (owners(env).includes(phone) && /^(login|inbox|ctrl|admin)$/i.test(d.text.trim())) {
    const token = randomToken();
    await env.DB.prepare('INSERT INTO login_links (token, phone, expires_at) VALUES (?, ?, ?)').bind(token, phone, t + 15 * 60_000).run();
    const body = `🔐 Your Hovina inbox link (works once, for 15 minutes):\n${base(req)}/Ctrl/login?t=${token}`;
    const r = await sendText(env, phone, body);
    await logMessage(env, phone, 'out', 'bot', 'text', '🔐 Inbox login link sent', { wa_id: r.id, status: r.ok ? 'sent' : `failed: ${r.error}` });
    return;
  }

  const c = (await getContact(env, phone))!;
  const incoming: Incoming = { kind: d.kind, text: d.text, buttonId: d.buttonId, referral: m.referral ?? null };
  const decision = decide(c, incoming, t);
  if (Object.keys(decision.patch).length) await patchContact(env, phone, decision.patch as Record<string, unknown>);
  for (const reply of decision.replies) {
    const r = await sendReply(env, phone, reply);
    await logMessage(env, phone, 'out', 'bot', reply.type === 'text' ? 'text' : 'buttons', reply.type === 'text' ? reply.body : `${reply.body}\n[${reply.buttons.map((b) => b.title).join(' | ')}]`, { wa_id: r.id, status: r.ok ? 'sent' : `failed: ${r.error}` });
  }
  if (decision.alert) await alertTeam(env, req, phone, c, decision.alert, d);
}

/** Tell the team on WhatsApp. New leads and handovers always; a customer waiting in a handled chat at most every 30 minutes. */
async function alertTeam(env: Env, req: Request, phone: string, c: Contact & { alert_at?: number }, why: string, d: { kind: string; text: string }): Promise<void> {
  const t = now();
  if (why === 'waiting' && t - (c.alert_at ?? 0) < 30 * 60_000) return;
  await env.DB.prepare('UPDATE contacts SET alert_at = ? WHERE phone = ?').bind(t, phone).run();
  const who = `${c.name ?? 'Someone'} (+${phone})`;
  const head = why === 'new lead' ? '🎯 New lead' : why === 'waiting' ? '💬 Waiting for a reply' : `🙋 ${why[0].toUpperCase()}${why.slice(1)}`;
  const body = `${head}: ${who}\n“${preview(d.kind, d.text).slice(0, 200)}”\n\nReply: ${base(req)}/Ctrl?c=${phone}`;
  for (const o of owners(env)) if (o !== phone) await sendText(env, o, body).catch(() => null);
}

function randomToken(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- inbox (/Ctrl) ----------

function cookie(req: Request, name: string): string | null {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return m ? m[1] : null;
}

async function session(req: Request, env: Env): Promise<string | null> {
  const tok = cookie(req, 'hv_s');
  if (!tok) return null;
  const s = await env.DB.prepare('SELECT phone FROM sessions WHERE token = ? AND expires_at > ?').bind(tok, now()).first<{ phone: string }>();
  return s?.phone ?? null;
}

async function ctrl(req: Request, env: Env, url: URL, p: string): Promise<Response> {
  const html = (s: string, status = 200) => new Response(s, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' } });
  if (p === '/Ctrl/login') {
    const t = url.searchParams.get('t') ?? '';
    const row = await env.DB.prepare('SELECT phone FROM login_links WHERE token = ? AND expires_at > ?').bind(t, now()).first<{ phone: string }>();
    if (!row) return html(loginPage(env, 'That link has expired or was already used. Send *login* to the Hovina WhatsApp for a new one.'), 401);
    await env.DB.prepare('DELETE FROM login_links WHERE token = ?').bind(t).run();
    const s = randomToken();
    await env.DB.prepare('INSERT INTO sessions (token, phone, expires_at) VALUES (?, ?, ?)').bind(s, row.phone, now() + 30 * 86400_000).run();
    return new Response(null, { status: 302, headers: { Location: '/Ctrl', 'Set-Cookie': `hv_s=${s}; Path=/Ctrl; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}` } });
  }
  const me = await session(req, env);
  if (!me) return p.startsWith('/Ctrl/api') ? json({ error: 'Signed out' }, 401) : html(loginPage(env));
  if (p === '/Ctrl/logout') {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(cookie(req, 'hv_s')).run();
    return new Response(null, { status: 302, headers: { Location: '/Ctrl', 'Set-Cookie': 'hv_s=; Path=/Ctrl; Max-Age=0' } });
  }
  if (p === '/Ctrl') return html(inboxPage(env));

  if (p.startsWith('/Ctrl/media/')) return fetchMedia(env, decodeURIComponent(p.slice(12)));

  if (p === '/Ctrl/api/chats') {
    const f = url.searchParams.get('f') ?? 'needs';
    // "Needs reply": a person is handling the chat and the customer spoke last. Chats the bot answered on its own do not count.
    const needs = `status = 'open' AND mode = 'human' AND human_until > ${now()} AND last_dir = 'in'`;
    const where = f === 'leads' ? 'lead = 1' : f === 'all' ? '1 = 1' : needs;
    const rows = await env.DB.prepare(`SELECT phone, name, mode, human_until, lead, interest, source, status, unread, last_at, last_dir, last_text FROM contacts WHERE ${where} ORDER BY last_at DESC LIMIT 200`).all();
    const counts = await env.DB.prepare(`SELECT
      SUM(CASE WHEN status = 'open' AND mode = 'human' AND human_until > ?1 AND last_dir = 'in' THEN 1 ELSE 0 END) AS needs,
      SUM(lead) AS leads, COUNT(*) AS total FROM contacts`).bind(now()).first();
    return json({ rows: rows.results, counts, now: now() });
  }

  const m = /^\/Ctrl\/api\/chat\/(\d{6,16})(\/send|\/mode)?$/.exec(p);
  if (m) {
    const phone = m[1];
    const c = await getContact(env, phone);
    if (!c) return json({ error: 'No such chat' }, 404);
    if (!m[2]) {
      const msgs = await env.DB.prepare('SELECT id, dir, by, kind, body, media_id, status, created_at FROM messages WHERE phone = ? ORDER BY id DESC LIMIT 300').bind(phone).all();
      await env.DB.prepare('UPDATE contacts SET unread = 0 WHERE phone = ?').bind(phone).run();
      return json({ contact: c, messages: msgs.results.reverse(), now: now() });
    }
    if (req.method !== 'POST' || req.headers.get('x-hv') !== '1') return json({ error: 'Bad request' }, 400);
    const body = (await req.json().catch(() => ({}))) as { text?: string; mode?: string };
    if (m[2] === '/send') {
      const text = (body.text ?? '').trim();
      if (!text) return json({ error: 'Type a message first' }, 400);
      const last = await env.DB.prepare('SELECT last_in_at FROM contacts WHERE phone = ?').bind(phone).first<{ last_in_at: number }>();
      if (now() - (last?.last_in_at ?? 0) > 24 * 3600_000) {
        return json({ error: "WhatsApp only allows replies within 24 hours of the customer's last message. Ask them to message again, or call them." }, 409);
      }
      const r = await sendText(env, phone, text);
      await logMessage(env, phone, 'out', 'team', 'text', text, { wa_id: r.id, status: r.ok ? 'sent' : `failed: ${r.error}` });
      if (!r.ok) return json({ error: `Not sent: ${r.error}` }, 502);
      await patchContact(env, phone, { ...teamReplied(now()), unread: 0 });
      return json({ ok: true });
    }
    if (m[2] === '/mode') {
      if (body.mode === 'bot') await patchContact(env, phone, { mode: 'bot', human_until: 0, unknown_count: 0, unread: 0 });
      else if (body.mode === 'human') await patchContact(env, phone, { mode: 'human', handover_at: now(), human_until: now() + 24 * 3600_000, ack_sent: 1 });
      else if (body.mode === 'done') await patchContact(env, phone, { status: 'done', mode: 'bot', human_until: 0, unread: 0 });
      else if (body.mode === 'open') await patchContact(env, phone, { status: 'open' });
      else return json({ error: 'Unknown mode' }, 400);
      return json({ ok: true });
    }
  }

  if (p === '/Ctrl/api/links') {
    const rows = await env.DB.prepare("SELECT COALESCE(source, 'other') AS source, COUNT(*) AS n FROM contacts WHERE lead = 1 GROUP BY source ORDER BY n DESC").all();
    return json({ bot: env.BOT_NUMBER, sources: rows.results });
  }
  return json({ error: 'Not found' }, 404);
}
