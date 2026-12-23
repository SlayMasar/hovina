// Admin pages for the business side: clients (everyone who has chatted), one client's profile, live monthly
// subscriptions, and payments (EcoCash through the bot, or recorded by hand: cash, bank, EcoCash sent directly).
import type { AdminUser } from './auth.ts';
import type { Contact } from './logic.ts';
import { PLANS, WEB_PLANS } from './logic.ts';
import { esc, page } from './layout.ts';
import { SOON, harareDate, planName, type Sub } from './subs.ts';

export interface Payment { id: number; phone: string; plan: string; amount: number; ecocash: string | null; reference: string | null; status: string; created_at: number; settled_at: number | null; kind: string; method: string; note: string | null; recorded_by: string | null; name?: string | null }
/** Counts from their chat, for the profile page. */
export interface ClientStats { n_in: number | null; n_bot: number | null; n_team: number | null; n_voice: number | null; n_files: number | null; first_team_at: number | null; last_in_at: number | null; first_text: string | null }
/** Hovina's Meta ad account, for the "open in Ads Manager" link. */
const AD_ACCOUNT = '1127925006663243';
export type ClientRow = Contact & { last_at?: number; last_text?: string | null; sub_plan?: string | null; sub_monthly?: number | null; sub_until?: number | null; paid_total?: number | null };

const money = (n: number | null | undefined) => '$' + (Number(n ?? 0)).toFixed(2).replace(/\.00$/, '');
const when = (t?: number | null) => (t ? new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', year: 'numeric' }) : '');
const whenTime = (t?: number | null) => (t ? new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const local = (p: string) => (p.startsWith('263') ? '0' + p.slice(3) : '+' + p);
export const METHODS: Record<string, string> = { pesepay: 'EcoCash (in the chat)', ecocash: 'EcoCash (sent directly)', cash: 'Cash', bank: 'Bank transfer', other: 'Other' };
export const KINDS: Record<string, string> = { setup: 'Setup / once-off', monthly: 'Monthly fee', other: 'Other' };
const allPlans = [...PLANS, ...WEB_PLANS];
const planLabel = (id?: string | null) => (id ? planName(id) : '');

/** The one status chip a client gets in lists. */
export function clientStatus(c: ClientRow, now: number): { key: string; label: string; cls: string } {
  if (c.blocked) return { key: 'blocked', label: 'Blocked', cls: 'off' };
  if (c.sub_until) {
    if (c.sub_until <= now) return { key: 'overdue', label: 'Monthly overdue', cls: 'danger' };
    if (c.sub_until - now <= SOON) return { key: 'due', label: 'Due soon', cls: 'wait' };
    return { key: 'live', label: 'Live', cls: 'ok' };
  }
  if (c.paid_at) return { key: 'paid', label: 'Paid, setting up', cls: 'owner' };
  if (c.lead) return { key: 'lead', label: 'Lead', cls: '' };
  return { key: 'contact', label: 'Chatted', cls: '' };
}
const chip = (s: { label: string; cls: string }) => `<span class="chip ${s.cls}">${esc(s.label)}</span>`;

const CSS = `
.chip.danger{background:#fde7e4;color:#8c1d18}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.filters a{padding:7px 13px;border-radius:999px;border:1px solid var(--line);text-decoration:none;font:600 13px 'DM Sans';color:var(--ink);background:var(--white)}
.filters a.on{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.filters a b{opacity:.6;margin-left:4px}
.search{display:flex;gap:8px;margin-bottom:12px}.search .in{flex:1}
.kv{display:grid;grid-template-columns:150px 1fr;gap:8px 14px;font-size:15px}.kv dt{color:var(--mute)}.kv dd{margin:0}
.cols{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px;align-items:start}.cols>div{min-width:0}
.card{min-width:0;overflow-wrap:anywhere}
.big{font:800 30px 'Bricolage Grotesque',system-ui;letter-spacing:-1px}
.inline{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.inline .f{margin:0;flex:1;min-width:130px}
textarea.in{min-height:90px;resize:vertical;font:inherit}
.tscroll{max-height:min(62vh,560px);overflow:auto;-webkit-overflow-scrolling:touch;border-radius:12px}
.tscroll thead th{position:sticky;top:0;background:var(--card,#fbf8f2);z-index:1;box-shadow:0 1px 0 var(--line)}
.kv dd.clip{max-height:9.5em;overflow:auto;padding-right:4px}
details.fold>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;margin:-4px -6px;padding:4px 6px;border-radius:10px}
details.fold>summary::-webkit-details-marker{display:none}
details.fold>summary h2{margin:0;flex:none}
details.fold>summary .hint{flex:1;color:var(--mute);font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
details.fold>summary::after{content:'';flex:none;width:9px;height:9px;border-right:2px solid var(--mute);border-bottom:2px solid var(--mute);transform:rotate(45deg);margin:0 4px 4px 0;transition:transform .18s}
details.fold[open]>summary{margin-bottom:12px}
details.fold[open]>summary::after{transform:rotate(-135deg);margin:4px 4px 0 0}
details.fold>summary:hover h2{text-decoration:underline;text-underline-offset:3px}
details.fold>summary:focus-visible{outline:2px solid var(--bronze)}
.empty{color:var(--mute);padding:18px 6px}
@media(max-width:860px){.cols{grid-template-columns:minmax(0,1fr)}.kv{grid-template-columns:1fr}.kv dt{margin-top:6px}}
`;

// ---------- clients list ----------
export function clientsPage(user: AdminUser, rows: ClientRow[], opts: { q: string; f: string; counts: Record<string, number>; now: number }): string {
  const tabs: [string, string][] = [['all', 'Everyone'], ['leads', 'Leads'], ['paid', 'Paid, setting up'], ['live', 'Live'], ['due', 'Due or overdue'], ['blocked', 'Blocked']];
  const link = (f: string) => `/Ctrl/clients?${new URLSearchParams({ ...(f !== 'all' ? { f } : {}), ...(opts.q ? { q: opts.q } : {}) })}`;
  const body = `
<form class="search" method="get" action="/Ctrl/clients">${opts.f !== 'all' ? `<input type="hidden" name="f" value="${esc(opts.f)}">` : ''}<input class="in" name="q" value="${esc(opts.q)}" placeholder="Search by name, number or business"><button class="btn" type="submit">Search</button></form>
<div class="filters">${tabs.map(([k, l]) => `<a href="${link(k)}" class="${opts.f === k ? 'on' : ''}">${l}<b>${opts.counts[k] ?? 0}</b></a>`).join('')}</div>
<div class="card" style="padding:8px 8px 4px">${rows.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Client</th><th>Business</th><th>Plan</th><th>Status</th><th>Last message</th><th></th></tr></thead><tbody>
${rows.map((c) => `<tr><td><a href="/Ctrl/clients/${c.phone}"><b>${esc(c.name || local(c.phone))}</b></a><div class="muted">+${esc(c.phone)}</div></td>
<td>${esc((c.intake_business ?? '').slice(0, 60)) || '<span class="muted">Not given</span>'}</td>
<td>${esc(planLabel(c.sub_plan ?? c.pay_plan ?? c.intake_chosen ?? c.intake_plan)) || '<span class="muted">None</span>'}${c.sub_monthly ? `<div class="muted">${money(c.sub_monthly)}/month</div>` : ''}</td>
<td>${chip(clientStatus(c, opts.now))}${c.sub_until ? `<div class="muted">Paid until ${harareDate(c.sub_until)}</div>` : ''}</td>
<td class="muted">${whenTime(c.last_at)}</td>
<td><div class="acts"><a class="btn small ghost" href="/Ctrl/clients/${c.phone}">Open</a><a class="btn small ghost" href="/Ctrl/inbox?c=${c.phone}">Chat</a></div></td></tr>`).join('')}
</tbody></table></div>` : `<p class="empty">No clients match. ${opts.q ? 'Try another search.' : ''}</p>`}</div>`;
  return page({ user, title: 'Clients', active: '/Ctrl/clients', intro: 'Everyone who has messaged the Hovina WhatsApp: leads, paying clients and live bots. Open one to record a payment, start their monthly plan or add notes.', body, extraCss: CSS });
}

// ---------- one client ----------
export function clientPage(user: AdminUser, c: ClientRow, sub: (Sub & { client_reminded_at?: number | null }) | null, payments: Payment[], opts: { now: number; open24h: boolean; template: string; stats?: ClientStats }): string {
  const st = clientStatus({ ...c, sub_until: sub?.paid_until ?? null }, opts.now);
  const wants = (() => { try { return (JSON.parse(c.intake_wants || '[]') as string[]).join(', '); } catch { return ''; } })();
  const planOpts = (sel?: string | null, withCustom = true) => allPlans.map((p) => `<option value="${p.id}"${p.id === sel ? ' selected' : ''}>${esc(p.name)} (${esc(p.price)})</option>`).join('') + (withCustom ? `<option value="custom"${sel === 'custom' ? ' selected' : ''}>Custom / other</option>` : '');
  const monthlyPlans = PLANS.filter((p) => /month/.test(p.price));
  const methodOpts = (sel = 'cash') => Object.entries(METHODS).filter(([k]) => k !== 'pesepay').map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');
  const total = payments.filter((x) => x.status === 'paid').reduce((a, x) => a + Number(x.amount || 0), 0);

  const subCard = sub ? `<details class="card fold" open><summary><h2>Monthly subscription</h2><span class="hint">${esc(planLabel(sub.plan))} · ${money(sub.monthly)}/month</span></summary>
<p class="sub">${esc(planLabel(sub.plan))} · <b>${money(sub.monthly)}/month</b> · live since ${when(sub.live_at)}</p>
<div class="big">Paid until ${harareDate(sub.paid_until)}</div><p>${chip(st)}${sub.client_reminded_at ? ` <span class="muted">Reminder sent ${whenTime(sub.client_reminded_at)}</span>` : ''}</p>
<form method="post" action="/Ctrl/clients/${c.phone}/sub/paid" class="inline" style="margin-top:12px">
<label class="f"><span>They paid this month by</span><select class="in" name="method">${methodOpts()}</select></label>
<label class="f"><span>Amount (USD)</span><input class="in" name="amount" inputmode="decimal" value="${sub.monthly}"></label>
<label class="f"><span>Note</span><input class="in" name="note" placeholder="Optional, e.g. receipt no."></label>
<button class="btn" type="submit">Paid: add a month</button></form>
<div class="acts" style="margin-top:12px">
<form method="post" action="/Ctrl/clients/${c.phone}/sub/remind" data-confirm="Send ${esc(c.name || local(c.phone))} the WhatsApp reminder for their ${money(sub.monthly)} monthly fee? It has a Pay now button that sends them the EcoCash request."><button class="btn sand small" type="submit">Send payment reminder</button></form>
<a class="btn small ghost" href="/Ctrl/inbox?c=${c.phone}">Chat with them</a>
<form method="post" action="/Ctrl/clients/${c.phone}/sub/stop" data-confirm="Stop ${esc(c.name || local(c.phone))}'s monthly subscription? Reminders stop. Their payments stay recorded."><button class="btn small danger" type="submit">Stop subscription</button></form></div>
<p class="muted" style="margin-top:10px;font-size:13px">The reminder is the WhatsApp template <code>${esc(opts.template)}</code>. Meta charges a small fee per template message, and it only sends once the template is approved and the WhatsApp account has a payment method.</p></details>`
    : `<details class="card fold"><summary><h2>Monthly subscription</h2><span class="hint">Not live yet</span></summary><p class="sub">Not live yet. Start it when their bot goes live; the first month counts from the start date.</p>
<form method="post" action="/Ctrl/clients/${c.phone}/sub/start">
<div class="row2"><label class="f"><span>Plan</span><select class="in" name="plan">${monthlyPlans.map((p) => `<option value="${p.id}"${p.id === (c.pay_plan ?? c.intake_chosen) ? ' selected' : ''}>${esc(p.name)} (${esc(p.price)})</option>`).join('')}<option value="custom">Custom / other</option></select></label>
<label class="f"><span>Monthly fee (USD)</span><input class="in" name="monthly" inputmode="decimal" placeholder="Leave empty to use the plan's fee"></label></div>
<div class="row2"><label class="f"><span>Start date</span><input class="in" type="date" name="start" value="${new Date(opts.now + 2 * 3600_000).toISOString().slice(0, 10)}"></label>
<label class="f"><span>First month</span><select class="in" name="first"><option value="unpaid">Not paid yet (due on the start date)</option><option value="paid">Already paid</option></select></label></div>
<button class="btn" type="submit">Start monthly subscription</button></form></details>`;

  const payCard = `<details class="card fold"${false ? ' open' : ''}><summary><h2>Record a payment</h2><span class="hint">${'Cash, bank or EcoCash sent directly'}</span></summary><p class="sub">For money that came in outside the bot: cash in person, a bank transfer, or EcoCash sent straight to you. Pick the plan to activate it.</p>
<form method="post" action="/Ctrl/clients/${c.phone}/payment">
<div class="row2"><label class="f"><span>What for</span><select class="in" name="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
<label class="f"><span>Plan</span><select class="in" name="plan">${planOpts(c.pay_plan ?? c.intake_chosen ?? c.intake_plan)}</select></label></div>
<div class="row2"><label class="f"><span>Paid by</span><select class="in" name="method">${methodOpts()}</select></label>
<label class="f"><span>Amount (USD)</span><input class="in" name="amount" inputmode="decimal" required placeholder="e.g. 100"></label></div>
<div class="row2"><label class="f"><span>Date</span><input class="in" type="date" name="date" value="${new Date(opts.now + 2 * 3600_000).toISOString().slice(0, 10)}"></label>
<label class="f"><span>Note</span><input class="in" name="note" placeholder="Optional, e.g. receipt no., who received it"></label></div>
<label class="perm" style="margin:6px 0 12px"><input type="checkbox" name="notify" value="1"${opts.open24h ? ' checked' : ' disabled'}><div><b>Send them the "payment received" message</b><span>${opts.open24h ? 'For a setup payment it also sends what we need from them. They messaged in the last 24 hours, so WhatsApp allows it.' : 'Not possible now: they have not messaged in the last 24 hours, so WhatsApp only allows templates.'}</span></div></label>
<button class="btn" type="submit">Record payment</button></form></details>`;

  const infoCard = `<details class="card fold" open><summary><h2>Details</h2><span class="hint">${esc((c.intake_business ?? '').slice(0, 60))}</span></summary><dl class="kv">
<dt>WhatsApp</dt><dd>+${esc(c.phone)} · <a href="/Ctrl/inbox?c=${c.phone}">open chat</a></dd>
<dt>Business</dt><dd>${esc(c.intake_business ?? '') || '<span class="muted">Not given</span>'}</dd>
<dt>Wants</dt><dd>${esc(wants) || '<span class="muted">Not chosen</span>'}</dd>
<dt>Suggested plan</dt><dd>${esc(planLabel(c.intake_plan)) || '<span class="muted">None</span>'}</dd>
<dt>Chose</dt><dd>${esc(planLabel(c.intake_chosen ?? c.pay_plan)) || '<span class="muted">Nothing yet</span>'}</dd>
<dt>Paid in total</dt><dd><b>${money(total)}</b></dd></dl>
<form method="post" action="/Ctrl/clients/${c.phone}/edit" class="inline" style="margin-top:14px">
<label class="f"><span>Name</span><input class="in" name="name" value="${esc(c.name ?? '')}"></label>
<label class="f"><span>Business</span><input class="in" name="business" value="${esc(c.intake_business ?? '')}"></label>
<button class="btn small ghost" type="submit">Save</button></form></details>`;

  const ad = (() => { try { return c.ad_ref ? (JSON.parse(c.ad_ref) as { id?: string | null; type?: string | null; headline?: string | null; body?: string | null; url?: string | null; media?: string | null; at?: number }) : null; } catch { return null; } })();
  const fromAd = !!ad || /^ad:/.test(c.source ?? '');
  const sourceLabel = (c.source ?? '').replace(/^ad:\s*/, '').replace(/^link:\s*/, 'Link: ').replace(/^chat:?\s*/, 'Messaged us directly ');
  const foundCard = `<details class="card fold"><summary><h2>How they found us</h2><span class="hint">${fromAd ? '📣 ' + esc(ad?.headline || sourceLabel || 'An ad') : esc(sourceLabel) || 'Messaged us directly'}</span></summary><dl class="kv">
<dt>Came from</dt><dd>${fromAd ? '📣 <b>A Facebook / Instagram ad</b>' : esc(sourceLabel) || '<span class="muted">Messaged us directly</span>'}</dd>
${fromAd ? `<dt>Ad</dt><dd><b>${esc(ad?.headline || sourceLabel || 'Unknown')}</b>${ad?.type ? `<div class="muted">${esc(ad.type === 'ad' ? 'Paid ad' : ad.type === 'post' ? 'Boosted post' : ad.type)}${ad.media ? ' · ' + esc(ad.media) : ''}</div>` : ''}</dd>` : ''}
${ad?.body ? `<dt>Ad text</dt><dd class="muted clip" style="white-space:pre-line">${esc(ad.body)}</dd>` : ''}
${ad?.id ? `<dt>Ad links</dt><dd><a href="https://adsmanager.facebook.com/adsmanager/manage/ads?act=${AD_ACCOUNT}&selected_ad_ids=${encodeURIComponent(ad.id)}" target="_blank" rel="noopener">Open in Ads Manager</a>${ad.url ? ` · <a href="${esc(ad.url)}" target="_blank" rel="noopener">See the ad</a>` : ''}</dd>` : ''}
<dt>First message</dt><dd>${opts.stats?.first_text ? `“${esc(opts.stats.first_text.slice(0, 140))}”<div class="muted">${whenTime(c.created_at)}</div>` : whenTime(c.created_at)}</dd>
${fromAd && !ad ? '<dt></dt><dd class="muted" style="font-size:13px">The exact ad is saved for people who arrive from 23 Dec on.</dd>' : ''}
</dl></details>`;
  const s = opts.stats;
  const waited = s?.first_team_at && c.created_at ? Math.max(0, s.first_team_at - c.created_at) : null;
  const dur = (ms: number) => (ms < 3600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : ms < 48 * 3600_000 ? `${Math.round(ms / 3600_000)} h` : `${Math.round(ms / 86_400_000)} days`);
  const aiNotes = (() => {
    try {
      const j = JSON.parse(c.brain_notes || '{}') as Record<string, unknown>;
      const rows: [string, string][] = [['Business', 'business'], ['Needs', 'need'], ['Leaning to', 'plan'], ['Worries', 'worries']];
      return rows.filter(([, k]) => String(j[k] ?? '').trim()).map(([l, k]) => `<b>${l}:</b> ${esc(String(j[k]).slice(0, 200))}`).join('<br>');
    } catch { return ''; }
  })();
  const activityCard = `<details class="card fold"><summary><h2>Activity</h2><span class="hint">${s?.n_in ?? 0} from them${s?.last_in_at ? ' · last ' + whenTime(s.last_in_at) : ''}</span></summary><dl class="kv">
<dt>Messages</dt><dd><b>${s?.n_in ?? 0}</b> from them · ${s?.n_bot ?? 0} from the bot · ${s?.n_team ?? 0} from the team${s?.n_voice ? ` · 🎤 ${s.n_voice} voice note${s.n_voice > 1 ? 's' : ''}` : ''}${s?.n_files ? ` · 📎 ${s.n_files} file${s.n_files > 1 ? 's' : ''}` : ''}</dd>
<dt>Last message from them</dt><dd>${s?.last_in_at ? whenTime(s.last_in_at) + (opts.open24h ? ' <span class="muted">· you can reply freely (inside 24 h)</span>' : ' <span class="muted">· outside 24 h: only a template can reach them</span>') : '<span class="muted">Never</span>'}</dd>
<dt>Team first replied</dt><dd>${s?.first_team_at ? `${whenTime(s.first_team_at)}${waited !== null ? ` <span class="muted">· ${dur(waited)} after their first message</span>` : ''}` : '<span class="muted">Not yet</span>'}</dd>
<dt>Who is answering</dt><dd>${c.mode === 'human' && (c.human_until ?? 0) > opts.now ? '🙋 The team' : '🤖 The bot'}${(c as { status?: string }).status === 'done' ? ' · <span class="muted">chat marked done</span>' : ''}</dd>
${aiNotes ? `<dt>What the AI noted</dt><dd class="clip">${aiNotes}</dd>` : ''}
</dl></details>`;

  const notesCard = `<details class="card fold"${!!(c.notes ?? '').trim() ? ' open' : ''}><summary><h2>Notes</h2><span class="hint">${(c.notes ?? '').trim() ? '' : 'None yet'}</span></summary><p class="sub">Only the team sees these.</p>
<form method="post" action="/Ctrl/clients/${c.phone}/notes"><textarea class="in" name="notes" placeholder="e.g. Paying $25 a week for 4 weeks. Docs received 18 Dec. SIM: 078...">${esc(c.notes ?? '')}</textarea>
<div class="acts"><button class="btn small" type="submit">Save notes</button></div></form></details>`;

  const history = `<details class="card fold"${payments.length ? ' open' : ''}><summary><h2>Payments</h2><span class="hint">${payments.length ? `${payments.length} · ${money(total)} in total` : 'None yet'}</span></summary>${payments.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Date</th><th>For</th><th>Amount</th><th>How</th><th>Status</th></tr></thead><tbody>
${payments.map((x) => `<tr><td>${whenTime(x.settled_at ?? x.created_at)}</td><td>${esc(KINDS[x.kind] ?? x.kind)}<div class="muted">${esc(planLabel(x.plan))}</div></td><td><b>${money(x.amount)}</b></td><td>${esc(METHODS[x.method] ?? x.method)}${x.ecocash ? `<div class="muted">${esc(local(x.ecocash))}</div>` : ''}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}${x.recorded_by ? `<div class="muted">Recorded by ${esc(x.recorded_by)}</div>` : ''}</td><td>${chip(x.status === 'paid' ? { label: 'Paid', cls: 'ok' } : x.status === 'pending' ? { label: 'Waiting', cls: 'wait' } : { label: 'Not paid', cls: 'off' })}</td></tr>`).join('')}
</tbody></table></div>` : '<p class="empty">No payments yet.</p>'}</details>`;

  const danger = `<details class="card fold"${false ? ' open' : ''}><summary><h2>Other</h2><span class="hint">${'Block or erase'}</span></summary><div class="acts">
<form method="post" action="/Ctrl/clients/${c.phone}/${c.blocked ? 'unblock' : 'block'}"${c.blocked ? '' : ` data-confirm="Block ${esc(c.name || local(c.phone))}? The bot stops answering them and you get no alerts for them. Their messages still arrive in the inbox."`}><button class="btn small ghost" type="submit">${c.blocked ? 'Unblock' : 'Block (bot ignores them)'}</button></form>
<form method="post" action="/Ctrl/clients/${c.phone}/erase" data-confirm="Erase ${esc(c.name || local(c.phone))}'s chat history and details for good? Their payment records are kept for your accounts, without the number. This can't be undone."><button class="btn small danger" type="submit">Erase their data</button></form></div>
<p class="muted" style="margin-top:8px;font-size:13px">Erase is for someone who asks you to delete their information.</p></details>`;

  const body = `<div class="cols"><div style="display:grid;gap:18px">${foundCard}${activityCard}${infoCard}${notesCard}</div><div style="display:grid;gap:18px">${subCard}${history}${payCard}${danger}</div></div>`;
  return page({ user, title: c.name || local(c.phone), active: '/Ctrl/clients', intro: `${chip(st)} · +${esc(c.phone)}`, actions: `<div class="acts"><a class="btn ghost" href="/Ctrl/clients">All clients</a><a class="btn sand" href="/Ctrl/inbox?c=${c.phone}">Chat</a></div>`, body, extraCss: CSS });
}

// ---------- subscriptions ----------
export function subsPage(user: AdminUser, rows: (Sub & { name?: string | null; client_reminded_at?: number | null })[], now: number): string {
  const mrr = rows.reduce((a, r) => a + Number(r.monthly || 0), 0);
  const due = rows.filter((r) => r.paid_until - now <= SOON);
  const body = `
<div class="grid stats"><div class="stat"><div class="k">Live subscriptions</div><div class="v">${rows.length}</div></div><div class="stat"><div class="k">Monthly income</div><div class="v">${money(mrr)}</div></div><div class="stat${due.length ? ' hot' : ''}"><div class="k">Due in 3 days or overdue</div><div class="v">${due.length}</div></div></div>
<div class="card" style="padding:8px 8px 4px;margin-top:18px">${rows.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Client</th><th>Plan</th><th>Paid until</th><th>Reminder</th><th></th></tr></thead><tbody>
${rows.map((r) => { const st = clientStatus({ phone: r.phone, sub_until: r.paid_until } as ClientRow, now); return `<tr><td><a href="/Ctrl/clients/${r.phone}"><b>${esc(r.name || local(r.phone))}</b></a><div class="muted">+${esc(r.phone)}</div></td>
<td>${esc(planLabel(r.plan))}<div class="muted">${money(r.monthly)}/month</div></td>
<td><b>${harareDate(r.paid_until)}</b><div>${chip(st)}</div></td>
<td class="muted">${r.client_reminded_at ? 'Sent ' + whenTime(r.client_reminded_at) : 'Not sent'}</td>
<td><div class="acts"><a class="btn small" href="/Ctrl/clients/${r.phone}">Paid / manage</a>
<form method="post" action="/Ctrl/clients/${r.phone}/sub/remind?back=subs" data-confirm="Send ${esc(r.name || local(r.phone))} the WhatsApp reminder for ${money(r.monthly)}?"><button class="btn small sand" type="submit">Remind</button></form>
<a class="btn small ghost" href="/Ctrl/inbox?c=${r.phone}">Chat</a></div></td></tr>`; }).join('')}
</tbody></table></div>` : `<p class="empty">No live subscriptions yet. Open a client and press <b>Start monthly subscription</b> when their bot goes live, or send <b>live 0771234567</b> to the bot from your WhatsApp.</p>`}</div>`;
  return page({ user, title: 'Subscriptions', active: '/Ctrl/subs', intro: 'Live clients and their monthly fees. You get a WhatsApp reminder 3 days before a month runs out and on the day.', body, extraCss: CSS });
}

// ---------- payments ----------
export function paymentsPage(user: AdminUser, rows: Payment[], totals: { month: number; last30: number; all: number; monthly: number }, opts: { f: string }): string {
  const tabs: [string, string][] = [['paid', 'Paid'], ['all', 'Everything'], ['manual', 'Recorded by hand'], ['failed', 'Not paid']];
  const body = `
<div class="grid stats"><div class="stat"><div class="k">This month</div><div class="v">${money(totals.month)}</div></div><div class="stat"><div class="k">Last 30 days</div><div class="v">${money(totals.last30)}</div></div><div class="stat"><div class="k">All time</div><div class="v">${money(totals.all)}</div></div><div class="stat"><div class="k">Monthly fees, all time</div><div class="v">${money(totals.monthly)}</div></div></div>
<div class="filters" style="margin-top:18px">${tabs.map(([k, l]) => `<a href="/Ctrl/payments${k === 'paid' ? '' : '?f=' + k}" class="${opts.f === k ? 'on' : ''}">${l}</a>`).join('')}<a href="/Ctrl/payments.csv">Download CSV</a></div>
<div class="card" style="padding:8px 8px 4px">${rows.length ? `<div class="tscroll"><table class="tbl"><thead><tr><th>Date</th><th>Client</th><th>For</th><th>Amount</th><th>How</th><th>Status</th></tr></thead><tbody>
${rows.map((x) => `<tr><td>${whenTime(x.settled_at ?? x.created_at)}</td><td>${x.phone === 'erased' ? '<span class="muted">Erased</span>' : `<a href="/Ctrl/clients/${x.phone}"><b>${esc(x.name || local(x.phone))}</b></a>`}</td><td>${esc(KINDS[x.kind] ?? x.kind)}<div class="muted">${esc(planLabel(x.plan))}</div></td><td><b>${money(x.amount)}</b></td><td>${esc(METHODS[x.method] ?? x.method)}${x.reference ? `<div class="muted">ref ${esc(x.reference)}</div>` : ''}${x.recorded_by ? `<div class="muted">by ${esc(x.recorded_by)}</div>` : ''}</td><td>${chip(x.status === 'paid' ? { label: 'Paid', cls: 'ok' } : x.status === 'pending' ? { label: 'Waiting', cls: 'wait' } : { label: 'Not paid', cls: 'off' })}</td></tr>`).join('')}
</tbody></table></div>` : '<p class="empty">No payments here yet.</p>'}</div>`;
  return page({ user, title: 'Payments', active: '/Ctrl/payments', intro: 'Money in: EcoCash through the bot, and payments you recorded by hand.', body, extraCss: CSS });
}

/** CSV of payments for the accountant. */
export function paymentsCsv(rows: Payment[]): string {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['date', 'client', 'number', 'for', 'plan', 'amount_usd', 'method', 'status', 'reference', 'note', 'recorded_by'];
  return [head.join(','), ...rows.map((x) => [new Date(x.settled_at ?? x.created_at).toISOString(), x.name ?? '', x.phone, x.kind, planLabel(x.plan), Number(x.amount).toFixed(2), METHODS[x.method] ?? x.method, x.status, x.reference ?? '', x.note ?? '', x.recorded_by ?? ''].map(q).join(','))].join('\n') + '\n';
}
