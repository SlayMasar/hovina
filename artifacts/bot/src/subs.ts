// Monthly subscriptions of live clients: the team marks a client live and records each monthly payment by WhatsApp,
// and is reminded 3 days before a month runs out and again on the day. Pure helpers here (tested); the Worker runs them.
import { PLANS, WEB_PLANS, HOUR } from './logic.ts';

export interface Sub { phone: string; plan: string; monthly: number; live_at: number; paid_until: number; reminded_soon?: number | null; reminded_due?: number | null }
export type TeamCommand =
  | { cmd: 'live'; phone: string; plan?: string; monthly?: number }
  | { cmd: 'paid'; phone: string }
  | { cmd: 'stop'; phone: string }
  | { cmd: 'subs' };

export const SOON = 3 * 24 * HOUR;
const DAY = 24 * HOUR;

/** 0771234567 / +263 77 123 4567 / 263771234567 -> 263771234567 (null if it is not a Zimbabwe mobile). */
export function zwNumber(s: string): string | null {
  const d = String(s ?? '').replace(/[^\d]/g, '');
  const m = /^(?:263|0)?(7\d{8})$/.exec(d);
  return m ? '263' + m[1] : null;
}
const local = (p: string) => '0' + p.replace(/^263/, '');

/** What the team typed, if it is one of the subscription commands; null otherwise (then it is a normal chat). */
export function parseTeamCommand(text: string): TeamCommand | null {
  const t = String(text ?? '').trim();
  if (/^subs(criptions)?$/i.test(t)) return { cmd: 'subs' };
  const m = /^(live|paid|stop)\s+(.+)$/i.exec(t);
  if (!m) return null;
  const cmd = m[1].toLowerCase() as 'live' | 'paid' | 'stop';
  // The whole rest may be the number ("077 123 4567"); else the last word is the plan or amount ("0771234567 sales").
  const rest = m[2].trim();
  const numeric = (x: string) => /^[\d\s+-]+$/.test(x);
  let phone = numeric(rest) ? zwNumber(rest) : null;
  let extra: string | undefined;
  if (!phone) {
    const k = rest.lastIndexOf(' ');
    if (k < 0) return null;
    const head = rest.slice(0, k);
    phone = numeric(head) ? zwNumber(head) : null;
    extra = rest.slice(k + 1);
  }
  if (!phone) return null;
  if (cmd !== 'live') return extra ? null : { cmd, phone };
  if (!extra) return { cmd, phone };
  const amount = Number(extra.replace(/^\$/, ''));
  return Number.isFinite(amount) && amount > 0 ? { cmd, phone, monthly: amount } : { cmd, phone, plan: extra.toLowerCase() };
}

/** The monthly fee of a plan from the plan data ("$200 setup + $30/month" -> 30); null when it has none. */
export function planMonthly(planId?: string | null): number | null {
  let total = 0;
  for (const id of String(planId ?? '').split('+')) {
    const p = [...PLANS, ...WEB_PLANS].find((x) => x.id === id);
    const m = p ? /\+\s*\$(\d+(?:\.\d+)?)\s*\/\s*month/.exec(p.price) : null;
    if (m) total += Number(m[1]);
  }
  return total > 0 ? total : null;
}
/** A plan's name; a basket ("sales+web_landing") reads "Sales Bot + Landing Page". */
export const planName = (planId: string) => planId === 'custom' ? 'monthly plan' : planId.split('+').map((id) => [...PLANS, ...WEB_PLANS].find((x) => x.id === id)?.name ?? id).join(' + ');

/** One calendar month later (31 Jan -> 28/29 Feb), in Harare time. */
export function addMonth(ts: number): number {
  const d = new Date(ts + 2 * HOUR);
  const day = d.getUTCDate();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, d.getUTCHours(), d.getUTCMinutes()));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.getTime() - 2 * HOUR;
}
export const harareDate = (ts: number) => new Date(ts + 2 * HOUR).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Which reminder (if any) is due now for this subscription. Each is sent once per month. */
export function reminderDue(s: Sub, now: number): 'soon' | 'due' | null {
  if (now >= s.paid_until) return s.reminded_due === s.paid_until ? null : 'due';
  if (s.paid_until - now <= SOON) return s.reminded_soon === s.paid_until ? null : 'soon';
  return null;
}

export function reminderText(s: Sub, kind: 'soon' | 'due', name: string | null | undefined, link: string): string {
  const who = `${name ?? 'A client'} (+${s.phone})`;
  const what = `${planName(s.plan)}, $${s.monthly}/month`;
  const head = kind === 'soon'
    ? `📅 *Subscription ending soon*: ${who}\n${what}, paid until *${harareDate(s.paid_until)}*.`
    : `⏰ *Subscription ends today*: ${who}\n${what}, paid until *${harareDate(s.paid_until)}*${s.paid_until < Date.now() - DAY ? ' (overdue)' : ''}.`;
  return `${head}\n\nWhen they pay, send me: *paid ${local(s.phone)}*\nChat: ${link}`;
}

export function subsList(rows: (Sub & { name?: string | null })[], now: number): string {
  if (!rows.length) return 'No live subscriptions yet. When a client goes live, send: *live 0771234567* (add the plan, e.g. *live 0771234567 sales*, if needed).';
  return '📋 *Live subscriptions*\n' + rows.map((r) => `• ${r.name ?? '+' + r.phone}: ${planName(r.plan)} $${r.monthly}/mo, paid until ${harareDate(r.paid_until)}${r.paid_until <= now ? ' ⏰' : r.paid_until - now <= SOON ? ' 📅' : ''}`).join('\n');
}

export const HELP = 'Subscription commands:\n• *live 0771234567* : their monthly plan starts today (add the plan or amount if needed, e.g. *live 0771234567 sales* or *live 0771234567 25*)\n• *paid 0771234567* : they paid this month, add a month\n• *stop 0771234567* : they cancelled\n• *subs* : list them all';
