// Admin pages: sign in, set a password (owner setup, invite, reset), dashboard, team, my account, ad links.
import { PERMISSIONS, permsOf, type AdminUser } from './auth.ts';
import { esc, head, page } from './layout.ts';

const AUTH_CSS = `
body{background:var(--ink)}
.auth{min-height:100vh;display:grid;grid-template-columns:1.05fr 1fr}
.auth .art{position:relative;overflow:hidden;padding:48px;color:var(--paper);display:flex;flex-direction:column;justify-content:space-between}
.auth .art h2{font:800 54px/.98 'Bricolage Grotesque',system-ui;letter-spacing:-2px;max-width:520px}
.auth .art h2 span{background:var(--sand);color:var(--ink);padding:0 12px 6px;border-radius:12px;display:inline-block;transform:rotate(-2deg)}
.auth .art p{color:rgba(243,240,232,.7);font-size:17px;max-width:440px;line-height:1.5;margin-top:18px}
.auth .art .sun{position:absolute;right:-160px;bottom:-200px;width:620px;opacity:.12}
.auth .form{background:var(--paper);display:flex;align-items:center;justify-content:center;padding:40px 22px}
.auth .box{width:100%;max-width:400px}
.auth .box h1{font:800 34px 'Bricolage Grotesque',system-ui;letter-spacing:-1.2px;margin-bottom:6px}
.auth .box .lead{color:var(--mute);margin-bottom:26px;line-height:1.5}
.auth .err{background:#fde7e4;color:#8c1d18;border:1px solid #f6c6bf;border-radius:14px;padding:11px 14px;margin-bottom:16px;font-size:14px}
.auth .okk{background:#dff5e8;border:1px solid #bfe8d0;border-radius:14px;padding:11px 14px;margin-bottom:16px;font-size:14px}
.pw{position:relative}
.pw button{position:absolute;right:8px;top:50%;transform:translateY(-50%);background:none;border:0;color:var(--mute);font:600 13px 'DM Sans';cursor:pointer;padding:6px}
.auth .btn{width:100%;padding:14px;font-size:16px;margin-top:6px}
.auth .alt{margin-top:22px;padding-top:18px;border-top:1px solid var(--line);color:var(--mute);font-size:14px;line-height:1.55}
.auth .alt a{color:var(--ink);font-weight:700}
.forgot{display:block;text-align:right;font-size:13px;color:var(--mute);margin:-6px 0 14px;cursor:pointer;background:none;border:0;width:100%}
#forgot-help{display:none}
@media(max-width:860px){.auth{grid-template-columns:1fr}.auth .art{padding:28px 22px 26px;min-height:0}.auth .art h2{font-size:34px}.auth .art p{display:none}.auth .art .sun{width:360px;right:-120px;bottom:-160px}.auth .art .foot{display:none}}
`;

const SUN = `<svg class="sun" viewBox="0 0 200 200" fill="none" stroke="#E3AE69" stroke-width="7" stroke-linecap="round">${Array.from({ length: 13 }, (_, i) => {
  const a = Math.PI * (i / 12);
  return `<path d="M${100 - Math.cos(a) * 46} ${150 - Math.sin(a) * 46}L${100 - Math.cos(a) * 92} ${150 - Math.sin(a) * 92}"/>`;
}).join('')}<path d="M60 150a40 40 0 0 1 80 0"/></svg>`;

function authShell(title: string, inner: string, script = ''): string {
  return `${head(title, AUTH_CSS)}<body><div class="auth">
<div class="art"><a class="logo" href="/" style="color:var(--paper);font-size:30px">Hovina<i></i></a>
<div><h2>Everything for your <span>business</span>, in one place.</h2><p>Customer chats from WhatsApp, leads from your ads, and your team: all in the Hovina admin.</p></div>
<div class="foot" style="font:500 13px 'DM Mono',monospace;letter-spacing:1px;color:rgba(243,240,232,.5)">HOVINA.CO.ZW · ADMIN</div>${SUN}</div>
<div class="form"><div class="box">${inner}</div></div></div>
<script>document.querySelectorAll('.pw button').forEach(function(b){b.onclick=function(){var i=b.previousElementSibling;i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'Show':'Hide';};});${script}</script></body></html>`;
}

const pwField = (name: string, label: string, auto: string, hint = '') =>
  `<label class="f"><span>${label}</span><div class="pw"><input class="in" type="password" name="${name}" autocomplete="${auto}" required minlength="${name === 'password' && auto === 'current-password' ? 1 : 10}"><button type="button">Show</button></div>${hint ? `<small>${hint}</small>` : ''}</label>`;

export function loginPage(opts: { error?: string; ok?: string; email?: string; botNumber: string }): string {
  return authShell('Sign in', `
<h1>Sign in</h1><p class="lead">Welcome back. Sign in to the Hovina admin.</p>
${opts.error ? `<div class="err">${esc(opts.error)}</div>` : ''}${opts.ok ? `<div class="okk">${esc(opts.ok)}</div>` : ''}
<form method="post" action="/Ctrl/login">
<label class="f"><span>Email</span><input class="in" type="email" name="email" autocomplete="username" required value="${esc(opts.email ?? '')}" autofocus></label>
${pwField('password', 'Password', 'current-password')}
<button type="button" class="forgot" id="forgot">Forgot password?</button>
<div class="note" id="forgot-help">Send <b>login</b> to the Hovina WhatsApp from the number on your account and you'll get a one-time sign-in link. You can then set a new password under <b>My account</b>. Or ask the owner for a reset link.</div>
<button class="btn" type="submit">Sign in</button></form>
<div class="alt">On your phone? <a href="https://wa.me/${esc(opts.botNumber)}?text=login">Sign in with WhatsApp</a> instead: you'll get a one-time link.</div>`,
  `document.getElementById('forgot').onclick=function(){var h=document.getElementById('forgot-help');h.style.display=h.style.display==='block'?'none':'block';};`);
}

/** Owner setup (first account), accepting an invite, or a password reset. */
export function setPasswordPage(opts: { kind: 'setup' | 'join' | 'reset'; token: string; name?: string; email?: string; phone?: string; error?: string }): string {
  const t = { setup: ['Create the owner account', 'This is the first account for the Hovina admin. It can do everything, including adding your team.'], join: [`Welcome${opts.name ? ', ' + esc(opts.name.split(' ')[0]) : ''}`, "You've been added to the Hovina admin. Choose a password to finish setting up your account."], reset: ['Set a new password', 'Choose a new password for your account.'] }[opts.kind];
  return authShell(t[0].replace(/<[^>]+>/g, ''), `
<h1>${t[0]}</h1><p class="lead">${t[1]}</p>${opts.error ? `<div class="err">${esc(opts.error)}</div>` : ''}
<form method="post">
<input type="hidden" name="t" value="${esc(opts.token)}">
${opts.kind === 'setup' ? `<label class="f"><span>Your name</span><input class="in" name="name" required value="${esc(opts.name ?? '')}" autocomplete="name"></label>
<label class="f"><span>Email</span><input class="in" type="email" name="email" required value="${esc(opts.email ?? '')}" autocomplete="username"></label>` :
  `<label class="f"><span>Email</span><input class="in" type="email" value="${esc(opts.email ?? '')}" disabled></label>`}
${pwField('password', 'Password', 'new-password', 'At least 10 characters, with letters and a number.')}
${pwField('password2', 'Type it again', 'new-password')}
<button class="btn" type="submit">${opts.kind === 'setup' ? 'Create account' : 'Save password'}</button></form>`);
}

export function messagePage(title: string, body: string, botNumber: string): string {
  return authShell(title, `<h1>${esc(title)}</h1><p class="lead">${body}</p><a class="btn" href="/Ctrl/login">Go to sign in</a><div class="alt">Need a new link? Send <b>login</b> to the <a href="https://wa.me/${esc(botNumber)}?text=login">Hovina WhatsApp</a>, or ask the owner.</div>`);
}

// ---------- dashboard ----------
export function dashboardPage(user: AdminUser, d: { needs: number; leads7: number; chatsToday: number; team: number; recent: { phone: string; name: string | null; last_text: string | null; last_at: number; lead: number }[]; canInbox: boolean; canTeam: boolean; biz?: { live: number; due: number; month: number } }): string {
  const hour = (new Date(Date.now() + 2 * 3600_000)).getUTCHours();
  const hi = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const stat = (k: string, v: number, href: string, hot = false) => `<a class="stat${hot ? ' hot' : ''}" href="${href}"><div class="k">${k}</div><div class="v">${v}</div></a>`;
  const body = `
<div class="grid stats">
${d.canInbox ? stat('Needs a reply', d.needs, '/Ctrl/inbox', d.needs > 0) + stat('New leads · 7 days', d.leads7, '/Ctrl/inbox?f=leads') + stat('Chats today', d.chatsToday, '/Ctrl/inbox?f=all') : ''}
${d.biz ? stat('Money in this month ($)', Math.round(d.biz.month), '/Ctrl/payments') + stat('Live subscriptions', d.biz.live, '/Ctrl/subs') + stat('Monthly fees due in 3 days', d.biz.due, '/Ctrl/subs', d.biz.due > 0) : ''}
${d.canTeam ? stat('Team members', d.team, '/Ctrl/team') : ''}
</div>
${d.canInbox ? `<div class="card" style="margin-top:18px"><h2>Latest chats</h2><p class="sub">The five most recent WhatsApp conversations.</p>
${d.recent.length ? `<div class="recent">${d.recent.map((r) => `<a href="/Ctrl/inbox?c=${r.phone}"><div class="av" style="background:var(--ink);color:var(--sand)">${esc((r.name || '+')[0].toUpperCase())}</div><div class="mid"><b>${esc(r.name || '+' + r.phone)}</b>${r.lead ? ' <span class="chip owner">Lead</span>' : ''}<div class="muted">${esc((r.last_text ?? '').slice(0, 90))}</div></div><div class="muted when">${new Date(r.last_at).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></a>`).join('')}</div>` : '<p class="sub">No chats yet. When someone messages the Hovina WhatsApp, it shows up here.</p>'}</div>` : ''}
${!d.canInbox && !d.canTeam ? '<div class="card"><h2>Nothing to show yet</h2><p class="sub">Your account has no permissions yet. Ask the owner to give you access to the parts you work on.</p></div>' : ''}`;
  return page({ user, title: `${hi}, ${user.name.split(' ')[0]}`, active: '/Ctrl', intro: 'Here is what is happening at Hovina today.', body, extraCss: `
.recent a{display:flex;gap:12px;align-items:center;padding:12px 4px;border-top:1px solid var(--line);text-decoration:none}
.recent .mid{flex:1;min-width:0}.recent .mid .muted{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--mute);font-size:14px}
.recent .when{font-size:13px;color:var(--mute);white-space:nowrap}` });
}

// ---------- team ----------
export function teamPage(user: AdminUser, members: AdminUser[], opts: { newLink?: { name: string; phone: string | null; url: string; kind: 'invite' | 'reset' }; editId?: number }): string {
  const permBoxes = (checked: string[]) => `<div class="perms">${PERMISSIONS.map((p) => `<label class="perm"><input type="checkbox" name="perm" value="${p.key}"${checked.includes(p.key) ? ' checked' : ''}><div><b>${p.label}</b><span>${p.desc}</span></div></label>`).join('')}</div>`;
  const status = (m: AdminUser) => !m.is_active ? '<span class="chip off">Switched off</span>' : !m.password_hash ? '<span class="chip wait">Invited</span>' : '<span class="chip ok">Active</span>';
  const when = (t: number) => (t ? new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never');
  const nl = opts.newLink;
  const msg = nl ? `Hi ${nl.name.split(' ')[0]}, ${nl.kind === 'invite' ? "you've been added to the Hovina admin. Set your password here" : 'here is your link to set a new Hovina admin password'}: ${nl.url}` : '';
  const linkCard = nl ? `<div class="card" style="margin-bottom:18px;border-color:var(--bronze)"><h2>${nl.kind === 'invite' ? `Invite link for ${esc(nl.name)}` : `Password link for ${esc(nl.name)}`}</h2>
<p class="sub">Send this to ${esc(nl.name.split(' ')[0])}. It works once and expires in 7 days.</p>
<div class="linkbox"><code>${esc(nl.url)}</code><button class="btn small" type="button" data-copy="${esc(nl.url)}">Copy</button></div>
${nl.phone ? `<a class="btn sand small" href="https://wa.me/${esc(nl.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Send it on WhatsApp</a>` : ''}</div>` : '';
  const rows = members.map((m) => {
    const isOwner = m.role === 'owner', self = m.id === user.id;
    const chips = isOwner ? '<span class="chip owner">Owner · everything</span>' : (permsOf(m).length ? permsOf(m).map((k) => `<span class="chip">${esc(PERMISSIONS.find((p) => p.key === k)?.label ?? k)}</span>`).join('') : '<span class="muted">No access yet</span>');
    const edit = !isOwner && opts.editId === m.id ? `<tr><td colspan="4" style="background:var(--white)"><form method="post" action="/Ctrl/team/${m.id}/edit">
<div class="row2"><label class="f"><span>Name</span><input class="in" name="name" value="${esc(m.name)}" required></label><label class="f"><span>WhatsApp number</span><input class="in" name="phone" value="${esc(m.phone ?? '')}" inputmode="tel" placeholder="263 77 123 4567"></label></div>
<span style="font:600 14px 'DM Sans'">What can ${esc(m.name.split(' ')[0])} do?</span>${permBoxes(permsOf(m))}
<div class="acts"><button class="btn" type="submit">Save</button><a class="btn ghost" href="/Ctrl/team">Cancel</a></div></form></td></tr>` : '';
    return `<tr><td><b>${esc(m.name)}</b>${self ? ' <span class="muted">(you)</span>' : ''}<div class="muted">${esc(m.email)}${m.phone ? ' · +' + esc(m.phone) : ''}</div></td>
<td>${chips}</td><td>${status(m)}<div class="muted">Last sign-in: ${when(m.last_login_at)}</div></td>
<td>${isOwner ? '' : `<div class="acts"><a class="btn small ghost" href="/Ctrl/team?edit=${m.id}">Edit</a>
<form method="post" action="/Ctrl/team/${m.id}/link"><button class="btn small ghost" type="submit">${m.password_hash ? 'Reset password' : 'New invite link'}</button></form>
<form method="post" action="/Ctrl/team/${m.id}/${m.is_active ? 'off' : 'on'}"${m.is_active ? ` data-confirm="Switch off ${esc(m.name)}? They are signed out and can't sign in until you switch them back on."` : ''}><button class="btn small ghost" type="submit">${m.is_active ? 'Switch off' : 'Switch on'}</button></form>
<form method="post" action="/Ctrl/team/${m.id}/remove" data-confirm="Remove ${esc(m.name)} from the team for good?"><button class="btn small danger" type="submit">Remove</button></form></div>`}</td></tr>${edit}`;
  }).join('');
  const body = `${linkCard}
<div class="card" style="padding:8px 8px 4px"><table class="tbl"><thead><tr><th>Person</th><th>Can do</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="card" style="margin-top:18px" id="add"><h2>Add a team member</h2><p class="sub">They get a link to choose their own password. Tick only what they need; you can change it any time.</p>
<form method="post" action="/Ctrl/team/add">
<div class="row2"><label class="f"><span>Name</span><input class="in" name="name" required autocomplete="off"></label><label class="f"><span>Email</span><input class="in" type="email" name="email" required autocomplete="off"></label></div>
<label class="f"><span>WhatsApp number</span><input class="in" name="phone" inputmode="tel" placeholder="263 77 123 4567"><small>Optional. Used for "Sign in with WhatsApp" and, with Inbox access, alerts when a customer is waiting.</small></label>
<span style="font:600 14px 'DM Sans'">Permissions</span>${permBoxes(['inbox'])}
<button class="btn" type="submit">Add and get invite link</button></form></div>`;
  return page({ user, title: 'Team', active: '/Ctrl/team', intro: 'Who can use the Hovina admin, and what each person can do.', actions: '<a class="btn sand" href="#add">+ Add member</a>', body });
}

// ---------- my account ----------
export function accountPage(user: AdminUser, sessions: number): string {
  const body = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));align-items:start">
<div class="card"><h2>Profile</h2><p class="sub">${user.role === 'owner' ? 'You are the owner: you can do everything.' : 'Your name and number as the team sees them.'}</p>
<form method="post" action="/Ctrl/account/profile">
<label class="f"><span>Name</span><input class="in" name="name" value="${esc(user.name)}" required></label>
${user.role === 'owner' ? `<label class="f"><span>Email</span><input class="in" type="email" name="email" value="${esc(user.email)}" required></label>` : `<label class="f"><span>Email</span><input class="in" value="${esc(user.email)}" disabled><small>Ask the owner to change your email.</small></label>`}
<label class="f"><span>WhatsApp number</span><input class="in" name="phone" value="${esc(user.phone ?? '')}" inputmode="tel" placeholder="263 77 123 4567"><small>For "Sign in with WhatsApp" and inbox alerts.</small></label>
<button class="btn" type="submit">Save</button></form></div>
<div class="card"><h2>Password</h2><p class="sub">Use at least 10 characters, with letters and a number.</p>
<form method="post" action="/Ctrl/account/password">
<label class="f"><span>Current password</span><input class="in" type="password" name="current" autocomplete="current-password"><small>Leave empty if you signed in with a WhatsApp link to reset it.</small></label>
<label class="f"><span>New password</span><input class="in" type="password" name="password" autocomplete="new-password" required minlength="10"></label>
<label class="f"><span>Type it again</span><input class="in" type="password" name="password2" autocomplete="new-password" required minlength="10"></label>
<button class="btn" type="submit">Change password</button></form></div>
<div class="card"><h2>Signed-in devices</h2><p class="sub">You are signed in on ${sessions} device${sessions === 1 ? '' : 's'}.</p>
<form method="post" action="/Ctrl/account/signout-others" data-confirm="Sign out everywhere else?"><button class="btn ghost" type="submit">Sign out other devices</button></form></div>
</div>`;
  return page({ user, title: 'My account', active: '/Ctrl/account', body });
}

// ---------- ad links ----------
export function linksPage(user: AdminUser, bot: string, sources: { source: string; n: number }[]): string {
  const phrases = [['Website ads', "Hi Hovina, I'd like a website"], ['WhatsApp bot ads', "Hi Hovina, I'd like a WhatsApp bot"], ['Web app / system ads', "Hi Hovina, I'd like a web app or system"], ['Video ads', "Hi Hovina, I'd like a video"]];
  const body = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));align-items:start">
<div class="card"><h2>Links for ads and posts</h2><p class="sub">When someone taps one, WhatsApp opens with the message already typed. The bot thanks them, asks about their business, tags the chat as a lead and alerts the team, then leaves the reply to you.</p>
${phrases.map(([l, t]) => { const u = `https://wa.me/${bot}?text=${encodeURIComponent(t)}`; return `<b style="display:block;margin-top:14px">${l}</b><div class="linkbox"><code>${esc(u)}</code><button class="btn small" type="button" data-copy="${esc(u)}">Copy</button></div>`; }).join('')}
<p class="sub" style="margin-top:14px">Facebook and Instagram "Send WhatsApp message" ads are recognised by themselves and tagged with the ad's headline.</p></div>
<div class="card"><h2>Leads by source</h2><p class="sub">Where your leads came from, all time.</p>
${sources.length ? `<table class="tbl"><tbody>${sources.map((s) => `<tr><td>${esc(s.source)}</td><td style="text-align:right;font-weight:800">${s.n}</td></tr>`).join('')}</tbody></table>` : '<p class="sub">No leads yet.</p>'}</div></div>`;
  return page({ user, title: 'Ad links & leads', active: '/Ctrl/links', body });
}
