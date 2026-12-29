// hovina.co.zw Worker: the website (static files) plus the WhatsApp bot webhook (/webhook) and the team inbox (/Ctrl).
import { finishTikTok, tiktokPage, type TikTokKind } from './tiktok.ts';
import { page, FONTS } from './layout.ts';
import { connectPage, connectionsBody, finishConnect, type Connection } from './connect.ts';
import { MANIFEST, SERVICE_WORKER, pushNewMessage, pushTo, type PushSub } from './push';
import type { Env, ExecutionContext } from './types.ts';
import type { Reply } from './logic.ts';
import { BOT_JOBS, stalePay, EXAMPLES, planOf, setupFee, startPay, INTAKE_NUDGE, intakeNudgeDue, NUDGE_AFTER, planNameOf, plansCarousel, PLANS, WEB_PLANS, aiDecision, decide, monthlyPaidDecision, startMonthlyPay, nudgeAlert, paidAlert, paidDecision, payFailedReplies, teamReplied, type Contact, type Decision, type Incoming } from './logic.ts';
import { askAi, type HistRow } from './ai.ts';
import { askBrain, brainDecision, brainTurn, chatTail, suggestReply } from './brain.ts';
import { catalogCsv } from './catalog.ts';
import { catalogBody, catSources, cents, gapi, productBody, type Product } from './catalogs.ts';
import { HELP, SOON, addMonth, harareDate, parseTeamCommand, planMonthly, planName, reminderDue, reminderText, subsList, type Sub } from './subs.ts';

/** The approved WhatsApp template that reminds a client about their monthly fee (has a "Pay now" quick reply). */
export const REMINDER_TEMPLATE = 'hovina_monthly_reminder';
import { fetchMedia, markRead, sendFile, sendReply, sendTemplate, sendText, validSignature } from './wa.ts';
import { KINDS, METHODS, clientPage, clientsPage, paymentsCsv, paymentsPage, subsPage, type ClientRow, type ClientStats, type Payment } from './clients.ts';
import { PERM_KEYS, can, checkPassword, clearCookie, currentUser, endSession, hashPassword, passwordProblem, permsOf, randomToken, recordFailure, startSession, tooManyAttempts, userCount, type AdminUser } from './auth.ts';
import { inboxPage } from './inbox.ts';
import { accountPage, dashboardPage, linksPage, loginPage, messagePage, setPasswordPage, teamPage } from './pages.ts';

const now = () => Date.now();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const owners = (env: Env) => (env.OWNER_PHONES || '').split(',').map((s) => s.replace(/\D/g, '')).filter(Boolean);
const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '').replace(/^0(7\d{8})$/, '263$1');
const base = (req: Request) => new URL(req.url).origin;

/** /connect: the page, and the place Facebook sends people back to with ?code=…&state=mode.ref.nonce */
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`hovina-connect:${s}`)))].map((x) => x.toString(16).padStart(2, '0')).join('');
async function connectUnlocked(req: Request, env: Env): Promise<boolean> {
  if (env.CONNECT_OPEN === '1') return true;   // the password is switched off for a while (wrangler var)
  if (!env.CONNECT_PASS) return false;
  const have = /(?:^|;\s*)hv_cp=([a-f0-9]{64})/.exec(req.headers.get('Cookie') ?? '')?.[1];
  return !!have && have === (await sha(env.CONNECT_PASS));
}
function lockPage(wrong: boolean, c: string, action = '/connect'): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Hovina</title>${FONTS}
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F3F0E8;color:#0A2A2F;font:400 16px/1.5 'DM Sans',system-ui,sans-serif;padding:20px;box-sizing:border-box}
form{width:100%;max-width:360px;background:#FBF9F4;border:1px solid rgba(10,42,47,.13);border-radius:20px;padding:26px 22px}
h1{font:800 26px 'Bricolage Grotesque';margin:0 0 6px}p{margin:0 0 16px;color:#5f6763;font-size:15px}
input{width:100%;box-sizing:border-box;border:1px solid rgba(10,42,47,.2);border-radius:12px;padding:13px 14px;font:inherit;margin-bottom:12px;background:#fff}
button{width:100%;border:0;border-radius:99px;padding:14px;font:700 16px 'DM Sans';background:#0A2A2F;color:#F3F0E8;cursor:pointer}
.err{color:#b3261e;font-weight:600;margin:-4px 0 12px}</style></head><body>
<form method="post" action="${action}${c ? `?c=${c}` : ''}"><h1>Hovina</h1><p>This page is private. Enter the password you were given.</p>
${wrong ? '<div class="err">That password is not right.</div>' : ''}
<input type="password" name="password" autocomplete="current-password" required autofocus aria-label="Password"><button type="submit">Continue</button></form></body></html>`;
}

/** /tiktok and /tiktok/account: the TikTok connect page (same password as /connect) and TikTok's return addresses. */
async function tiktokRoute(req: Request, env: Env, url: URL, p: string): Promise<Response> {
  const kind: TikTokKind = p === '/tiktok/account' ? 'account' : 'ads';
  const cookie = req.headers.get('Cookie') ?? '';
  if (req.method === 'POST') {
    const pass = String((await req.formData().catch(() => null))?.get('password') ?? '');
    if (!env.CONNECT_PASS || !sameOrigin(req) || pass !== env.CONNECT_PASS) return html(lockPage(true, '', '/tiktok'), 401, { 'Cache-Control': 'no-store' });
    return new Response(null, { status: 303, headers: { Location: '/tiktok', 'Set-Cookie': `hv_tp=${await sha(pass)}; Path=/tiktok; Max-Age=${30 * 86400}; Secure; HttpOnly; SameSite=Lax` } });
  }
  const have = /(?:^|;\s*)hv_tp=([a-f0-9]{64})/.exec(cookie)?.[1];
  if (!env.CONNECT_PASS || !have || have !== (await sha(env.CONNECT_PASS))) return html(lockPage(false, '', '/tiktok'), 401, { 'Cache-Control': 'no-store' });
  const cookieNonce = /(?:^|;\s*)hv_tn=([a-f0-9]{24})/.exec(cookie)?.[1] ?? '';
  const show = async (result?: { ok: boolean; text: string }) => {
    const nonce = cookieNonce || [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const rows = (await env.DB.prepare("SELECT name, updated_at FROM integrations WHERE name LIKE 'tiktok_%'").all<{ name: string; updated_at: number }>()).results ?? [];
    const at = (n: string) => rows.find((r) => r.name === n)?.updated_at ?? 0;
    const r = html(tiktokPage(env, url.origin, nonce, { ads: at('tiktok_ads'), account: at('tiktok_account') }, result));
    r.headers.set('Set-Cookie', `hv_tn=${nonce}; Path=/tiktok; Max-Age=3600; Secure; HttpOnly; SameSite=Lax`);
    r.headers.set('Cache-Control', 'no-store');
    return r;
  };
  const code = url.searchParams.get('auth_code') ?? url.searchParams.get('code');
  if (!code) return show(url.searchParams.has('error') ? { ok: false, text: 'TikTok login was not completed. Tap the button to try again.' } : undefined);
  const nonce = (url.searchParams.get('state') ?? '').split('.')[1] ?? '';
  if (!nonce || nonce !== cookieNonce) return show({ ok: false, text: 'That link has expired. Tap the button to start again.' });
  return show(await finishTikTok(env, kind, code, `${url.origin}${p}`));
}

async function connectRoute(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const origin = url.origin;
  const c0 = (url.searchParams.get('c') ?? '').replace(/\D/g, '').slice(0, 15);
  if (req.method === 'POST') {
    const pass = String((await req.formData().catch(() => null))?.get('password') ?? '');
    if (!env.CONNECT_PASS || !sameOrigin(req) || pass !== env.CONNECT_PASS) return html(lockPage(true, c0), 401, { 'Cache-Control': 'no-store' });
    return new Response(null, { status: 303, headers: { Location: `/connect${c0 ? `?c=${c0}` : ''}`, 'Set-Cookie': `hv_cp=${await sha(pass)}; Path=/connect; Max-Age=${30 * 86400}; Secure; HttpOnly; SameSite=Lax` } });
  }
  if (!(await connectUnlocked(req, env))) return html(lockPage(false, c0), 401, { 'Cache-Control': 'no-store' });
  const cookieNonce = /(?:^|;\s*)hv_cn=([a-f0-9]{24})/.exec(req.headers.get('Cookie') ?? '')?.[1] ?? '';
  const fresh = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const show = (ref: string, result?: { ok: boolean; text: string }) => {
    const nonce = cookieNonce || fresh();
    const r = html(connectPage(env, ref, { origin, nonce, result }));
    r.headers.set('Set-Cookie', `hv_cn=${nonce}; Path=/connect; Max-Age=3600; Secure; HttpOnly; SameSite=Lax`);
    r.headers.set('Cache-Control', 'no-store');
    return r;
  };
  const [mode = '', ref0 = '', nonce = ''] = (url.searchParams.get('state') ?? '').split('.');
  const ref = (url.searchParams.get('c') ?? (ref0 === '0' ? '' : ref0)).replace(/\D/g, '').slice(0, 15);
  if (url.searchParams.has('error') || url.searchParams.has('error_reason'))
    return show(ref, { ok: false, text: 'Facebook login was not completed. Tap the button to try again.' });
  const code = url.searchParams.get('code');
  if (!code) return show(ref);
  if (!nonce || nonce !== cookieNonce) return show(ref, { ok: false, text: 'That link has expired. Tap the button to start again.' });
  const r = await finishConnect(env, { code, ref, mode: mode === 'a' ? 'whatsapp_business_app_onboarding' : '', redirect_uri: `${origin}/connect` });
  if (r.ok) ctx.waitUntil(announceConnection(env, r).catch((e) => console.warn('connect alert', e)));
  return show(ref, r.ok
    ? { ok: true, text: `✅ Connected${r.number ? `: ${r.number}` : ''}. We'll message you on WhatsApp with the next steps. You can close this page.` }
    : { ok: false, text: r.error ?? 'Something went wrong. Please try again, or message us on WhatsApp.' });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (p === '/webhook') return await webhook(req, env, ctx);
      if (p === '/catalog.csv') return new Response(catalogCsv(), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
      if (p === '/Ctrl' || p.startsWith('/Ctrl/')) return await ctrl(req, env, url, p);
      if (p === '/connect') return await connectRoute(req, env, ctx, url);
      if (p === '/tiktok' || p === '/tiktok/account') return await tiktokRoute(req, env, url, p);
      if (p === '/connect/done' && req.method === 'POST') {
        if (!(await connectUnlocked(req, env))) return json({ ok: false, error: 'Locked' }, 403);
        if (!sameOrigin(req)) return json({ ok: false, error: 'Forbidden' }, 403);
        const r = await finishConnect(env, (await req.json().catch(() => ({}))) as never);
        if (r.ok) ctx.waitUntil(announceConnection(env, r).catch((e) => console.warn('connect alert', e)));
        return json(r.ok ? { ok: true, number: r.number } : { ok: false, error: r.error }, r.ok ? 200 : 400);
      }
    } catch (e) {
      console.error('error', p, e);
      return json({ error: 'Something went wrong' }, 500);
    }
    return env.ASSETS.fetch(req);
  },
  /** Every minute: settle EcoCash requests that were approved (or declined) on the customer's phone while they were not chatting. */
  async scheduled(_event: unknown, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(sweepPayments(env).catch((e) => console.error('payment sweep', e)));
    ctx.waitUntil(sweepSubscriptions(env).catch((e) => console.error('subscription sweep', e)));
    ctx.waitUntil(sweepIntakeNudges(env).catch((e) => console.error('intake nudge sweep', e)));
  },
};

// ---------- webhook ----------

interface WaMessage {
  from: string; id: string; timestamp: string; type: string;
  text?: { body: string };
  button?: { text: string; payload?: string };
  interactive?: { type: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string }; nfm_reply?: { response_json?: string } };
  image?: { id: string; caption?: string }; document?: { id: string; caption?: string; filename?: string };
  audio?: { id: string }; video?: { id: string; caption?: string }; sticker?: { id: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  order?: { catalog_id?: string; text?: string; product_items?: { product_retailer_id: string; quantity?: number }[] };
  referral?: { headline?: string; body?: string; source_url?: string; source_type?: string; source_id?: string; media_type?: string; ctwa_clid?: string };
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
      for (const ct of v.contacts ?? []) names[ct.wa_id] = cleanName(ct.profile?.name) ?? '';
      for (const m of (v.messages ?? []) as WaMessage[]) work.push(onMessage(env, req, m, names[m.from], ctx));
      for (const s of v.statuses ?? []) {
        work.push(env.DB.prepare('UPDATE messages SET status = ? WHERE wa_id = ?').bind(s.status === 'failed' ? `failed: ${s.errors?.[0]?.title ?? ''}` : s.status, s.id).run());
      }
    }
  }
  ctx.waitUntil(Promise.allSettled(work));
  return new Response('ok');
}

function describe(m: WaMessage): { kind: string; text: string; buttonId?: string; media?: string; flow?: { jobs?: string[]; other?: string }; order?: { ids: string[]; note?: string } } {
  switch (m.type) {
    case 'order': {
      const ids = (m.order?.product_items ?? []).map((i) => String(i.product_retailer_id));
      const names = ids.map((id) => planNameOf(id));
      return { kind: 'order', text: `🛒 Basket: ${names.join(', ') || 'empty'}${m.order?.text ? `\n${m.order.text}` : ''}`, order: { ids, note: m.order?.text } };
    }
    case 'text': return { kind: 'text', text: m.text?.body ?? '' };
    case 'button': return { kind: 'button', text: m.button?.text ?? '', buttonId: m.button?.payload };
    case 'interactive': {
      if (m.interactive?.type === 'nfm_reply') {
        // The tick-box form was sent: its answers come back as JSON.
        let flow: { jobs?: string[]; other?: string } = {};
        try { flow = JSON.parse(m.interactive.nfm_reply?.response_json ?? '{}'); } catch { /* keep empty */ }
        const jobs = Array.isArray(flow.jobs) ? flow.jobs.map(String) : [];
        const picked = jobs.map((id) => BOT_JOBS.find((j) => j.id === `want_${id}`)?.title ?? id);
        const other = flow.other ? String(flow.other).trim() : '';
        const text = ['📝 Form sent:', ...picked.map((t) => `✅ ${t}`), ...(other ? [`✍️ ${other.slice(0, 300)}`] : [])].join('\n');
        return { kind: 'button', text, flow: { jobs, other } };
      }
      const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
      return { kind: 'button', text: r?.title ?? '', buttonId: r?.id };
    }
    case 'image': return { kind: 'image', text: m.image?.caption ?? '', media: m.image?.id };
    case 'document': return { kind: 'document', text: [m.document?.filename || 'Document', m.document?.caption].filter(Boolean).join('\n'), media: m.document?.id };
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

/** WhatsApp names can be invisible filler characters (e.g. ㅤ) or decoration: keep a name only if it has real letters or digits. */
export function cleanName(raw?: string | null): string | null {
  const n = String(raw ?? '').replace(/[\u3164\u115F\u1160\u2800\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(n) ? n.slice(0, 60) : null;
}

const KIND_LABEL: Record<string, string> = { image: '📷 Photo', video: '🎥 Video', 'voice note': '🎤 Voice note', audio: '🎵 Audio', document: '📄', sticker: 'Sticker', order: '🛒', location: '📍 Location' };
const preview = (kind: string, body: string) => (kind === 'text' || kind === 'button' || kind === 'buttons' ? body : `${KIND_LABEL[kind] ?? `[${kind}]`}${body ? ' ' + body.split('\n')[0] : ''}`).slice(0, 160);

async function onMessage(env: Env, req: Request, m: WaMessage, name?: string, ctx?: ExecutionContext): Promise<void> {
  // Meta can deliver the same message twice: handle each once.
  const fresh = await env.DB.prepare('INSERT OR IGNORE INTO seen (wa_id, at) VALUES (?, ?)').bind(m.id, now()).run();
  if (!fresh.meta?.changes) return;
  const phone = m.from;
  const t = now();
  // The team's subscription commands ("live 0771234567", "paid ...", "stop ...", "subs"): answered here, kept out of the inbox.
  const teamCmd = m.type === 'text' ? parseTeamCommand(m.text?.body ?? '') : null;
  if (teamCmd && (await alertPhones(env)).includes(phone)) {
    await sendText(env, phone, await runTeamCommand(env, teamCmd, t, `WhatsApp +${phone}`)).catch(() => null);
    return;
  }
  // Team sign-in requests are not customer chats: answered here and kept out of the inbox.
  // Someone from the team asking for a sign-in link ("login"). The very first time (no accounts yet) the owner's number gets the setup link.
  if (m.type === 'text' && /^(login|log in|inbox|ctrl|admin)$/i.test((m.text?.body ?? '').trim())) {
    const member = await env.DB.prepare('SELECT id FROM admin_users WHERE phone = ? AND is_active = 1').bind(phone).first<{ id: number }>();
    const setup = !member && owners(env).includes(phone) && (await userCount(env)) === 0;
    if (member || setup) {
      const token = randomToken();
      await env.DB.prepare('INSERT INTO login_links (token, phone, expires_at) VALUES (?, ?, ?)').bind(token, phone, t + 15 * 60_000).run();
      const body = setup
        ? `🔐 Set up the Hovina admin (works once, for 15 minutes):\n${base(req)}/Ctrl/setup?t=${token}`
        : `🔐 Your Hovina admin sign-in link (works once, for 15 minutes):\n${base(req)}/Ctrl/wa?t=${token}`;
      const r = await sendText(env, phone, body);
      if (!r.ok) console.error('login link not sent', r.error);
      return;
    }
  }

  await env.DB.prepare('INSERT OR IGNORE INTO contacts (phone, name, created_at) VALUES (?, ?, ?)').bind(phone, name || null, t).run();
  await env.DB.prepare('UPDATE contacts SET name = ? WHERE phone = ?').bind(name || null, phone).run();
  // The first ad they came from, kept for their profile page (which ad, what it said, when).
  if (m.referral) {
    const r = m.referral;
    const ref = JSON.stringify({ id: r.source_id ?? null, type: r.source_type ?? null, headline: r.headline ?? null, body: (r.body ?? '').slice(0, 600) || null, url: r.source_url ?? null, media: r.media_type ?? null, at: t });
    await env.DB.prepare('UPDATE contacts SET ad_ref = ? WHERE phone = ? AND ad_ref IS NULL').bind(ref, phone).run();
  }
  const d = describe(m);
  await logMessage(env, phone, 'in', 'customer', d.kind, d.text, { media: d.media, wa_id: m.id });
  await markRead(env, m.id);

  const c = (await getContact(env, phone))!;
  if (c.blocked) return;                                  // blocked in the admin: logged in the inbox, but no bot reply and no alerts
  // A drop-down notification on the team's devices (web push), sent alongside the reply, never holding it up.
  const pushing = pushNewMessage(env, phone, c.name ?? null, preview(d.kind, d.text)).catch((e) => console.warn('push', e));
  if (ctx) ctx.waitUntil(pushing); else await pushing;
  // "Pay now" on the monthly reminder template: ask for the EcoCash number for this month's fee.
  if (d.kind === 'button' && /^pay now$/i.test(d.text.trim())) {
    const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE phone = ?').bind(phone).first<Sub>();
    if (sub) {
      const dm = startMonthlyPay(c, sub.plan, sub.monthly, t);
      await patchContact(env, phone, dm.patch as Record<string, unknown>);
      for (const r of dm.replies) await deliver(env, phone, r);
      return;
    }
  }
  const incoming: Incoming = { kind: d.kind, text: d.text, buttonId: d.buttonId, referral: m.referral ?? null, flow: d.flow ?? null, order: d.order ?? null };
  if (stalePay(c, incoming, t)) {
    const gone = { intake_step: null, intake_at: t };
    await patchContact(env, phone, gone);
    Object.assign(c, gone);
  }
  // An ordinary text message: the brain reads the whole chat and decides (cards, prices and payments still come from the code).
  let decision: Decision | null = null;
  if (brainTurn(c, incoming, t, env)) {
    const b = await askBrain(env, c, d.text, t, m.referral?.headline ?? null);
    if (b) decision = brainDecision(c, b.answer, t, b.seen, m.referral?.headline ?? null, d.text);
  }
  if (!decision) {
    decision = decide(c, incoming, t);
    // Nothing specific in the rules: let the AI understand it (small talk, Shona, other wording), within the caps.
    if (decision.askAi) decision = aiDecision(c, await askAi(env, c, d.text, t, !!decision.step), t, decision);
  }
  if (Object.keys(decision.patch).length) await patchContact(env, phone, decision.patch as Record<string, unknown>);
  for (const reply of decision.replies) await deliver(env, phone, reply);
  if (decision.charge) await startCharge(env, phone, c, decision.charge);
  if (decision.checkPay) await settlePayment(env, SITE, phone, 'customer');
  if (decision.alert) await alertTeam(env, req, phone, c, decision.alert, d, decision.summary);
}

/** Send one reply to a customer and log it in the inbox. */
async function deliver(env: Env, phone: string, reply: Reply, by = 'bot'): Promise<void> {
  const r = await sendReply(env, phone, reply);
  const shown = reply.type === 'text' ? reply.body : reply.type === 'video' ? `🎬 ${reply.caption}` : reply.type === 'carousel' ? `${reply.body}\n${reply.cards.map((c) => '🖼️ ' + c.body.split('\n').join(' · ')).join('\n')}` : reply.type === 'flow' ? `${reply.body}\n[📝 ${reply.cta}]` : `${reply.type === 'card' ? '🖼️ ' : ''}${reply.body}\n[${(reply.type === 'list' ? reply.rows : reply.buttons).map((b) => b.title).join(' | ')}]`;
  await logMessage(env, phone, 'out', by, reply.type === 'text' ? 'text' : 'buttons', shown, { wa_id: r.id, status: r.ok ? 'sent' : `failed: ${r.error}` });
}

// ---------- paying for a plan (EcoCash through Mejesi's Pesepay) ----------

const SITE = 'https://hovina.co.zw';
const PAY_EXPIRES = 15 * 60_000;     // a request nobody approved in 15 minutes is given up

/** Send the EcoCash request. Mejesi (service binding) talks to Pesepay, so no Pesepay keys are kept here. */
async function startCharge(env: Env, phone: string, c: Contact, charge: { phone: string; planId: string; amount: number }): Promise<void> {
  const planName = planNameOf(charge.planId);
  const t = now();
  const fail = async (why: string) => {
    console.error('EcoCash request not sent', why);
    await patchContact(env, phone, { intake_step: 'pay_number', pay_ref: null, pay_poll: null });
    for (const r of payFailedReplies({ ...c, pay_amount: charge.amount }, 'unavailable')) await deliver(env, phone, r);
    if (!env.MEJESI) await notifyOwners(env, phone, `⚠️ ${c.name ?? 'A customer'} (+${phone}) tried to pay ${charge.amount} for the ${planName} but payments are not connected (MEJESI binding missing).`);
  };
  if (!env.MEJESI) return fail('no MEJESI binding');
  try {
    const monthly = c.pay_kind === 'monthly';
    const r = await env.MEJESI.createPayment({ phone: charge.phone, amount: charge.amount, reason: `Hovina ${planName} ${monthly ? 'monthly fee' : 'setup'}`, reference: `hovina-${phone}-${charge.planId}-${Math.floor(t / 1000)}` });
    if (!r.ok || !r.reference) return fail(r.error ?? 'no reference');
    await patchContact(env, phone, { pay_ref: r.reference, pay_poll: r.pollUrl ?? null, pay_at: t });
    await env.DB.prepare('INSERT INTO payments (phone, plan, amount, ecocash, reference, status, created_at, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(phone, charge.planId, charge.amount, charge.phone, r.reference, 'pending', t, monthly ? 'monthly' : 'setup').run();
  } catch (e) {
    return fail(String(e));
  }
}

/** Look up the open payment of this chat and act on it: paid → thank them and tell the owner; declined/expired → ask again; still waiting → say so (only when the customer asked). */
async function settlePayment(env: Env, siteBase: string, phone: string, by: 'customer' | 'sweep'): Promise<void> {
  const c = await getContact(env, phone);
  if (!c || c.intake_step !== 'pay_wait') return;
  if (!c.pay_ref || !env.MEJESI) {
    if (by === 'customer') await deliver(env, phone, { type: 'text', body: 'One moment, the payment request is still being sent… ⏳' });
    return;
  }
  let status: 'paid' | 'failed' | 'pending';
  try { status = await env.MEJESI.checkPayment(c.pay_ref, c.pay_poll ?? undefined); } catch (e) { console.error('payment check', e); return; }
  const t = now();
  if (status === 'pending' && t - (c.pay_at ?? t) > PAY_EXPIRES) status = 'failed';
  if (status === 'pending') {
    if (by === 'customer') await deliver(env, phone, { type: 'text', body: `⏳ Still waiting for your approval. Check your phone for the EcoCash prompt and enter your PIN.\n\nNo prompt? Send a different EcoCash number.` });
    return;
  }
  // Only one caller (the customer's message or the minute sweep) may settle it.
  const claim = await env.DB.prepare(`UPDATE contacts SET intake_step = ? WHERE phone = ? AND intake_step = 'pay_wait' AND pay_ref = ?`).bind(status === 'paid' ? 'paid' : 'pay_number', phone, c.pay_ref).run();
  if (!claim.meta?.changes) return;
  await env.DB.prepare('UPDATE payments SET status = ?, settled_at = ? WHERE reference = ?').bind(status === 'paid' ? 'paid' : 'failed', t, c.pay_ref).run();
  if (status === 'paid' && c.pay_kind === 'monthly') {
    const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE phone = ?').bind(phone).first<Sub>();
    const until = sub ? addMonth(sub.paid_until) : addMonth(t);
    if (sub) await env.DB.prepare('UPDATE subscriptions SET paid_until = ?, reminded_soon = NULL, reminded_due = NULL, updated_at = ? WHERE phone = ?').bind(until, t, phone).run();
    else await env.DB.prepare('INSERT INTO subscriptions (phone, plan, monthly, live_at, paid_until, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(phone, c.pay_plan ?? 'custom', c.pay_amount ?? 0, t, until, t).run();
    const d = monthlyPaidDecision(c, t, harareDate(until));
    await patchContact(env, phone, d.patch as Record<string, unknown>);
    for (const r of d.replies) await deliver(env, phone, r);
    await notifyOwners(env, phone, `💵 *Monthly fee paid*: ${c.name ?? 'A client'} (+${phone}) paid $${c.pay_amount} for the ${planName(c.pay_plan ?? 'custom')} by EcoCash${c.pay_ref ? ` (ref ${c.pay_ref})` : ''}.\nNow paid until *${harareDate(until)}*.\n${siteBase}/Ctrl/clients/${phone}`);
  } else if (status === 'paid') {
    const d = paidDecision(c, t);
    await patchContact(env, phone, d.patch as Record<string, unknown>);
    for (const r of d.replies) await deliver(env, phone, r);
    await notifyOwners(env, phone, paidAlert(c, `${siteBase}/Ctrl/inbox?c=${phone}`));
  } else {
    for (const r of payFailedReplies(c, t - (c.pay_at ?? t) > PAY_EXPIRES ? 'expired' : 'failed')) await deliver(env, phone, r);
  }
}

async function sweepPayments(env: Env): Promise<void> {
  const rows = await env.DB.prepare(`SELECT phone FROM contacts WHERE intake_step = 'pay_wait' AND pay_ref IS NOT NULL LIMIT 25`).all<{ phone: string }>();
  for (const r of rows.results) await settlePayment(env, SITE, r.phone, 'sweep').catch((e) => console.error('settle', r.phone, e));
  // Tapped "Pay with EcoCash" an hour ago and nothing was paid: tell the team once, so the lead is not forgotten.
  const t = now();
  const idle = await env.DB.prepare(`SELECT phone FROM contacts WHERE intake_step IN ('pay_number','pay_wait') AND pay_plan IS NOT NULL AND pay_nudged IS NULL AND intake_at <= ? AND intake_at > ? LIMIT 25`).bind(t - NUDGE_AFTER, t - 48 * 3600_000).all<{ phone: string }>();
  for (const r of idle.results) {
    const claim = await env.DB.prepare(`UPDATE contacts SET pay_nudged = ? WHERE phone = ? AND pay_nudged IS NULL AND intake_step IN ('pay_number','pay_wait')`).bind(t, r.phone).run();
    if (!claim.meta?.changes) continue;
    const c = await getContact(env, r.phone);
    if (c) await notifyOwners(env, r.phone, nudgeAlert(c, `${SITE}/Ctrl/inbox?c=${r.phone}`));
  }
}

/** "Still there?": once, to people who sent BOT and never answered the business question (rules in intakeNudgeDue). */
async function sweepIntakeNudges(env: Env): Promise<void> {
  const t = now();
  const rows = await env.DB.prepare(`SELECT * FROM contacts WHERE intake_step = 'business' AND intake_nudged IS NULL AND intake_at <= ? AND intake_at > ? LIMIT 20`).bind(t - 3 * 3600_000, t - 24 * 3600_000).all<Contact>();
  for (const c of rows.results) {
    if (!intakeNudgeDue(c, t)) continue;
    const claim = await env.DB.prepare(`UPDATE contacts SET intake_nudged = ?, intake_at = ? WHERE phone = ? AND intake_nudged IS NULL AND intake_step = 'business'`).bind(t, t, c.phone).run();
    if (!claim.meta?.changes) continue;
    await deliver(env, c.phone, { type: 'text', body: INTAKE_NUDGE });
  }
}

// ---------- admin: clients, subscriptions, payments ----------

const SUB_JOIN = 'LEFT JOIN subscriptions s ON s.phone = c.phone';
const CLIENT_COLS = 'c.*, s.plan AS sub_plan, s.monthly AS sub_monthly, s.paid_until AS sub_until';
/** 2026-12-18 -> that day at 09:00 Harare. */
const dayAt9 = (d: string, fallback: number) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 7) : fallback; };
const amountOf = (v: string) => { const n = Number(String(v).replace(/[$,\s]/g, '')); return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null; };

async function clientsAdmin(req: Request, env: Env, url: URL, p: string, user: AdminUser, post: boolean): Promise<Response> {
  const t = now();
  if (p === '/Ctrl/subs') {
    const rows = await env.DB.prepare('SELECT s.*, c.name FROM subscriptions s LEFT JOIN contacts c ON c.phone = s.phone ORDER BY s.paid_until').all<Sub & { name: string | null; client_reminded_at: number | null }>();
    return html(subsPage(user, rows.results, t));
  }
  if (p === '/Ctrl/payments' || p === '/Ctrl/payments.csv') {
    const f = url.searchParams.get('f') ?? 'paid';
    const where = p.endsWith('.csv') ? '' : f === 'all' ? '' : f === 'manual' ? "WHERE p.method != 'pesepay'" : f === 'failed' ? "WHERE p.status != 'paid'" : "WHERE p.status = 'paid'";
    const rows = await env.DB.prepare(`SELECT p.*, c.name FROM payments p LEFT JOIN contacts c ON c.phone = p.phone ${where} ORDER BY COALESCE(p.settled_at, p.created_at) DESC LIMIT ${p.endsWith('.csv') ? 5000 : 300}`).all<Payment>();
    if (p.endsWith('.csv')) return new Response(paymentsCsv(rows.results), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="hovina-payments-${new Date(t).toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
    const d = new Date(t + 2 * 3600_000); const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 2 * 3600_000;
    const tot = await env.DB.prepare(`SELECT
      SUM(CASE WHEN COALESCE(settled_at, created_at) >= ?1 THEN amount ELSE 0 END) AS month,
      SUM(CASE WHEN COALESCE(settled_at, created_at) >= ?2 THEN amount ELSE 0 END) AS last30,
      SUM(amount) AS all_time, SUM(CASE WHEN kind = 'monthly' THEN amount ELSE 0 END) AS monthly FROM payments WHERE status = 'paid'`).bind(monthStart, t - 30 * 86400_000).first<{ month: number; last30: number; all_time: number; monthly: number }>();
    return html(paymentsPage(user, rows.results, { month: tot?.month ?? 0, last30: tot?.last30 ?? 0, all: tot?.all_time ?? 0, monthly: tot?.monthly ?? 0 }, { f }));
  }
  if (p === '/Ctrl/clients') {
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80), f = url.searchParams.get('f') ?? 'all';
    const like = `%${q.replace(/[%_]/g, '')}%`;
    const conds: Record<string, string> = {
      all: '1=1', leads: 'c.lead = 1 AND c.paid_at IS NULL AND s.phone IS NULL', paid: 'c.paid_at IS NOT NULL AND s.phone IS NULL',
      live: 's.phone IS NOT NULL', due: `s.paid_until <= ${t + SOON}`, blocked: 'c.blocked = 1',
    };
    const search = q ? ' AND (c.name LIKE ?1 OR c.phone LIKE ?1 OR c.intake_business LIKE ?1)' : '';
    const rows = await env.DB.prepare(`SELECT ${CLIENT_COLS} FROM contacts c ${SUB_JOIN} WHERE ${conds[f] ?? '1=1'}${search} ORDER BY c.last_at DESC LIMIT 200`).bind(...(q ? [like] : [])).all<ClientRow>();
    const cnt = await env.DB.prepare(`SELECT COUNT(*) AS all_n,
      SUM(CASE WHEN ${conds.leads} THEN 1 ELSE 0 END) AS leads, SUM(CASE WHEN ${conds.paid} THEN 1 ELSE 0 END) AS paid,
      SUM(CASE WHEN ${conds.live} THEN 1 ELSE 0 END) AS live, SUM(CASE WHEN ${conds.due} THEN 1 ELSE 0 END) AS due, SUM(CASE WHEN ${conds.blocked} THEN 1 ELSE 0 END) AS blocked
      FROM contacts c ${SUB_JOIN}${q ? ' WHERE 1=1' + search : ''}`).bind(...(q ? [like] : [])).first<Record<string, number>>();
    return html(clientsPage(user, rows.results, { q, f, now: t, counts: { all: cnt?.all_n ?? 0, leads: cnt?.leads ?? 0, paid: cnt?.paid ?? 0, live: cnt?.live ?? 0, due: cnt?.due ?? 0, blocked: cnt?.blocked ?? 0 } }));
  }
  const m = /^\/Ctrl\/clients\/(\d{8,15})(?:\/(edit|notes|block|unblock|erase|payment|sub\/start|sub\/paid|sub\/stop|sub\/remind))?$/.exec(p);
  if (!m) return redirect('/Ctrl/clients');
  const phone = m[1], action = m[2];
  const c = await env.DB.prepare(`SELECT ${CLIENT_COLS} FROM contacts c ${SUB_JOIN} WHERE c.phone = ?`).bind(phone).first<ClientRow>();
  if (!c) return back('/Ctrl/clients', undefined, 'That client is not in the list (maybe erased).');
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE phone = ?').bind(phone).first<Sub & { client_reminded_at: number | null }>();
  const here = `/Ctrl/clients/${phone}`;
  const who = c.name || `+${phone}`;
  if (!action) {
    const pays = await env.DB.prepare('SELECT * FROM payments WHERE phone = ? ORDER BY COALESCE(settled_at, created_at) DESC LIMIT 100').bind(phone).all<Payment>();
    const lastIn = (c as unknown as { last_in_at?: number }).last_in_at ?? 0;
    const stats = await env.DB.prepare(`SELECT
        SUM(CASE WHEN dir = 'in' THEN 1 ELSE 0 END) AS n_in,
        SUM(CASE WHEN dir = 'out' AND by IN ('bot', 'brain', 'system') THEN 1 ELSE 0 END) AS n_bot,
        SUM(CASE WHEN dir = 'out' AND by NOT IN ('bot', 'brain', 'system') THEN 1 ELSE 0 END) AS n_team,
        SUM(CASE WHEN dir = 'in' AND kind = 'voice note' THEN 1 ELSE 0 END) AS n_voice,
        SUM(CASE WHEN dir = 'in' AND kind IN ('image', 'document', 'video') THEN 1 ELSE 0 END) AS n_files,
        MIN(CASE WHEN dir = 'out' AND by NOT IN ('bot', 'brain', 'system') THEN created_at END) AS first_team_at,
        MAX(CASE WHEN dir = 'in' THEN created_at END) AS last_in_at,
        (SELECT body FROM messages WHERE phone = ?1 AND dir = 'in' ORDER BY id LIMIT 1) AS first_text
      FROM messages WHERE phone = ?1`).bind(phone).first<ClientStats>();
    return html(clientPage(user, c, sub, pays.results, { now: t, open24h: t - lastIn < 24 * 3600_000, template: REMINDER_TEMPLATE, stats: stats ?? undefined }));
  }
  if (!post) return redirect(here);
  const f = await form(req);
  const by = user.name || user.email;
  switch (action) {
    case 'edit':
      await env.DB.prepare('UPDATE contacts SET name = ?, intake_business = ? WHERE phone = ?').bind(f.get('name').trim().slice(0, 60) || null, f.get('business').trim().slice(0, 500) || null, phone).run();
      return back(here, 'Saved.');
    case 'notes':
      await env.DB.prepare('UPDATE contacts SET notes = ? WHERE phone = ?').bind(f.get('notes').slice(0, 5000) || null, phone).run();
      return back(here, 'Notes saved.');
    case 'block':
      await env.DB.prepare("UPDATE contacts SET blocked = 1, intake_step = NULL WHERE phone = ?").bind(phone).run();
      return back(here, `${who} is blocked. The bot will not answer them.`);
    case 'unblock':
      await env.DB.prepare('UPDATE contacts SET blocked = 0 WHERE phone = ?').bind(phone).run();
      return back(here, `${who} is unblocked.`);
    case 'erase':
      await env.DB.batch([
        env.DB.prepare('DELETE FROM messages WHERE phone = ?').bind(phone),
        env.DB.prepare('DELETE FROM subscriptions WHERE phone = ?').bind(phone),
        env.DB.prepare("UPDATE payments SET phone = 'erased', ecocash = NULL WHERE phone = ?").bind(phone),
        env.DB.prepare('DELETE FROM contacts WHERE phone = ?').bind(phone),
      ]);
      return back('/Ctrl/clients', `${who}'s data was erased. Their payment records stay, without the number.`);
    case 'sub/start': {
      const plan = f.get('plan') || 'custom';
      const monthly = amountOf(f.get('monthly')) ?? planMonthly(plan);
      if (monthly == null) return back(here, undefined, 'Enter the monthly fee for a custom plan.');
      const start = dayAt9(f.get('start'), t);
      const paidFirst = f.get('first') === 'paid';
      const until = paidFirst ? addMonth(start) : start;
      const stmts = [env.DB.prepare('INSERT INTO subscriptions (phone, plan, monthly, live_at, paid_until, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET plan = excluded.plan, monthly = excluded.monthly, live_at = excluded.live_at, paid_until = excluded.paid_until, reminded_soon = NULL, reminded_due = NULL, updated_at = excluded.updated_at').bind(phone, plan, monthly, start, until, t)];
      if (paidFirst) stmts.push(env.DB.prepare("INSERT INTO payments (phone, plan, amount, status, created_at, settled_at, kind, method, note, recorded_by) VALUES (?, ?, ?, 'paid', ?, ?, 'monthly', 'other', 'First month, recorded when the subscription was started', ?)").bind(phone, plan, monthly, t, t, by));
      await env.DB.batch(stmts);
      return back(here, `${who}'s ${planName(plan)} is live at $${monthly}/month. Paid until ${harareDate(until)}.`);
    }
    case 'sub/paid': {
      if (!sub) return back(here, undefined, 'Start their monthly subscription first.');
      const amount = amountOf(f.get('amount')) ?? sub.monthly;
      const method = METHODS[f.get('method')] && f.get('method') !== 'pesepay' ? f.get('method') : 'other';
      const until = await recordMonthly(env, phone, sub, { amount, method, note: f.get('note').slice(0, 300) || undefined, by, at: t });
      return back(here, `Recorded $${amount}. ${who} is now paid until ${harareDate(until)}.`);
    }
    case 'sub/stop':
      if (sub) await env.DB.prepare('DELETE FROM subscriptions WHERE phone = ?').bind(phone).run();
      return back(here, `${who}'s subscription is stopped.`);
    case 'sub/remind': {
      const to = url.searchParams.get('back') === 'subs' ? '/Ctrl/subs' : here;
      if (!sub) return back(to, undefined, 'They have no monthly subscription.');
      const first = (c.name ?? '').trim().split(/\s+/)[0] || 'there';
      const r = await sendTemplate(env, phone, REMINDER_TEMPLATE, [first, planName(sub.plan), String(sub.monthly), harareDate(sub.paid_until)]);
      if (!r.ok) return back(to, undefined, `Not sent: ${r.error ?? 'WhatsApp refused it'}. (The template must be approved and the WhatsApp account needs a payment method.)`);
      await env.DB.prepare('UPDATE subscriptions SET client_reminded_at = ? WHERE phone = ?').bind(t, phone).run();
      await logMessage(env, phone, 'out', 'team', 'text', `🔔 Payment reminder sent: ${planName(sub.plan)} $${sub.monthly}/month, paid until ${harareDate(sub.paid_until)} [Pay now | Talk to a consultant]`, { wa_id: r.id, status: 'sent' });
      return back(to, `Reminder sent to ${who}.`);
    }
    case 'payment': {
      const amount = amountOf(f.get('amount'));
      if (amount == null) return back(here, undefined, 'Enter the amount they paid.');
      const kind = KINDS[f.get('kind')] ? f.get('kind') : 'other';
      const method = METHODS[f.get('method')] && f.get('method') !== 'pesepay' ? f.get('method') : 'other';
      const plan = f.get('plan') || 'custom';
      const at = dayAt9(f.get('date'), t);
      const note = f.get('note').slice(0, 300) || null;
      const notify = f.get('notify') === '1';
      if (kind === 'monthly') {
        if (sub) {
          const until = await recordMonthly(env, phone, sub, { amount, method, note: note ?? undefined, by, at: t });
          if (notify) await deliver(env, phone, { type: 'text', body: `✅ Payment received: *$${amount}* for your ${planName(sub.plan)}. Thank you! 🎉\n\nYou're paid up until *${harareDate(until)}*.` });
          return back(here, `Recorded $${amount}. Paid until ${harareDate(until)}.`);
        }
        const until = addMonth(at);
        await env.DB.batch([
          env.DB.prepare('INSERT INTO subscriptions (phone, plan, monthly, live_at, paid_until, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(phone, plan, planMonthly(plan) ?? amount, at, until, t),
          env.DB.prepare("INSERT INTO payments (phone, plan, amount, status, created_at, settled_at, kind, method, note, recorded_by) VALUES (?, ?, ?, 'paid', ?, ?, 'monthly', ?, ?, ?)").bind(phone, plan, amount, at, at, method, note, by),
        ]);
        return back(here, `Recorded $${amount} and started their monthly subscription. Paid until ${harareDate(until)}.`);
      }
      await env.DB.prepare("INSERT INTO payments (phone, plan, amount, status, created_at, settled_at, kind, method, note, recorded_by) VALUES (?, ?, ?, 'paid', ?, ?, ?, ?, ?, ?)").bind(phone, plan, amount, at, at, kind, method, note, by).run();
      if (kind === 'setup') {
        // Activate them as if they had paid in the chat: marked paid, the team takes over (the build is done by hand).
        const contact = (await getContact(env, phone))!;
        const d = paidDecision({ ...contact, pay_plan: plan, pay_amount: amount }, t);
        await patchContact(env, phone, { ...(d.patch as Record<string, unknown>), pay_plan: plan, pay_amount: amount, intake_chosen: plan, lead: 1 });
        if (notify) for (const r of d.replies) await deliver(env, phone, r);
      }
      return back(here, `Recorded $${amount} (${METHODS[method]}).${notify ? ' They were sent the payment message.' : ''}`);
    }
  }
  return redirect(here);
}

// ---------- monthly subscriptions of live clients ----------

async function runTeamCommand(env: Env, c: NonNullable<ReturnType<typeof parseTeamCommand>>, t: number, by: string): Promise<string> {
  if (c.cmd === 'subs') {
    const rows = await env.DB.prepare('SELECT s.*, c.name FROM subscriptions s LEFT JOIN contacts c ON c.phone = s.phone ORDER BY s.paid_until LIMIT 30').all<Sub & { name: string | null }>();
    return subsList(rows.results, t);
  }
  const contact = await getContact(env, c.phone);
  const who = contact?.name ? `${contact.name} (+${c.phone})` : `+${c.phone}`;
  if (c.cmd === 'live') {
    const plan = c.plan ?? (c.monthly != null ? 'custom' : contact?.pay_plan ?? undefined);
    const monthly = c.monthly ?? planMonthly(plan);
    if (!plan || monthly == null) return `Which plan or amount for ${who}? For example: *live ${'0' + c.phone.slice(3)} sales* or *live ${'0' + c.phone.slice(3)} 25*\n\n${HELP}`;
    const until = addMonth(t);
    await env.DB.prepare('INSERT INTO subscriptions (phone, plan, monthly, live_at, paid_until, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET plan = excluded.plan, monthly = excluded.monthly, live_at = excluded.live_at, paid_until = excluded.paid_until, reminded_soon = NULL, reminded_due = NULL, updated_at = excluded.updated_at')
      .bind(c.phone, plan, monthly, t, until, t).run();
    return `✅ ${who} is live on the ${planName(plan)} ($${monthly}/month). First month paid until *${harareDate(until)}*. I'll remind you 3 days before and on the day.`;
  }
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE phone = ?').bind(c.phone).first<Sub>();
  if (!sub) return `${who} has no live subscription. Send *live ${'0' + c.phone.slice(3)}* first.\n\n${HELP}`;
  if (c.cmd === 'stop') {
    await env.DB.prepare('DELETE FROM subscriptions WHERE phone = ?').bind(c.phone).run();
    return `🛑 Stopped ${who}'s ${planName(sub.plan)} subscription. No more reminders for it.`;
  }
  const until = await recordMonthly(env, c.phone, sub, { amount: sub.monthly, method: 'other', note: 'Recorded by WhatsApp command', by, at: t });
  return `💵 Got it: ${who} paid for another month of the ${planName(sub.plan)}. Now paid until *${harareDate(until)}*.`;
}

/** A monthly fee paid outside the chat (cash, bank, EcoCash sent directly, or the WhatsApp "paid" command): add a month and keep the record. */
async function recordMonthly(env: Env, phone: string, sub: Sub, p: { amount: number; method: string; note?: string; by: string; at: number }): Promise<number> {
  const until = addMonth(sub.paid_until);
  await env.DB.batch([
    env.DB.prepare('UPDATE subscriptions SET paid_until = ?, reminded_soon = NULL, reminded_due = NULL, updated_at = ? WHERE phone = ?').bind(until, p.at, phone),
    env.DB.prepare("INSERT INTO payments (phone, plan, amount, status, created_at, settled_at, kind, method, note, recorded_by) VALUES (?, ?, ?, 'paid', ?, ?, 'monthly', ?, ?, ?)").bind(phone, sub.plan, p.amount, p.at, p.at, p.method, p.note ?? null, p.by),
  ]);
  return until;
}

/** Remind the team 3 days before a month runs out and on the day (each once per month). */
async function sweepSubscriptions(env: Env): Promise<void> {
  const t = now();
  const rows = await env.DB.prepare('SELECT s.*, c.name FROM subscriptions s LEFT JOIN contacts c ON c.phone = s.phone WHERE s.paid_until <= ? LIMIT 25').bind(t + 3 * 24 * 3600_000).all<Sub & { name: string | null }>();
  for (const s of rows.results) {
    const kind = reminderDue(s, t);
    if (!kind) continue;
    const col = kind === 'soon' ? 'reminded_soon' : 'reminded_due';
    const claim = await env.DB.prepare(`UPDATE subscriptions SET ${col} = ? WHERE phone = ? AND paid_until = ? AND (${col} IS NULL OR ${col} != ?)`).bind(s.paid_until, s.phone, s.paid_until, s.paid_until).run();
    if (!claim.meta?.changes) continue;
    await notifyOwners(env, s.phone, reminderText(s, kind, s.name, `${SITE}/Ctrl/inbox?c=${s.phone}`));
  }
}

/** A plain WhatsApp note to the owner/team (not the customer it is about). */
async function notifyOwners(env: Env, about: string, body: string): Promise<void> {
  for (const o of await alertPhones(env)) if (o !== about) await sendText(env, o, body).catch(() => null);
}

/** Tell the team on WhatsApp. New leads and handovers always; a customer waiting in a handled chat at most every 30 minutes. */
async function alertTeam(env: Env, req: Request, phone: string, c: Contact & { alert_at?: number }, why: string, d: { kind: string; text: string }, summary?: string): Promise<void> {
  const t = now();
  if (why === 'waiting' && t - (c.alert_at ?? 0) < 30 * 60_000) return;
  await env.DB.prepare('UPDATE contacts SET alert_at = ? WHERE phone = ?').bind(t, phone).run();
  const who = `${c.name ?? 'Someone'} (+${phone})`;
  const head = why === 'new lead' ? '🎯 New lead' : why === 'waiting' ? '💬 Waiting for a reply' : `🙋 ${why[0].toUpperCase()}${why.slice(1)}`;
  const body = summary?.startsWith('🧠')
    ? `${head}: ${who}\n“${preview(d.kind, d.text).slice(0, 160)}”\n${summary}\n\nReply: ${base(req)}/Ctrl/inbox?c=${phone}`
    : summary
    ? `${summary.replace(/^(🤖 Bot|🌐 Website) lead(: .*)?/, (_m: string, k: string) => why === 'plan chosen' ? `📦 Plan chosen: ${who}` : `🎯 New ${k.includes('Bot') ? 'bot' : 'website'} lead: ${who}`)}\n\nReply: ${base(req)}/Ctrl/inbox?c=${phone}`
    : `${head}: ${who}\n“${preview(d.kind, d.text).slice(0, 200)}”\n\nReply: ${base(req)}/Ctrl/inbox?c=${phone}`;
  for (const o of await alertPhones(env)) if (o !== phone) await sendText(env, o, body).catch(() => null);
}

/** A client finished /connect: tell the team on WhatsApp and with a drop-down notification. */
async function announceConnection(env: Env, r: { number?: string; name?: string; waba?: string }): Promise<void> {
  const body = `🔗 WhatsApp connected: ${r.name || 'a client'}${r.number ? ` (${r.number})` : ''}\nSee it in the admin: https://hovina.co.zw/Ctrl/connect`;
  for (const o of await alertPhones(env)) await sendText(env, o, body).catch(() => null);
  const subs = await env.DB.prepare("SELECT s.endpoint, s.p256dh, s.auth FROM push_subs s JOIN admin_users u ON u.id = s.user_id WHERE u.is_active = 1").all<PushSub>();
  if (subs.results.length) await pushTo(env, subs.results, { title: '🔗 WhatsApp connected', body: `${r.name || 'A client'}${r.number ? ` · ${r.number}` : ''}`, url: '/Ctrl/connect', tag: 'hovina-connect' });
}

/** Who gets WhatsApp alerts: active team members with a number who can use the inbox (the owner's number if nobody yet). */
async function alertPhones(env: Env): Promise<string[]> {
  const rows = await env.DB.prepare('SELECT * FROM admin_users WHERE is_active = 1 AND phone IS NOT NULL AND password_hash IS NOT NULL').all<AdminUser>();
  const list = rows.results.filter((u) => can(u, 'inbox')).map((u) => u.phone!).filter(Boolean);
  return list.length ? [...new Set(list)] : owners(env);
}


// ---------- admin (/Ctrl) ----------

const HTML_HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };
const html = (s: string, status = 200, extra: Record<string, string> = {}) => new Response(s, { status, headers: { ...HTML_HEADERS, ...extra } });
const redirect = (to: string, cookie?: string) => new Response(null, { status: 302, headers: cookie ? { Location: to, 'Set-Cookie': cookie } : { Location: to } });
const back = (to: string, ok?: string, err?: string) => redirect(`${to}${to.includes('?') ? '&' : '?'}${ok ? 'ok=' + encodeURIComponent(ok) : 'err=' + encodeURIComponent(err ?? '')}`);
const forbidden = () => back('/Ctrl', undefined, "You don't have access to that page. Ask the owner if you need it.");

/** Forms come from our own pages only (the cookie is SameSite=Lax too). */
function sameOrigin(req: Request): boolean {
  const o = req.headers.get('origin');
  return !o || o === new URL(req.url).origin;
}

async function form(req: Request): Promise<{ get: (k: string) => string; all: (k: string) => string[] }> {
  const f = await req.formData();
  return { get: (k) => String(f.get(k) ?? '').trim(), all: (k) => f.getAll(k).map(String) };
}

async function linkToken(env: Env, t: string): Promise<{ phone: string } | null> {
  if (!/^[0-9a-f]{48}$/.test(t)) return null;
  return env.DB.prepare('SELECT phone FROM login_links WHERE token = ? AND expires_at > ?').bind(t, now()).first<{ phone: string }>();
}

async function inviteUser(env: Env, t: string): Promise<AdminUser | null> {
  if (!/^[0-9a-f]{48}$/.test(t)) return null;
  return env.DB.prepare('SELECT * FROM admin_users WHERE invite_token = ? AND invite_expires > ? AND is_active = 1').bind(t, now()).first<AdminUser>();
}

async function newLink(env: Env, req: Request, userId: number): Promise<string> {
  const t = randomToken();
  await env.DB.prepare('UPDATE admin_users SET invite_token = ?, invite_expires = ? WHERE id = ?').bind(t, now() + 7 * 86400_000, userId).run();
  return `${base(req)}/Ctrl/join?t=${t}`;
}

async function ctrl(req: Request, env: Env, url: URL, p: string): Promise<Response> {
  const post = req.method === 'POST';
  if (post && !sameOrigin(req)) return html('Forbidden', 403);
  const ip = req.headers.get('cf-connecting-ip') ?? '';

  // ----- the browser's push helper and the app manifest (no secrets: served signed out) -----
  if (p === '/Ctrl/sw.js') return new Response(SERVICE_WORKER, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/Ctrl/' } });
  if (p === '/Ctrl/manifest.webmanifest') return new Response(MANIFEST, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } });

  // ----- signed-out pages -----
  if (p === '/Ctrl/login') {
    if (!post) {
      if (await currentUser(env, req)) return redirect('/Ctrl');
      return html(loginPage({ botNumber: env.BOT_NUMBER, ok: url.searchParams.get('ok') ?? undefined }));
    }
    const f = await form(req);
    const email = f.get('email').toLowerCase();
    const fail = (msg: string) => html(loginPage({ botNumber: env.BOT_NUMBER, error: msg, email }), 401);
    if (await tooManyAttempts(env, email, ip)) return fail('Too many tries. Wait 15 minutes, or sign in with WhatsApp.');
    const u = await env.DB.prepare('SELECT * FROM admin_users WHERE email = ?').bind(email).first<AdminUser>();
    const ok = u && u.is_active === 1 && (await checkPassword(f.get('password'), u.password_hash));
    if (!ok) {
      await recordFailure(env, email, ip);
      return fail(u && !u.is_active ? 'This account is switched off. Ask the owner.' : 'That email and password do not match.');
    }
    return redirect('/Ctrl', await startSession(env, req, u!.id));
  }

  // A one-time link from the bot ("login" on WhatsApp).
  if (p === '/Ctrl/wa') {
    const t = url.searchParams.get('t') ?? '';
    const row = await linkToken(env, t);
    const u = row && (await env.DB.prepare('SELECT * FROM admin_users WHERE phone = ? AND is_active = 1').bind(row.phone).first<AdminUser>());
    if (!u) return html(messagePage('Link expired', 'That sign-in link has expired or was already used.', env.BOT_NUMBER), 401);
    await env.DB.prepare('DELETE FROM login_links WHERE token = ?').bind(t).run();
    return redirect(u.password_hash ? '/Ctrl' : '/Ctrl/account?ok=' + encodeURIComponent('Signed in. Choose a password below.'), await startSession(env, req, u.id));
  }

  // First account (the owner), reached from the bot's setup link.
  if (p === '/Ctrl/setup') {
    const t = post ? (await req.clone().formData()).get('t')?.toString() ?? '' : url.searchParams.get('t') ?? '';
    const row = await linkToken(env, t);
    if (!row || (await userCount(env)) > 0) return html(messagePage('Link expired', 'This setup link has expired, or the admin is already set up.', env.BOT_NUMBER), 401);
    if (!post) return html(setPasswordPage({ kind: 'setup', token: t }));
    const f = await form(req);
    const name = f.get('name'), email = f.get('email').toLowerCase(), pw = f.get('password');
    const err = !name ? 'Enter your name.' : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? 'Enter a valid email.' : passwordProblem(pw) ?? (pw !== f.get('password2') ? 'The two passwords are different.' : null);
    if (err) return html(setPasswordPage({ kind: 'setup', token: t, name, email, error: err }), 400);
    const r = await env.DB.prepare("INSERT INTO admin_users (name, email, phone, password_hash, role, perms, created_at) VALUES (?, ?, ?, ?, 'owner', '[]', ?) RETURNING id")
      .bind(name, email, row.phone, await hashPassword(pw), now()).first<{ id: number }>();
    await env.DB.prepare('DELETE FROM login_links WHERE token = ?').bind(t).run();
    return redirect('/Ctrl?ok=' + encodeURIComponent('Welcome! Your owner account is ready.'), await startSession(env, req, r!.id));
  }

  // Accept an invite, or a password reset link from the owner.
  if (p === '/Ctrl/join') {
    const t = post ? (await req.clone().formData()).get('t')?.toString() ?? '' : url.searchParams.get('t') ?? '';
    const u = await inviteUser(env, t);
    if (!u) return html(messagePage('Link expired', 'This link has expired or was already used. Ask the owner for a new one.', env.BOT_NUMBER), 401);
    const kind = u.password_hash ? 'reset' : 'join';
    if (!post) return html(setPasswordPage({ kind, token: t, name: u.name, email: u.email }));
    const f = await form(req);
    const pw = f.get('password');
    const err = passwordProblem(pw) ?? (pw !== f.get('password2') ? 'The two passwords are different.' : null);
    if (err) return html(setPasswordPage({ kind, token: t, name: u.name, email: u.email, error: err }), 400);
    await env.DB.batch([
      env.DB.prepare('UPDATE admin_users SET password_hash = ?, invite_token = NULL, invite_expires = 0 WHERE id = ?').bind(await hashPassword(pw), u.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    ]);
    return redirect('/Ctrl?ok=' + encodeURIComponent(kind === 'join' ? `Welcome to the Hovina admin, ${u.name.split(' ')[0]}!` : 'Password saved.'), await startSession(env, req, u.id));
  }

  // ----- signed in -----
  const user = await currentUser(env, req);
  if (!user) return p.startsWith('/Ctrl/api') ? json({ error: 'Signed out' }, 401) : redirect('/Ctrl/login');
  if (p === '/Ctrl/logout') { await endSession(env, req); return redirect('/Ctrl/login?ok=' + encodeURIComponent('Signed out.'), clearCookie); }
  const need = (perm: string) => (can(user, perm) ? null : p.startsWith('/Ctrl/api') ? json({ error: 'No access' }, 403) : forbidden());

  if (p === '/Ctrl') {
    const t0 = now(), day = new Date(t0 + 2 * 3600_000); day.setUTCHours(0, 0, 0, 0);
    const [s1, s2] = await env.DB.batch([
      env.DB.prepare(`SELECT
        SUM(CASE WHEN status = 'open' AND mode = 'human' AND last_human_at < last_in_at THEN 1 ELSE 0 END) AS needs,
        SUM(CASE WHEN lead = 1 AND created_at > ?1 THEN 1 ELSE 0 END) AS leads7,
        SUM(CASE WHEN last_in_at >= ?2 THEN 1 ELSE 0 END) AS today,
        (SELECT COUNT(*) FROM admin_users WHERE is_active = 1) AS team FROM contacts`).bind(t0 - 7 * 86400_000, day.getTime() - 2 * 3600_000),
      env.DB.prepare('SELECT phone, name, last_text, last_at, lead FROM contacts ORDER BY last_at DESC LIMIT 5'),
    ]);
    const st = (s1.results[0] ?? {}) as Record<string, number>;
    let biz: { live: number; due: number; month: number } | undefined;
    if (can(user, 'clients')) {
      const ms = new Date(t0 + 2 * 3600_000); const monthStart = Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth(), 1) - 2 * 3600_000;
      const b = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM subscriptions) AS live, (SELECT COUNT(*) FROM subscriptions WHERE paid_until <= ?1) AS due, (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'paid' AND COALESCE(settled_at, created_at) >= ?2) AS month").bind(t0 + SOON, monthStart).first<{ live: number; due: number; month: number }>();
      biz = { live: b?.live ?? 0, due: b?.due ?? 0, month: b?.month ?? 0 };
    }
    return html(dashboardPage(user, { needs: st.needs ?? 0, leads7: st.leads7 ?? 0, chatsToday: st.today ?? 0, team: st.team ?? 0, recent: s2.results as never, canInbox: can(user, 'inbox'), canTeam: can(user, 'team'), biz }));
  }

  if (p === '/Ctrl/inbox') return need('inbox') ?? html(inboxPage(user));
  if (p.startsWith('/Ctrl/media/')) return need('inbox') ?? fetchMedia(env, decodeURIComponent(p.slice(12)));

  if (p === '/Ctrl/connect') {
    const no = need('clients'); if (no) return no;
    const rows = await env.DB.prepare('SELECT * FROM wa_connections ORDER BY created_at DESC').all<Connection>();
    return html(page({ user, title: 'Connected WhatsApp numbers', active: '/Ctrl/connect', intro: 'Clients who linked their own WhatsApp to Hovina through the connect page.', body: connectionsBody(rows.results, `${base(req)}/connect`) }));
  }
  if (p === '/Ctrl/catalog' || p.startsWith('/Ctrl/catalog/')) {
    const no = need('clients'); if (no) return no;
    const f = req.method === 'POST' ? await req.formData() : null;
    const get = (k: string) => String((f ? f.get(k) : url.searchParams.get(k)) ?? '').trim();
    const sources = await catSources(env);
    const src = sources.find((s) => s.key === get('src')) ?? sources[0];
    const here = (cat: string, ok?: string, err?: string) => back(`/Ctrl/catalog?src=${encodeURIComponent(src?.key ?? '')}${cat ? `&cat=${encodeURIComponent(cat)}` : ''}`, ok, err);
    if (f && src) {
      const cat = get('cat').replace(/\D/g, '');
      if (p === '/Ctrl/catalog/create') {
        const name = get('name').slice(0, 100);
        if (!name) return here(cat, undefined, 'Give the catalogue a name.');
        const c = await gapi(src.token, `${src.business}/owned_product_catalogs`, 'POST', { name });
        if (!c.ok) return here(cat, undefined, `Meta said: ${c.error}`);
        // A WhatsApp account can show one catalogue: link the new one only when none is linked yet.
        const linked = src.waba ? await gapi(src.token, `${src.waba}/product_catalogs?fields=id,name`) : { ok: false, data: {} };
        const has = (linked.data?.data ?? [])[0] as { name?: string } | undefined;
        if (has) return here(c.data.id, `Catalogue “${name}” created. Their WhatsApp already shows “${has.name}” (one per number), so this one is not linked to WhatsApp.`);
        const l = src.waba ? await gapi(src.token, `${src.waba}/product_catalogs`, 'POST', { catalog_id: c.data.id }) : { ok: true };
        return here(c.data.id, l.ok ? `Catalogue “${name}” created and linked to WhatsApp.` : `Catalogue created. Linking it to WhatsApp failed: ${(l as { error?: string }).error}`);
      }
      if (p === '/Ctrl/catalog/add') {
        const price = cents(get('price')), name = get('name'), image_url = get('image_url');
        if (!cat || !name || price == null || !/^https:\/\//.test(image_url)) return here(cat, undefined, 'Enter a name, a price like 15.00 and a photo link starting with https://');
        const r = await gapi(src.token, `${cat}/products`, 'POST', productBody({ name, price, image_url, description: get('description'), link: get('link') }));
        return r.ok ? here(cat, `${name} added.`) : here(cat, undefined, `Meta said: ${r.error}`);
      }
      if (p === '/Ctrl/catalog/delete') {
        const id = get('id').replace(/\D/g, '');
        const r = id ? await gapi(src.token, id, 'DELETE') : { ok: false, error: 'No product' };
        return r.ok ? here(cat, 'Removed.') : here(cat, undefined, `Meta said: ${(r as { error?: string }).error}`);
      }
    }
    let error: string | undefined;
    const cl = src ? await gapi(src.token, `${src.business}/owned_product_catalogs?fields=id,name,product_count&limit=50`) : { ok: true, data: { data: [] } };
    if (!cl.ok) error = cl.error;
    const onWa = src?.waba ? ((await gapi(src.token, `${src.waba}/product_catalogs?fields=id`)).data?.data ?? []).map((x: { id: string }) => x.id) : [];
    const catalogs = ((cl.data?.data ?? []) as { id: string; name: string; product_count?: number }[]).map((c) => ({ ...c, name: onWa.includes(c.id) ? `🟢 ${c.name} (on WhatsApp)` : c.name }));
    const cat = get('cat').replace(/\D/g, '') || catalogs[0]?.id || '';
    let products: Product[] = [];
    if (src && cat) {
      const pr = await gapi(src.token, `${cat}/products?fields=id,name,price,image_url,retailer_id,availability&limit=100`);
      if (pr.ok) products = pr.data?.data ?? []; else error = pr.error;
    }
    return html(page({ user, title: 'Catalogues', active: '/Ctrl/catalog', intro: 'The WhatsApp product catalogues of Hovina and of clients who connected their number. Products added here show in their WhatsApp shop.', body: catalogBody({ sources, src, catalogs, cat, products, error }) }));
  }
  if (p === '/Ctrl/links') {
    const no = need('ad_links'); if (no) return no;
    const rows = await env.DB.prepare("SELECT COALESCE(source, 'other') AS source, COUNT(*) AS n FROM contacts WHERE lead = 1 GROUP BY source ORDER BY n DESC").all<{ source: string; n: number }>();
    return html(linksPage(user, env.BOT_NUMBER, rows.results));
  }

  // ----- team -----
  if (p === '/Ctrl/team' || p.startsWith('/Ctrl/team/')) {
    const no = need('team'); if (no) return no;
    if (p === '/Ctrl/team' && !post) {
      const all = await env.DB.prepare("SELECT * FROM admin_users ORDER BY role = 'owner' DESC, is_active DESC, name").all<AdminUser>();
      const nl = url.searchParams.get('link');
      let newLinkInfo;
      if (nl) {
        const m = all.results.find((x) => x.id === Number(url.searchParams.get('id')));
        if (m && m.invite_token && m.invite_expires > now() && nl === m.invite_token) newLinkInfo = { name: m.name, phone: m.phone, url: `${base(req)}/Ctrl/join?t=${m.invite_token}`, kind: (m.password_hash ? 'reset' : 'invite') as 'reset' | 'invite' };
      }
      return html(teamPage(user, all.results, { newLink: newLinkInfo, editId: Number(url.searchParams.get('edit')) || undefined }));
    }
    if (!post) return redirect('/Ctrl/team');
    const f = await form(req);
    const perms = JSON.stringify(f.all('perm').filter((k) => PERM_KEYS.includes(k)));
    if (p === '/Ctrl/team/add') {
      const name = f.get('name'), email = f.get('email').toLowerCase(), phone = digits(f.get('phone')) || null;
      if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return back('/Ctrl/team', undefined, 'Enter a name and a valid email.');
      if (phone && !/^\d{9,15}$/.test(phone)) return back('/Ctrl/team', undefined, 'That WhatsApp number does not look right. Include the country code, e.g. 263 77 123 4567.');
      if (await env.DB.prepare('SELECT 1 FROM admin_users WHERE email = ?').bind(email).first()) return back('/Ctrl/team', undefined, 'Someone on the team already uses that email.');
      const r = await env.DB.prepare('INSERT INTO admin_users (name, email, phone, role, perms, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(name, email, phone, 'member', perms, user.id, now()).first<{ id: number }>();
      const link = await newLink(env, req, r!.id);
      return redirect(`/Ctrl/team?id=${r!.id}&link=${new URL(link).searchParams.get('t')}&ok=${encodeURIComponent(`${name} added. Send them the link below.`)}`);
    }
    const m = /^\/Ctrl\/team\/(\d+)\/(edit|link|off|on|remove)$/.exec(p);
    if (!m) return redirect('/Ctrl/team');
    const target = await env.DB.prepare('SELECT * FROM admin_users WHERE id = ?').bind(Number(m[1])).first<AdminUser>();
    if (!target) return back('/Ctrl/team', undefined, 'That person is not on the team any more.');
    if (target.role === 'owner') return back('/Ctrl/team', undefined, "The owner's account can't be changed here.");
    if (target.id === user.id && m[2] !== 'edit' && m[2] !== 'link') return back('/Ctrl/team', undefined, "You can't do that to your own account.");
    switch (m[2]) {
      case 'edit': {
        const phone = digits(f.get('phone')) || null;
        if (phone && !/^\d{9,15}$/.test(phone)) return back(`/Ctrl/team?edit=${target.id}`, undefined, 'That WhatsApp number does not look right.');
        // Someone who manages the team can't take the Team permission away from themselves.
        const keep = target.id === user.id && !JSON.parse(perms).includes('team') ? JSON.stringify([...JSON.parse(perms), 'team']) : perms;
        await env.DB.prepare('UPDATE admin_users SET name = ?, phone = ?, perms = ? WHERE id = ?').bind(f.get('name') || target.name, phone, keep, target.id).run();
        return back('/Ctrl/team', `Saved. ${target.name.split(' ')[0]} can now: ${permsOf({ ...target, perms: keep }).length ? permsOf({ ...target, perms: keep }).join(', ').replace(/_/g, ' ') : 'nothing yet'}.`);
      }
      case 'link': {
        const link = await newLink(env, req, target.id);
        return redirect(`/Ctrl/team?id=${target.id}&link=${new URL(link).searchParams.get('t')}&ok=${encodeURIComponent('New link made. Any older link stops working.')}`);
      }
      case 'off':
        await env.DB.batch([env.DB.prepare('UPDATE admin_users SET is_active = 0 WHERE id = ?').bind(target.id), env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target.id)]);
        return back('/Ctrl/team', `${target.name} is switched off and signed out.`);
      case 'on':
        await env.DB.prepare('UPDATE admin_users SET is_active = 1 WHERE id = ?').bind(target.id).run();
        return back('/Ctrl/team', `${target.name} is switched back on.`);
      case 'remove':
        await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target.id), env.DB.prepare('DELETE FROM admin_users WHERE id = ?').bind(target.id)]);
        return back('/Ctrl/team', `${target.name} was removed from the team.`);
    }
  }

  // ----- clients, subscriptions, payments -----
  if (p === '/Ctrl/clients' || p.startsWith('/Ctrl/clients/') || p === '/Ctrl/subs' || p === '/Ctrl/payments' || p === '/Ctrl/payments.csv') {
    const no = need('clients'); if (no) return no;
    return await clientsAdmin(req, env, url, p, user, post);
  }

  // ----- my account -----
  if (p === '/Ctrl/account') {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND expires_at > ?').bind(user.id, now()).first<{ n: number }>();
    return html(accountPage(user, n?.n ?? 1));
  }
  if (p.startsWith('/Ctrl/account/') && post) {
    const f = await form(req);
    if (p === '/Ctrl/account/profile') {
      const phone = digits(f.get('phone')) || null;
      if (phone && !/^\d{9,15}$/.test(phone)) return back('/Ctrl/account', undefined, 'That WhatsApp number does not look right. Include the country code.');
      if (phone && (await env.DB.prepare('SELECT 1 FROM admin_users WHERE phone = ? AND id != ?').bind(phone, user.id).first())) return back('/Ctrl/account', undefined, 'Another team member already uses that number.');
      let email = user.email;
      if (user.role === 'owner' && f.get('email')) {
        email = f.get('email').toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return back('/Ctrl/account', undefined, 'Enter a valid email.');
        if (await env.DB.prepare('SELECT 1 FROM admin_users WHERE email = ? AND id != ?').bind(email, user.id).first()) return back('/Ctrl/account', undefined, 'Someone on the team already uses that email.');
      }
      await env.DB.prepare('UPDATE admin_users SET name = ?, phone = ?, email = ? WHERE id = ?').bind(f.get('name') || user.name, phone, email, user.id).run();
      return back('/Ctrl/account', 'Profile saved.');
    }
    if (p === '/Ctrl/account/password') {
      const pw = f.get('password');
      // Signed in with a WhatsApp link and no password yet / forgotten: the current password may be left empty
      // only right after a WhatsApp sign-in (a session that is less than 15 minutes old).
      const fresh = await env.DB.prepare('SELECT created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').bind(user.id).first<{ created_at: number }>();
      const skip = !f.get('current') && (!user.password_hash || now() - (fresh?.created_at ?? 0) < 15 * 60_000);
      if (!skip && !(await checkPassword(f.get('current'), user.password_hash))) return back('/Ctrl/account', undefined, 'Your current password is not right.');
      const err = passwordProblem(pw) ?? (pw !== f.get('password2') ? 'The two new passwords are different.' : null);
      if (err) return back('/Ctrl/account', undefined, err);
      await env.DB.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').bind(await hashPassword(pw), user.id).run();
      return back('/Ctrl/account', 'Password changed.');
    }
    if (p === '/Ctrl/account/signout-others') {
      await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').bind(user.id, (req.headers.get('cookie') ?? '').match(/hv_admin=([0-9a-f]+)/)?.[1] ?? '').run();
      return back('/Ctrl/account', 'Signed out on every other device.');
    }
  }

  // ----- inbox API -----
  if (p === '/Ctrl/api/counts') {
    if (!can(user, 'inbox')) return json({ needs: 0 });
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM contacts WHERE status = 'open' AND mode = 'human' AND last_human_at < last_in_at").first<{ n: number }>();
    const due = can(user, 'clients') ? await env.DB.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE paid_until <= ?').bind(now() + SOON).first<{ n: number }>() : null;
    return json({ needs: r?.n ?? 0, due: due?.n ?? 0 });
  }
  if (p === '/Ctrl/api/push' && !post) return json({ key: env.VAPID_PUBLIC_KEY ?? null });
  if (p === '/Ctrl/api/push' && post) {
    const no = need('inbox'); if (no) return no;
    const b = (await req.json().catch(() => ({}))) as { action?: string; endpoint?: string; keys?: { p256dh?: string; auth?: string }; device?: string };
    const ep = String(b.endpoint ?? '');
    if (!/^https:\/\/[^\s]+$/.test(ep) || ep.length > 1000) return json({ error: 'Bad subscription' }, 400);
    if (b.action === 'off') {
      await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(ep, user.id).run();
      return json({ ok: true });
    }
    if (b.action === 'test') {
      const rows = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(ep, user.id).all<PushSub>();
      if (!rows.results.length) return json({ error: 'Not turned on on this device' }, 404);
      return json(await pushTo(env, rows.results, { title: 'Hovina', body: 'Notifications are on ✅ New messages will show up like this.', url: '/Ctrl/inbox', tag: 'hovina-test' }));
    }
    const k = b.keys ?? {};
    if (!k.p256dh || !k.auth || k.p256dh.length > 200 || k.auth.length > 100) return json({ error: 'Bad subscription' }, 400);
    await env.DB.prepare('INSERT INTO push_subs (endpoint, user_id, p256dh, auth, device, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device')
      .bind(ep, user.id, k.p256dh, k.auth, String(b.device ?? '').slice(0, 120) || null, now()).run();
    return json({ ok: true });
  }
  if (p.startsWith('/Ctrl/api/')) {
    const no = need('inbox'); if (no) return no;
    return inboxApi(req, env, url, p);
  }
  return redirect('/Ctrl');
}

async function inboxApi(req: Request, env: Env, url: URL, p: string): Promise<Response> {
  if (p === '/Ctrl/api/chats') {
    const f = url.searchParams.get('f') ?? 'needs';
    // "Needs reply": handed to the team, and nobody from the team has answered the customer's latest message yet.
    const needs = `status = 'open' AND mode = 'human' AND last_human_at < last_in_at`;
    // The inbox tabs: All, Unread, Waiting ("needs"), Live (inside WhatsApp's 24-hour window), Leads, Done.
    const live = `last_in_at > ${now() - 24 * 3600_000}`;
    const WHERE: Record<string, string> = { all: '1 = 1', unread: 'unread > 0', needs, live, leads: 'lead = 1', done: "status = 'done'" };
    const where = WHERE[f] ?? needs;
    const rows = await env.DB.prepare(`SELECT phone, name, mode, human_until, lead, interest, source, status, unread, last_at, last_dir, last_text, pinned_at, last_in_at, last_human_at FROM contacts WHERE ${where} ORDER BY (pinned_at IS NULL), pinned_at DESC, last_at DESC LIMIT 200`).all();
    const counts = await env.DB.prepare(`SELECT
      SUM(CASE WHEN ${needs} THEN 1 ELSE 0 END) AS needs,
      SUM(CASE WHEN unread > 0 THEN 1 ELSE 0 END) AS unread,
      SUM(CASE WHEN ${live} THEN 1 ELSE 0 END) AS live,
      SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done,
      SUM(lead) AS leads, COUNT(*) AS total FROM contacts`).first();
    return json({ rows: rows.results, counts, now: now() });
  }
  const m = /^\/Ctrl\/api\/chat\/(\d{6,16})(\/send|\/mode|\/file|\/plans|\/demo|\/pay|\/remove|\/suggest)?$/.exec(p);
  if (!m) return json({ error: 'Not found' }, 404);
  const phone = m[1];
  const c = await getContact(env, phone);
  if (!c) return json({ error: 'No such chat' }, 404);
  if (!m[2]) {
    const msgs = await env.DB.prepare('SELECT id, dir, by, kind, body, media_id, status, created_at FROM messages WHERE phone = ? ORDER BY id DESC LIMIT 300').bind(phone).all();
    await env.DB.prepare('UPDATE contacts SET unread = 0 WHERE phone = ?').bind(phone).run();
    return json({ contact: c, messages: msgs.results.reverse(), now: now() });
  }
  if (req.method !== 'POST' || req.headers.get('x-hv') !== '1') return json({ error: 'Bad request' }, 400);
  if (m[2] === '/file') {
    const fd = await req.formData().catch(() => null);
    const file = fd?.get('file');
    if (!file || typeof file === 'string') return json({ error: 'Choose a file first' }, 400);
    const last = await env.DB.prepare('SELECT last_in_at FROM contacts WHERE phone = ?').bind(phone).first<{ last_in_at: number }>();
    if (now() - (last?.last_in_at ?? 0) > 24 * 3600_000) return json({ error: "WhatsApp only allows replies within 24 hours of the customer's last message." }, 409);
    const caption = String(fd!.get('caption') ?? '').trim();
    const r = await sendFile(env, phone, file as File, caption);
    if (!r.ok && !r.mediaId) return json({ error: r.error }, 400);
    const kind = r.kind === 'audio' ? 'audio' : r.kind ?? 'document';
    const body = kind === 'document' ? [(file as File).name || 'Document', caption].filter(Boolean).join('\n') : caption;
    await logMessage(env, phone, 'out', 'team', kind, body, { media: r.mediaId, wa_id: r.id, status: r.ok ? 'sent' : `failed: ${r.error}` });
    if (!r.ok) return json({ error: `Not sent: ${r.error}` }, 502);
    await patchContact(env, phone, { ...teamReplied(now()), unread: 0 });
    return json({ ok: true });
  }
  const body = (await req.json().catch(() => ({}))) as { text?: string; mode?: string; kind?: string; keep?: boolean; plan?: string; id?: number; ai?: string };
  if (m[2] === '/remove') {
    // Removes one message from our inbox (and from what the bot reads back). WhatsApp has no "delete for everyone" for businesses, so the customer keeps it.
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'Which message?' }, 400);
    const r = await env.DB.prepare('DELETE FROM messages WHERE id = ? AND phone = ?').bind(id, phone).run();
    if (!r.meta?.changes) return json({ error: 'That message is already gone' }, 404);
    const last = await env.DB.prepare('SELECT dir, kind, body FROM messages WHERE phone = ? ORDER BY id DESC LIMIT 1').bind(phone).first<{ dir: string; kind: string; body: string }>();
    await env.DB.prepare('UPDATE contacts SET last_text = ?, last_dir = ? WHERE phone = ?').bind(last ? preview(last.kind, last.body ?? '') : '', last?.dir ?? null, phone).run();
    return json({ ok: true });
  }
  if (m[2] === '/plans') {
    // The "send plans" buttons in the chat: the swipeable cards of the bot plans or of the website packages, sent as the team.
    const lastIn = await env.DB.prepare('SELECT last_in_at FROM contacts WHERE phone = ?').bind(phone).first<{ last_in_at: number }>();
    if (now() - (lastIn?.last_in_at ?? 0) > 24 * 3600_000) return json({ error: "WhatsApp only allows replies within 24 hours of the customer's last message." }, 409);
    const web = body.kind === 'web';
    await deliver(env, phone, { type: 'text', body: web ? 'Here are our website packages 👇' : 'Here are our bot plans 👇' }, 'team');
    await deliver(env, phone, plansCarousel(web), 'team');
    // The bot takes the chat back and keeps their place in the plans (unless the team keeps the chat: the cards' "Pay with EcoCash" still works then).
    if (body.keep) {
      await patchContact(env, phone, { ...teamReplied(now()), lead: 1, interest: c.interest && c.interest !== 'other' ? c.interest : web ? 'website' : 'bot', source: c.source ?? `chat: ${web ? 'website' : 'bot'}`, unread: 0 });
      return json({ ok: true });
    }
    await patchContact(env, phone, { mode: 'bot', human_until: 0, last_human_at: now(), intake_step: web ? 'web_plans' : 'plans', intake_at: now(), lead: 1, interest: c.interest && c.interest !== 'other' ? c.interest : web ? 'website' : 'bot', source: c.source ?? `chat: ${web ? 'website' : 'bot'}`, unread: 0 });
    return json({ ok: true });
  }
  if (m[2] === '/suggest') {
    const reply = await suggestReply(env, c, now());
    return reply ? json({ reply }) : json({ error: 'No suggestion right now, try again in a moment.' }, 503);
  }
  if (m[2] === '/demo' || m[2] === '/pay') {
    const lastIn = await env.DB.prepare('SELECT last_in_at FROM contacts WHERE phone = ?').bind(phone).first<{ last_in_at: number }>();
    if (now() - (lastIn?.last_in_at ?? 0) > 24 * 3600_000) return json({ error: "WhatsApp only allows replies within 24 hours of the customer's last message." }, 409);
    const p = planOf(body.plan);
    if (m[2] === '/demo') {
      // A demo video, sent as a real video in their chat (the same one the bot sends).
      const ex = p ? EXAMPLES[p.id as keyof typeof EXAMPLES] : undefined;
      if (!ex) return json({ error: 'No demo video for that plan' }, 400);
      await deliver(env, phone, { type: 'video', link: `https://hovina.co.zw/bot-plans/${ex.file}`, caption: ex.caption }, 'team');
      await patchContact(env, phone, { ...teamReplied(now()), unread: 0 });
      return json({ ok: true });
    }
    // "Ask to pay": the setup-fee message for the plan, then the bot takes the chat to collect their EcoCash number and the payment.
    const fee = p ? setupFee(p) : null;
    if (!p || fee == null) return json({ error: 'That plan has no fixed price. Quote it in the chat instead.' }, 400);
    const d = startPay(c, now(), p, fee);
    for (const r of d.replies) await deliver(env, phone, r, 'team');
    await patchContact(env, phone, { ...d.patch, mode: 'bot', human_until: 0, last_human_at: now(), lead: 1, unread: 0 });
    return json({ ok: true });
  }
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
    const aiSaid = (body.ai ?? '').trim();
    if (aiSaid && aiSaid !== text) {   // the team sent its own words instead of the AI suggestion: keep it as a lesson
      const h = await env.DB.prepare('SELECT dir, by, kind, body, created_at FROM messages WHERE phone = ? ORDER BY id DESC LIMIT 7').bind(phone).all<HistRow>();
      const rows = h.results.reverse(); rows.pop();   // drop the message just sent
      await env.DB.prepare('INSERT INTO reply_lessons (phone, context, suggested, sent, created_at) VALUES (?, ?, ?, ?, ?)').bind(phone, chatTail(rows), aiSaid.slice(0, 2000), text.slice(0, 2000), now()).run().catch((e) => console.error('lesson', e));
    }
    return json({ ok: true });
  }
  if (body.mode === 'bot') await patchContact(env, phone, { mode: 'bot', human_until: 0, unread: 0 });
  else if (body.mode === 'human') await patchContact(env, phone, { mode: 'human', handover_at: now(), human_until: now() + 24 * 3600_000, ack_sent: 1, last_human_at: now() });
  else if (body.mode === 'done') await patchContact(env, phone, { status: 'done', mode: 'bot', human_until: 0, unread: 0 });
  else if (body.mode === 'open') await patchContact(env, phone, { status: 'open' });
  else if (body.mode === 'pin') await patchContact(env, phone, { pinned_at: now() });
  else if (body.mode === 'unpin') await patchContact(env, phone, { pinned_at: null });
  else return json({ error: 'Unknown mode' }, 400);
  return json({ ok: true });
}
