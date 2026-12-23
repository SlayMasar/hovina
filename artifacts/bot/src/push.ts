// Web push: a drop-down notification on the team's phones and computers for every new customer message,
// even when the browser is closed. Standard Web Push (RFC 8030), signed with VAPID (RFC 8292) and
// encrypted with aes128gcm (RFC 8291), all with WebCrypto, so no library is needed.
//   • VAPID_PUBLIC_KEY (wrangler vars): the public key, base64url, given to the browser when it subscribes.
//   • VAPID_PRIVATE_KEY (Worker secret): the private key as a JSON JWK.
// Subscriptions live in push_subs (one row per browser); a browser that unsubscribed or was reset
// answers 404/410 and its row is removed.

import type { Env } from './types';

const enc = new TextEncoder();

export const b64u = (buf: ArrayBuffer | Uint8Array<ArrayBufferLike>): string => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64u = (s: string): Uint8Array<ArrayBuffer> => {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};
const cat = (...parts: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
};

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** The message body, encrypted for one browser (RFC 8291, one aes128gcm record). */
export async function encryptPayload(payload: string, p256dh: string, auth: string, testKeys?: { asPair: CryptoKeyPair; salt: Uint8Array<ArrayBuffer> }): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  const asPair = testKeys?.asPair ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', asPair.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as EcdhKeyDeriveParams, asPair.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, cat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = testKeys?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = cat(enc.encode(payload), new Uint8Array([2])); // 0x02: the last (only) record
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

let signKey: CryptoKey | null = null;
async function vapidHeader(env: Env, endpoint: string): Promise<string> {
  if (!signKey) {
    const jwk = JSON.parse(env.VAPID_PRIVATE_KEY!) as JsonWebKey;
    signKey = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  }
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://hovina.co.zw' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signKey, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

export interface PushSub { endpoint: string; p256dh: string; auth: string }
export interface PushNote { title: string; body: string; url: string; tag: string }

export const pushReady = (env: Env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

/** Sends one notification to one browser. 'gone' means the browser no longer has the subscription. */
export async function pushOne(env: Env, s: PushSub, note: PushNote): Promise<'ok' | 'gone' | 'failed'> {
  try {
    const body = await encryptPayload(JSON.stringify(note), s.p256dh, s.auth);
    const r = await fetch(s.endpoint, {
      method: 'POST',
      headers: { Authorization: await vapidHeader(env, s.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' },
      body,
    });
    if (r.status === 404 || r.status === 410) return 'gone';
    if (!r.ok) { console.warn('push', r.status, (await r.text()).slice(0, 200)); return 'failed'; }
    return 'ok';
  } catch (e) {
    console.warn('push error', e);
    return 'failed';
  }
}

/** Sends to every browser in rows, removes the dead ones, and says how many arrived. */
export async function pushTo(env: Env, rows: PushSub[], note: PushNote): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0;
  await Promise.all(rows.map(async (s) => {
    const r = await pushOne(env, s, note);
    if (r === 'ok') { sent++; await env.DB.prepare('UPDATE push_subs SET last_ok_at = ? WHERE endpoint = ?').bind(Date.now(), s.endpoint).run(); }
    else { failed++; if (r === 'gone') await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(s.endpoint).run(); }
  }));
  return { sent, failed };
}

/** A new customer message: every active team member who can use the inbox gets it on each of their devices. */
export async function pushNewMessage(env: Env, phone: string, name: string | null, text: string): Promise<void> {
  if (!pushReady(env)) return;
  const rows = await env.DB.prepare(
    `SELECT s.endpoint, s.p256dh, s.auth, u.role, u.perms FROM push_subs s JOIN admin_users u ON u.id = s.user_id
     WHERE u.is_active = 1 AND (u.role = 'owner' OR u.perms LIKE '%"inbox"%')`,
  ).all<PushSub>();
  if (!rows.results.length) return;
  await pushTo(env, rows.results, { title: name || `+${phone}`, body: text.slice(0, 180) || 'New message', url: `/Ctrl/inbox?c=${phone}`, tag: `chat-${phone}` });
}

/** The browser side: shows the notification, and opens the chat when it is tapped. */
export const SERVICE_WORKER = `
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Hovina', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    // Already looking at that exact chat on this device, in front: the page shows it, no drop-down needed.
    // Anything else (a test, another chat, the inbox list, the screen off) always drops down.
    var chat = d.tag && d.tag.indexOf('chat-') === 0 ? d.tag.slice(5) : '';
    for (var i = 0; chat && i < list.length; i++) {
      var c = list[i], u = null;
      try { u = new URL(c.url); } catch (_) {}
      if (u && c.focused && c.visibilityState === 'visible' && u.pathname === '/Ctrl/inbox' && u.searchParams.get('c') === chat) return;
    }
    return self.registration.showNotification(d.title || 'Hovina', {
      body: d.body || 'New message', tag: d.tag || 'hovina', renotify: true,
      icon: '/icon-192.png', badge: '/badge-96.png', data: { url: d.url || '/Ctrl/inbox' }, vibrate: [120, 60, 120],
    });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/Ctrl/inbox';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf('/Ctrl') !== -1 && 'focus' in c) return c.focus().then(function (w) { return w && w.navigate ? w.navigate(url) : w; });
    }
    return self.clients.openWindow(url);
  }));
});
`;

export const MANIFEST = JSON.stringify({
  name: 'Hovina Admin', short_name: 'Hovina', start_url: '/Ctrl/inbox', scope: '/Ctrl/', display: 'standalone',
  background_color: '#0A2A2F', theme_color: '#0A2A2F',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
});
