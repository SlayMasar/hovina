// hovina.co.zw/tiktok: connects Hovina's TikTok ads account (/tiktok) and TikTok profile (/tiktok/account)
// to the TikTok API for Business. TikTok sends the person back here with ?auth_code=…&state=…; the code is
// swapped for an access token, which is stored encrypted (CONNECT_KEY) in the integrations table.
// Needs TIKTOK_APP_ID (var), TIKTOK_APP_SECRET (secret) and the two authorization links from the app page
// (TIKTOK_ADS_AUTH_URL, TIKTOK_ACCOUNT_AUTH_URL, vars). The page is behind the /connect password.
import type { Env } from './types.ts';
import { sealToken } from './connect.ts';
import { FONTS } from './layout.ts';

const API = 'https://business-api.tiktok.com/open_api/v1.3';
export type TikTokKind = 'ads' | 'account';

export const tiktokReady = (env: Env) => !!(env.TIKTOK_APP_ID && env.TIKTOK_APP_SECRET && env.CONNECT_KEY);

/** The TikTok authorization link for one kind, with our state (kind.nonce) on it. */
export function tiktokAuthUrl(env: Env, kind: TikTokKind, origin: string, nonce: string): string | null {
  const base = kind === 'ads' ? env.TIKTOK_ADS_AUTH_URL : env.TIKTOK_ACCOUNT_AUTH_URL;
  const redirect = `${origin}/tiktok${kind === 'account' ? '/account' : ''}`;
  if (base) {
    const u = new URL(base);
    u.searchParams.set('state', `${kind}.${nonce}`);
    if (!u.searchParams.has('redirect_uri')) u.searchParams.set('redirect_uri', redirect);
    return u.toString();
  }
  if (kind === 'ads' && env.TIKTOK_APP_ID)
    return `https://business-api.tiktok.com/portal/auth?app_id=${encodeURIComponent(env.TIKTOK_APP_ID)}&state=ads.${nonce}&redirect_uri=${encodeURIComponent(redirect)}`;
  return null;
}

async function post(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; data: any; message: string }> {
  try {
    const r = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j: any = await r.json().catch(() => ({}));
    return { ok: r.ok && j?.code === 0, data: j?.data ?? {}, message: String(j?.message ?? `HTTP ${r.status}`) };
  } catch (e) {
    return { ok: false, data: {}, message: String(e) };
  }
}

/** Swaps the auth code for a token and stores it. Returns what to show on the page. */
export async function finishTikTok(env: Env, kind: TikTokKind, code: string, redirect_uri: string, now = Date.now()): Promise<{ ok: boolean; text: string }> {
  if (!tiktokReady(env)) return { ok: false, text: 'TikTok is not set up on our side yet.' };
  const r = kind === 'ads'
    ? await post('/oauth2/access_token/', { app_id: env.TIKTOK_APP_ID, secret: env.TIKTOK_APP_SECRET, auth_code: code })
    : await post('/tt_user/oauth2/token/', { client_id: env.TIKTOK_APP_ID, client_secret: env.TIKTOK_APP_SECRET, grant_type: 'authorization_code', auth_code: code, redirect_uri });
  const token = String(r.data?.access_token ?? '');
  if (!r.ok || !token) return { ok: false, text: `TikTok said: ${r.message}. Please try again.` };
  const extra = kind === 'ads'
    ? { advertiser_ids: r.data.advertiser_ids ?? [], scope: r.data.scope ?? [] }
    : { open_id: r.data.open_id ?? '', scope: r.data.scope ?? '', expires_at: now + Number(r.data.expires_in ?? 0) * 1000, refresh_expires_at: now + Number(r.data.refresh_token_expires_in ?? 0) * 1000 };
  const refresh = r.data.refresh_token ? await sealToken(env, String(r.data.refresh_token)) : null;
  await env.DB.prepare(`INSERT INTO integrations (name, token, refresh, extra, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET token = excluded.token, refresh = excluded.refresh, extra = excluded.extra, updated_at = excluded.updated_at`)
    .bind(`tiktok_${kind}`, await sealToken(env, token), refresh, JSON.stringify(extra), now).run();
  const n = kind === 'ads' ? (extra as { advertiser_ids: unknown[] }).advertiser_ids.length : 0;
  return { ok: true, text: kind === 'ads' ? `✅ TikTok ads connected${n ? ` (${n} ad account${n === 1 ? '' : 's'})` : ''}. You can close this page.` : '✅ TikTok profile connected. You can close this page.' };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function tiktokPage(env: Env, origin: string, nonce: string, status: { ads: number; account: number }, result?: { ok: boolean; text: string }): string {
  const when = (t: number) => (t ? `Connected ${new Date(t + 2 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')}` : 'Not connected');
  const btn = (kind: TikTokKind, label: string) => {
    const href = tiktokAuthUrl(env, kind, origin, nonce);
    return href ? `<a class="btn" href="${esc(href)}">${label}</a>` : `<span class="btn off">${label} (waiting for TikTok approval)</span>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Hovina · TikTok</title>${FONTS}
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F3F0E8;color:#0A2A2F;font:400 16px/1.5 'DM Sans',system-ui,sans-serif;padding:20px;box-sizing:border-box}
main{width:100%;max-width:420px;background:#FBF9F4;border:1px solid rgba(10,42,47,.13);border-radius:20px;padding:26px 22px}
h1{font:800 26px 'Bricolage Grotesque';margin:0 0 6px}p{margin:0 0 16px;color:#5f6763;font-size:15px}
.row{border-top:1px solid rgba(10,42,47,.1);padding:16px 0}.row b{display:block;font-size:16px}.row small{display:block;color:#5f6763;margin:2px 0 10px}
.btn{display:block;text-align:center;border-radius:99px;padding:13px;font:700 15px 'DM Sans';background:#0A2A2F;color:#F3F0E8;text-decoration:none}
.btn.off{background:rgba(10,42,47,.08);color:#5f6763}.msg{border-radius:12px;padding:12px 14px;margin-bottom:14px;font-weight:600}
.ok{background:#e6f4ea;color:#1e6b34}.bad{background:#fdecea;color:#b3261e}</style></head><body><main>
<h1>TikTok</h1><p>Connect Hovina's TikTok so ads and posts can be managed from here.</p>
${result ? `<div class="msg ${result.ok ? 'ok' : 'bad'}">${esc(result.text)}</div>` : ''}
<div class="row"><b>Ads account</b><small>Campaigns, results, audiences, videos. ${when(status.ads)}</small>${btn('ads', status.ads ? 'Connect again' : 'Connect ads account')}</div>
<div class="row"><b>TikTok profile</b><small>Posts, comments and stats. Log in as the Hovina TikTok. ${when(status.account)}</small>${btn('account', status.account ? 'Connect again' : 'Connect TikTok profile')}</div>
</main></body></html>`;
}
