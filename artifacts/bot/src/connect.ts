// "Connect your WhatsApp": Meta's Embedded Signup at hovina.co.zw/connect.
// A client logs in with their own Facebook, and Meta's pop-up creates (or picks) their own business and
// WhatsApp Business account, verifies their number with a code, and shares it with Hovina's app.
// The client owns everything on Meta and pays Meta directly; Hovina is the developer connected to it.
//
// Needs (wrangler vars): META_APP_ID, META_ES_CONFIG_ID (Facebook Login for Business → Configurations,
// "WhatsApp Embedded Signup"). Secrets: APP_SECRET (the Meta app's secret, also used for webhook
// signatures) and CONNECT_KEY (encrypts each client's access token at rest).

import type { Env } from './types.ts';
import { FONTS } from './layout.ts';

const GRAPH = 'https://graph.facebook.com/v21.0';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const connectReady = (env: Env) => !!(env.META_APP_ID && env.META_ES_CONFIG_ID && env.APP_SECRET && env.CONNECT_KEY);

// ---------- token encryption (AES-GCM, key from CONNECT_KEY) ----------

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function aes(env: Env): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', unb64(env.CONNECT_KEY!), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function sealToken(env: Env, token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(env), new TextEncoder().encode(token)));
  return `${b64(iv)}.${b64(ct)}`;
}
export async function openToken(env: Env, sealed: string): Promise<string> {
  const [iv, ct] = sealed.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aes(env), unb64(ct)));
}

// ---------- the page ----------

/** The Facebook dialog link. A full-page redirect, not the SDK pop-up: it works the same on phones and needs no Facebook script. */
export function dialogUrl(env: Env, origin: string, state: string, app: boolean): string {
  const q = new URLSearchParams({
    client_id: env.META_APP_ID!, config_id: env.META_ES_CONFIG_ID!, redirect_uri: `${origin}/connect`, state,
    response_type: 'code', override_default_response_type: 'true',
    extras: JSON.stringify({ setup: {}, featureType: app ? 'whatsapp_business_app_onboarding' : '', sessionInfoVersion: '3' }),
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${q}`;
}

export function connectPage(env: Env, ref: string, opt: { origin?: string; nonce?: string; result?: { ok: boolean; text: string } } = {}): string {
  const ready = connectReady(env);
  const st = (m: string) => `${m}.${ref || '0'}.${opt.nonce ?? ''}`;
  const res = opt.result;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0A2A2F"><meta name="robots" content="noindex"><title>Connect your WhatsApp · Hovina</title>${FONTS}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
:root{--ink:#0A2A2F;--paper:#F3F0E8;--sand:#E3AE69;--mute:#5f6763;--line:rgba(10,42,47,.13);--card:#FBF9F4;--green:#1DAA61;--red:#b3261e}
*{box-sizing:border-box}html,body{margin:0;background:var(--paper);color:var(--ink);font:400 16px/1.5 'DM Sans',system-ui,sans-serif}
.top{background:var(--ink);color:var(--paper);padding:18px 22px}.logo{font:800 24px 'Bricolage Grotesque';color:var(--paper);text-decoration:none}.logo i{display:inline-block;width:10px;height:22px;background:var(--sand);margin-left:3px;border-radius:2px;vertical-align:-3px}
main{max-width:560px;margin:0 auto;padding:28px 20px 60px}
h1{font:800 clamp(28px,7vw,38px)/1.08 'Bricolage Grotesque';margin:6px 0 12px;letter-spacing:-.5px}
.lead{color:var(--mute);margin:0 0 22px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px;margin-bottom:16px}
.card h2{font:700 17px 'DM Sans';margin:0 0 10px}
ol{margin:0;padding-left:20px}ol li{margin:0 0 8px}
ul.own{list-style:none;margin:0;padding:0}ul.own li{display:flex;gap:10px;margin:0 0 8px}ul.own li i{flex:none;font-style:normal;font-weight:700;color:var(--green)}
.btn{text-decoration:none;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;border:0;border-radius:99px;padding:15px 20px;font:700 17px 'DM Sans';cursor:pointer;background:#1877F2;color:#fff;margin:6px 0 10px}
.btn:disabled{opacity:.6;cursor:wait}.btn svg{width:22px;height:22px}
.alt{text-decoration:none;text-align:center;box-sizing:border-box;display:block;width:100%;background:none;border:1px solid var(--line);border-radius:99px;padding:12px;font:600 14.5px 'DM Sans';color:var(--ink);cursor:pointer}
.small{font-size:13.5px;color:var(--mute);margin:12px 0 0}
.msg{display:none;border-radius:16px;padding:16px 18px;margin:0 0 16px;font-weight:500}.msg.on{display:block}
.msg.ok{background:#e6f6ed;color:#0d5a33}.msg.err{background:#fbeaea;color:var(--red)}.msg.wait{background:#fbf1de;color:#6b4a1e}
</style></head><body>
<div class="top"><a class="logo" href="/">Hovina<i></i></a></div>
<main>
  <h1>Connect your WhatsApp</h1>
  <p class="lead">Link your business's WhatsApp number to Hovina so we can build and run your bot. It takes about 3 minutes.</p>
  <div class="msg${res ? ` on ${res.ok ? 'ok' : 'err'}` : ''}" id="msg">${res ? esc(res.text) : ''}</div>
  ${res?.ok ? '' : `<div class="card" id="steps">
    <h2>What happens</h2>
    <ol>
      <li>Log in with <b>your own Facebook</b>.</li>
      <li>Meta asks for your business name and your WhatsApp number.</li>
      <li>You get a 6-digit code on that number. Type it in.</li>
      <li>That's it. We'll message you once it's connected.</li>
    </ol>
  </div>
  <div class="card">
    <h2>It all stays yours</h2>
    <ul class="own">
      <li><i>✓</i><span>Your WhatsApp Business account is created in <b>your</b> business's name.</span></li>
      <li><i>✓</i><span>Meta bills you directly for any message costs. We never see your card.</span></li>
      <li><i>✓</i><span>Hovina is connected only as your developer. You can remove us any time in your Meta settings.</span></li>
    </ul>
  </div>
  ${ready
    ? `<a class="btn" id="go" href="${esc(dialogUrl(env, opt.origin ?? 'https://hovina.co.zw', st('c'), false))}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>Connect with Facebook</a>
  <a class="alt" id="go-app" href="${esc(dialogUrl(env, opt.origin ?? 'https://hovina.co.zw', st('a'), true))}">I already use this number in the WhatsApp Business app</a>
  <p class="small" id="note">With the second option you keep using the WhatsApp Business app on your phone, and the bot works alongside it.</p>`
    : `<div class="msg wait on">Connecting is being switched on. Message us on WhatsApp and we'll send you the link as soon as it's ready.</div>`}`}
</main>
</body></html>`;
}

// ---------- finishing the connection ----------

async function graph(path: string, token: string, init?: { method?: string; body?: Record<string, unknown> }): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const r = await fetch(`${GRAPH}/${path}`, {
    method: init?.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: r.ok, status: r.status, data };
}
const errText = (d: Record<string, unknown>) => String((d.error as { message?: string } | undefined)?.message ?? 'unknown error').slice(0, 300);

export interface ConnectResult { ok: boolean; error?: string; number?: string; name?: string; waba?: string; phoneId?: string }

/** Swaps Meta's one-time code for the client's token, subscribes our app to their WhatsApp account,
 *  registers the number for the Cloud API (not for app users, whose number stays on the app), and saves it. */
export async function finishConnect(env: Env, b: { code?: string; ref?: string; mode?: string; event?: string; waba_id?: string; phone_number_id?: string; business_id?: string; redirect_uri?: string }): Promise<ConnectResult> {
  if (!connectReady(env)) return { ok: false, error: 'Connecting is not switched on yet.' };
  const code = String(b.code ?? '');
  let waba = String(b.waba_id ?? ''), phoneId = String(b.phone_number_id ?? ''), business = String(b.business_id ?? '');
  if (!code || code.length > 2000 || (waba && !/^\d{5,25}$/.test(waba)) || (phoneId && !/^\d{5,25}$/.test(phoneId))) return { ok: false, error: 'Meta did not send the account details. Please try again.' };
  const q = new URLSearchParams({ client_id: env.META_APP_ID!, client_secret: env.APP_SECRET!, code, ...(b.redirect_uri ? { redirect_uri: b.redirect_uri } : {}) });
  const tr = await fetch(`${GRAPH}/oauth/access_token?${q}`);
  const tj = (await tr.json().catch(() => ({}))) as { access_token?: string; error?: { message?: string } };
  if (!tj.access_token) { console.warn('connect: token', tj.error?.message); return { ok: false, error: 'Meta did not accept the login. Please try again.' }; }
  const token = tj.access_token;

  // The redirect login brings back only the code: the token's granted scopes name the account(s) the person picked.
  if (!waba) {
    const dq = new URLSearchParams({ input_token: token, access_token: `${env.META_APP_ID}|${env.APP_SECRET}` });
    const dj = (await (await fetch(`${GRAPH}/debug_token?${dq}`)).json().catch(() => ({}))) as { data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] } };
    const ids = (s: string) => dj.data?.granular_scopes?.find((g) => g.scope === s)?.target_ids ?? [];
    waba = ids('whatsapp_business_management').at(-1) ?? ids('whatsapp_business_messaging').at(-1) ?? '';
    business = business || (ids('business_management').at(-1) ?? '');
    if (!/^\d{5,25}$/.test(waba)) { console.warn('connect: no waba in token', JSON.stringify(dj).slice(0, 300)); return { ok: false, error: 'No WhatsApp account was shared. Please try again and finish all the steps.' }; }
  }
  if (!phoneId) {
    const pn = await graph(`${waba}/phone_numbers?fields=id`, token);
    const list = (pn.data.data as { id: string }[] | undefined) ?? [];
    phoneId = list.at(-1)?.id ?? '';
  }

  const sub = await graph(`${waba}/subscribed_apps`, token, { method: 'POST' });
  if (!sub.ok) console.warn('connect: subscribe', errText(sub.data));

  let number = '', name = '';
  if (phoneId) {
    const ph = await graph(`${phoneId}?fields=display_phone_number,verified_name`, token);
    number = String(ph.data.display_phone_number ?? ''); name = String(ph.data.verified_name ?? '');
  }
  const appUser = b.mode === 'whatsapp_business_app_onboarding' || b.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING';
  let pin: string | null = null, regError: string | null = null;
  if (phoneId && !appUser) {
    pin = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    const reg = await graph(`${phoneId}/register`, token, { method: 'POST', body: { messaging_product: 'whatsapp', pin } });
    if (!reg.ok) { regError = errText(reg.data); console.warn('connect: register', regError); }
  }
  const t = Date.now();
  await env.DB.prepare(
    `INSERT INTO wa_connections (waba_id, phone_number_id, business_id, display_number, verified_name, token, pin, app_user, ref_phone, status, problem, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(waba_id) DO UPDATE SET phone_number_id = excluded.phone_number_id, business_id = excluded.business_id, display_number = excluded.display_number,
       verified_name = excluded.verified_name, token = excluded.token, pin = COALESCE(excluded.pin, wa_connections.pin), app_user = excluded.app_user,
       ref_phone = COALESCE(excluded.ref_phone, wa_connections.ref_phone), status = excluded.status, problem = excluded.problem, updated_at = excluded.updated_at`,
  ).bind(waba, phoneId || null, business || null, number || null, name || null, await sealToken(env, token), pin, appUser ? 1 : 0,
    /^\d{8,15}$/.test(String(b.ref ?? '')) ? String(b.ref) : null, sub.ok && !regError ? 'connected' : 'needs a look',
    [sub.ok ? '' : `Webhook subscribe failed: ${errText(sub.data)}`, regError ? `Number registration failed: ${regError}` : ''].filter(Boolean).join(' · ') || null, t, t).run();
  return { ok: true, number, name, waba, phoneId };
}

// ---------- admin list ----------

export interface Connection { waba_id: string; phone_number_id: string | null; display_number: string | null; verified_name: string | null; app_user: number; ref_phone: string | null; status: string; problem: string | null; created_at: number }

export function connectionsBody(rows: Connection[], link: string): string {
  const when = (ms: number) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  return `<div class="card" style="margin-bottom:16px"><h2>The connect link</h2>
<p style="margin:0 0 10px;color:var(--mute)">Send this to a client. They log in with their own Facebook and connect their own WhatsApp number. To link it to their chat, add their number: <b>${esc(link)}?c=2637…</b></p>
<button class="btn ghost" type="button" data-copy="${esc(link)}">Copy link</button></div>
<div class="card"><h2>Connected numbers</h2>${rows.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Business</th><th>Number</th><th>Status</th><th>Connected</th></tr></thead><tbody>${rows.map((r) => `<tr>
<td><b>${esc(r.verified_name || '—')}</b>${r.ref_phone ? `<br><a href="/Ctrl/clients/${esc(r.ref_phone)}">Client +${esc(r.ref_phone)}</a>` : ''}<br><small style="color:var(--mute)">WABA ${esc(r.waba_id)}</small></td>
<td>${esc(r.display_number || '—')}${r.app_user ? '<br><small style="color:var(--mute)">Also on the Business app</small>' : ''}</td>
<td>${r.status === 'connected' ? '✅ Connected' : `⚠️ ${esc(r.status)}`}${r.problem ? `<br><small style="color:var(--red)">${esc(r.problem)}</small>` : ''}</td>
<td>${esc(when(r.created_at))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nobody has connected yet.</p>'}</div>`;
}
