// Admin accounts, passwords, sessions and permissions for hovina.co.zw/Ctrl.
// Same shape as Mejesi's admin (an owner with everything + team members), with a permission list per member.
import type { Env } from './types.ts';

/**
 * Everything a team member can be allowed to do. Add a line here when a new admin feature is built:
 * it then shows up as a tick box on the Team page, and the page/API that checks it stays closed until it is ticked.
 */
export const PERMISSIONS: { key: string; label: string; desc: string }[] = [
  { key: 'inbox', label: 'Inbox', desc: 'Read WhatsApp chats, reply, take over from the bot and hand back' },
  { key: 'ad_links', label: 'Ad links & leads', desc: 'See the ad links and how many leads each one brought' },
  { key: 'clients', label: 'Clients & payments', desc: 'See clients, record payments (EcoCash, cash, bank), manage monthly subscriptions and send reminders' },
  { key: 'team', label: 'Team', desc: 'Add and remove team members and change their permissions' },
];
export const PERM_KEYS = PERMISSIONS.map((p) => p.key);

export interface AdminUser {
  id: number; name: string; email: string; phone: string | null; password_hash: string | null;
  role: 'owner' | 'member'; perms: string; is_active: number; invite_token: string | null; invite_expires: number;
  created_by: number | null; created_at: number; last_login_at: number;
}

export const can = (u: AdminUser | null, perm: string) => !!u && u.is_active === 1 && (u.role === 'owner' || permsOf(u).includes(perm));
export function permsOf(u: AdminUser): string[] {
  if (u.role === 'owner') return PERM_KEYS;
  try { return (JSON.parse(u.perms) as string[]).filter((k) => PERM_KEYS.includes(k)); } catch { return []; }
}

export function randomToken(bytes = 24): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- passwords (PBKDF2-SHA256; 100k iterations is the Workers maximum) ----------
const ITER = 100_000;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await derive(password, salt, ITER))}`;
}

export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [kind, iter, salt, hash] = stored.split('$');
  if (kind !== 'pbkdf2' || !salt || !hash) return false;
  const got = b64(await derive(password, unb64(salt), Number(iter)));
  if (got.length !== hash.length) return false;
  let d = 0;
  for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0;
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use letters and at least one number.';
  return null;
}

// ---------- sessions ----------
export const SESSION_DAYS = 14;
export const COOKIE = 'hv_admin';

export function cookieOf(req: Request, name = COOKIE): string | null {
  const m = (req.headers.get('cookie') ?? '').match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return m ? m[1] : null;
}

export async function startSession(env: Env, req: Request, userId: number): Promise<string> {
  const token = randomToken(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at, ua) VALUES (?, ?, ?, ?, ?)').bind(token, userId, now + SESSION_DAYS * 86400_000, now, (req.headers.get('user-agent') ?? '').slice(0, 200)),
    env.DB.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').bind(now, userId),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  ]);
  return `${COOKIE}=${token}; Path=/Ctrl; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

export async function currentUser(env: Env, req: Request): Promise<AdminUser | null> {
  const tok = cookieOf(req);
  if (!tok || !/^[0-9a-f]{64}$/.test(tok)) return null;
  return env.DB.prepare('SELECT u.* FROM sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1')
    .bind(tok, Date.now()).first<AdminUser>();
}

export async function endSession(env: Env, req: Request): Promise<void> {
  const tok = cookieOf(req);
  if (tok) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(tok).run();
}

export const clearCookie = `${COOKIE}=; Path=/Ctrl; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// ---------- sign-in limits: 8 wrong passwords per email (or 30 per network) in 15 minutes ----------
export async function tooManyAttempts(env: Env, email: string, ip: string): Promise<boolean> {
  const since = Date.now() - 15 * 60_000;
  const r = await env.DB.prepare('SELECT SUM(key = ?1) AS e, SUM(key = ?2) AS i FROM login_attempts WHERE at > ?3 AND key IN (?1, ?2)').bind(`e:${email}`, `ip:${ip}`, since).first<{ e: number; i: number }>();
  return (r?.e ?? 0) >= 8 || (r?.i ?? 0) >= 30;
}
export async function recordFailure(env: Env, email: string, ip: string): Promise<void> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO login_attempts (key, at) VALUES (?, ?), (?, ?)').bind(`e:${email}`, now, `ip:${ip}`, now),
    env.DB.prepare('DELETE FROM login_attempts WHERE at < ?').bind(now - 86400_000),
  ]);
}

export async function userCount(env: Env): Promise<number> {
  return (await env.DB.prepare('SELECT COUNT(*) AS n FROM admin_users').first<{ n: number }>())?.n ?? 0;
}
