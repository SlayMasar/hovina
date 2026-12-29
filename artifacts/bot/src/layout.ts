// The Hovina admin shell: sidebar navigation (a drawer on phones), page title, toasts and our own confirm pop-up.
import { can, type AdminUser } from './auth.ts';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const CSS = `
:root{--ink:#0A2A2F;--ink2:#123a40;--paper:#F3F0E8;--sand:#E3AE69;--bronze:#B07A45;--mute:#5f6763;--line:rgba(10,42,47,.13);--card:#FBF9F4;--white:#fff;--green:#1DAA61;--red:#b3261e}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--paper)}
body{font-family:'DM Sans',system-ui,sans-serif;color:var(--ink);min-height:100vh;-webkit-font-smoothing:antialiased}
a{color:inherit}
button,input,select,textarea{font:inherit;color:inherit}
.logo{font:800 24px 'Bricolage Grotesque',system-ui;letter-spacing:-.6px;display:inline-flex;align-items:flex-end;gap:3px;text-decoration:none}
.logo i{display:inline-block;width:10px;height:22px;background:var(--sand);border-radius:3px;margin-bottom:2px}
.shell{display:grid;grid-template-columns:250px 1fr;min-height:100vh}
.side{background:var(--ink);color:var(--paper);display:flex;flex-direction:column;position:sticky;top:0;height:100vh;padding:20px 14px}
.side .brand{display:flex;align-items:center;gap:10px;padding:4px 10px 22px}
.side .brand small{font:500 11px 'DM Mono',monospace;letter-spacing:1.6px;text-transform:uppercase;color:var(--sand);border:1px solid rgba(227,174,105,.4);border-radius:99px;padding:2px 8px}
.nav{flex:1;overflow-y:auto}
.nav h6{font:500 11px 'DM Mono',monospace;letter-spacing:1.6px;text-transform:uppercase;color:rgba(243,240,232,.45);padding:14px 12px 6px}
.nav a{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;text-decoration:none;font:500 15px 'DM Sans';color:rgba(243,240,232,.85)}
.nav a:hover{background:rgba(243,240,232,.07)}
.nav a.on{background:var(--sand);color:var(--ink);font-weight:700}
.nav a svg{width:20px;height:20px;flex:none}
.nav a .badge{margin-left:auto;background:var(--green);color:#fff;font:700 12px/20px 'DM Sans';min-width:22px;height:20px;border-radius:99px;text-align:center;padding:0 6px}
.nav a.on .badge{background:var(--ink);color:var(--sand)}
.me{border-top:1px solid rgba(243,240,232,.12);padding:14px 8px 0;display:flex;align-items:center;gap:10px}
.push{margin:0 4px 12px;display:flex;align-items:center;gap:8px;font:500 13px 'DM Sans';color:rgba(243,240,232,.8)}.push[hidden]{display:none}
.push button{border:1px solid rgba(243,240,232,.25);background:none;color:inherit;border-radius:99px;padding:6px 11px;font:600 12.5px 'DM Sans';cursor:pointer;white-space:nowrap}
.push button.main{flex:1;text-align:left}.push.on button.main{border-color:rgba(29,170,97,.6);color:#9be3bd}
.inbox-main>.pushbar{display:none}
.pushbar{display:flex;align-items:center;gap:12px;background:var(--ink);color:var(--paper);border-radius:16px;padding:12px 14px;margin:0 0 16px;font:500 14px/1.4 'DM Sans'}.pushbar[hidden]{display:none}
.pushbar p{flex:1;margin:0}.pushbar .btn{background:var(--sand);border-color:var(--sand);color:var(--ink);padding:8px 14px;font-size:14px}
.pushbar .x{border:0;background:none;color:rgba(243,240,232,.6);font-size:20px;line-height:1;cursor:pointer;padding:4px}
.av{flex:none;width:38px;height:38px;border-radius:50%;background:var(--sand);color:var(--ink);display:grid;place-items:center;font:800 16px 'Bricolage Grotesque',system-ui}
.me .who{min-width:0;flex:1}
.me .who b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me .who span{font-size:12px;color:rgba(243,240,232,.6)}
.me a{color:rgba(243,240,232,.7);font-size:13px;text-decoration:none;border:1px solid rgba(243,240,232,.25);border-radius:99px;padding:5px 10px;white-space:nowrap}
.mtop{display:none}
main{padding:30px 34px 60px;min-width:0}
.ph{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:22px;flex-wrap:wrap}
.ph h1{font:800 34px/1.05 'Bricolage Grotesque',system-ui;letter-spacing:-1.2px}
.ph p{color:var(--mute);margin-top:6px;font-size:15px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px}
.card h2{font:800 20px 'Bricolage Grotesque',system-ui;letter-spacing:-.4px;margin-bottom:4px}
.card .sub{color:var(--mute);font-size:14px;margin-bottom:14px}
.grid{display:grid;gap:16px}
.stats{grid-template-columns:repeat(4,1fr)}
.stat{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:18px 20px;text-decoration:none;display:block}
.stat .k{font:500 12px 'DM Mono',monospace;letter-spacing:1.2px;text-transform:uppercase;color:var(--mute)}
.stat .v{font:800 40px/1.1 'Bricolage Grotesque',system-ui;letter-spacing:-1px;margin-top:8px}
.stat.hot{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.stat.hot .k{color:var(--sand)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1.5px solid var(--ink);background:var(--ink);color:var(--paper);border-radius:99px;padding:10px 18px;font:700 15px 'DM Sans';cursor:pointer;text-decoration:none;white-space:nowrap}
.btn.ghost{background:transparent;color:var(--ink)}
.btn.small{padding:6px 12px;font-size:13px;font-weight:600}
.btn.danger{border-color:var(--red);color:var(--red);background:transparent}
.btn.sand{background:var(--sand);border-color:var(--sand);color:var(--ink)}
.btn:disabled{opacity:.5;cursor:default}
label.f{display:block;margin-bottom:14px}
label.f span{display:block;font:600 14px 'DM Sans';margin-bottom:6px}
label.f small{display:block;color:var(--mute);font-size:13px;margin-top:5px}
.in{width:100%;border:1.5px solid var(--line);background:var(--white);border-radius:14px;padding:12px 14px;font-size:16px;outline:none}
.in:focus{border-color:var(--ink);box-shadow:0 0 0 3px rgba(227,174,105,.35)}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.perms{display:grid;gap:8px;margin:6px 0 16px}
.perm{display:flex;gap:12px;align-items:flex-start;border:1.5px solid var(--line);background:var(--white);border-radius:14px;padding:12px 14px;cursor:pointer}
.perm input{width:20px;height:20px;margin-top:2px;accent-color:var(--ink);flex:none}
.perm b{display:block;font-size:15px}
.perm span{color:var(--mute);font-size:13px}
.chip{display:inline-block;font:600 12px 'DM Sans';border:1px solid var(--line);background:var(--white);border-radius:99px;padding:3px 10px;margin:2px 4px 2px 0}
.chip.owner{background:var(--sand);border-color:var(--sand)}
.chip.ok{background:#dff5e8;border-color:#bfe8d0}
.chip.wait{background:#fff3dc;border-color:#f2d9a8}
.chip.off{background:#eee;color:#777}
.tbl{width:100%;border-collapse:collapse}
.tbl th{text-align:left;font:500 12px 'DM Mono',monospace;letter-spacing:1px;text-transform:uppercase;color:var(--mute);padding:10px 12px;border-bottom:1px solid var(--line)}
.tbl td{padding:14px 12px;border-bottom:1px solid var(--line);vertical-align:top;font-size:15px}
.tbl td .muted{color:var(--mute);font-size:13px}
.acts{display:flex;gap:6px;flex-wrap:wrap}
.note{background:#fff3dc;border:1px solid #f2d9a8;border-radius:14px;padding:12px 14px;font-size:14px;margin-bottom:16px}
.linkbox{display:flex;gap:8px;align-items:center;background:var(--white);border:1.5px dashed var(--bronze);border-radius:14px;padding:10px 12px;margin:10px 0}
.linkbox code{flex:1;font:500 13px 'DM Mono',monospace;word-break:break-all}
#toast{position:fixed;left:50%;bottom:26px;transform:translate(-50%,20px);background:var(--ink);color:var(--paper);padding:12px 18px;border-radius:14px;font:500 15px 'DM Sans';opacity:0;transition:.25s;pointer-events:none;max-width:92vw;z-index:50;box-shadow:0 10px 30px rgba(0,0,0,.25)}
#toast.on{opacity:1;transform:translate(-50%,0)}
#toast.err{background:var(--red)}
.modal{position:fixed;inset:0;background:rgba(10,42,47,.55);display:none;align-items:center;justify-content:center;padding:16px;z-index:60}
.modal.on{display:flex}
.modal .box{background:var(--card);border-radius:22px;max-width:420px;width:100%;padding:24px;box-shadow:0 30px 80px rgba(0,0,0,.35)}
.modal .box p{font:600 17px/1.4 'DM Sans';margin-bottom:18px}
.modal .box .acts{justify-content:flex-end}
@media(max-width:900px){
  .shell{grid-template-columns:1fr}
  .side{position:fixed;inset:0 auto 0 0;width:270px;z-index:40;transform:translateX(-100%);transition:transform .25s;box-shadow:0 0 40px rgba(0,0,0,.3)}
  .side.open{transform:none}
  .scrim{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:39;display:none}
  .scrim.on{display:block}
  .mtop{display:flex;position:sticky;top:0;z-index:30;background:var(--ink);color:var(--paper);align-items:center;gap:12px;padding:12px 16px}
  .mtop{padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top))}
  .mtop button{width:40px;height:40px;border-radius:12px;background:rgba(243,240,232,.08);border:0;color:var(--paper);cursor:pointer;position:relative;display:grid;place-items:center;flex:none}
  .mtop button svg{width:22px;height:22px}
  .mtop .dot{position:absolute;top:7px;right:7px;width:9px;height:9px;border-radius:50%;background:var(--green);box-shadow:0 0 0 2px var(--ink);display:none}
  .mtop .logo{font-size:22px}
  main{padding:20px 16px 50px}
  .ph h1{font-size:28px}
  .stats{grid-template-columns:1fr 1fr}
  .row2{grid-template-columns:1fr}
  .tbl thead{display:none}
  .tbl tr{display:block;border-bottom:1px solid var(--line);padding:10px 0}
  .tbl td{display:block;border:0;padding:4px 2px}
}
`;

export const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=DM+Mono:wght@500&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">';

export const head = (title: string, extraCss = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#0A2A2F"><link rel="manifest" href="/Ctrl/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes">
<title>${esc(title)} · Hovina Admin</title>${FONTS}<style>${CSS}${extraCss}</style></head>`;

const I = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  home: I('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  inbox: I('<path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>'),
  links: I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  team: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>'),
  account: I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  clients: I('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2.5"/><path d="M5.5 16.5a3.5 3.5 0 0 1 7 0M14 9h4M14 13h4"/>'),
  subs: I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 15l2.5 2.5L16 13"/>'),
  money: I('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9v6M18 9v6"/>'),
};

/** The admin menu. A new feature adds a line here with the permission it needs. */
const NAV: { group: string; items: { href: string; label: string; icon: keyof typeof ICONS; perm?: string; badge?: string }[] }[] = [
  { group: 'Overview', items: [{ href: '/Ctrl', label: 'Dashboard', icon: 'home' }] },
  { group: 'Customers', items: [
    { href: '/Ctrl/inbox', label: 'Inbox', icon: 'inbox', perm: 'inbox', badge: 'needs' },
    { href: '/Ctrl/clients', label: 'Clients', icon: 'clients', perm: 'clients' },
    { href: '/Ctrl/subs', label: 'Subscriptions', icon: 'subs', perm: 'clients', badge: 'due' },
    { href: '/Ctrl/payments', label: 'Payments', icon: 'money', perm: 'clients' },
    { href: '/Ctrl/links', label: 'Ad links & leads', icon: 'links', perm: 'ad_links' },
    { href: '/Ctrl/connect', label: 'Connected numbers', icon: 'links', perm: 'clients' },
    { href: '/Ctrl/catalog', label: 'Catalogues', icon: 'subs', perm: 'clients' },
  ] },
  { group: 'Admin', items: [
    { href: '/Ctrl/team', label: 'Team', icon: 'team', perm: 'team' },
    { href: '/Ctrl/account', label: 'My account', icon: 'account' },
  ] },
];

export function page(opts: { user: AdminUser; title: string; active: string; body: string; intro?: string; actions?: string; extraCss?: string; script?: string; bare?: boolean; mainClass?: string }): string {
  const u = opts.user;
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(u, i.perm)) }))
    .filter((g) => g.items.length)
    .map((g) => `<h6>${g.group}</h6>` + g.items.map((i) => `<a href="${i.href}" class="${opts.active === i.href ? 'on' : ''}">${ICONS[i.icon]}<span>${i.label}</span>${i.badge ? `<span class="badge" data-badge="${i.badge}" hidden></span>` : ''}</a>`).join(''))
    .join('');
  const initial = (u.name || u.email).trim()[0]?.toUpperCase() ?? '?';
  return `${head(opts.title, opts.extraCss)}<body>
<div class="mtop"><button type="button" id="menu" aria-label="Menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg><span class="dot" id="mdot"></span></button><a class="logo" href="/Ctrl" style="color:var(--paper)">Hovina<i></i></a></div>
<div class="scrim" id="scrim"></div>
<div class="shell">
<aside class="side" id="side">
  <div class="brand"><a class="logo" href="/Ctrl" style="color:var(--paper)">Hovina<i></i></a><small>Admin</small></div>
  <nav class="nav">${nav}</nav>
  ${can(u, 'inbox') ? '<div class="push" id="push" hidden><button type="button" class="main" id="push-main"></button><button type="button" id="push-off" hidden>Turn off</button></div>' : ''}
  <div class="me"><div class="av">${esc(initial)}</div><div class="who"><b>${esc(u.name)}</b><span>${u.role === 'owner' ? 'Owner' : 'Team'}</span></div><a href="/Ctrl/logout">Log out</a></div>
</aside>
<main${opts.mainClass ? ` class="${opts.mainClass}"` : ''}>${can(u, 'inbox') ? '<div class="pushbar" id="pushbar" hidden><p id="pushbar-t">Get a drop-down notification on this device for every new message, even with the browser closed.</p><button type="button" class="btn" id="pushbar-on">Turn on</button><button type="button" class="x" id="pushbar-x" aria-label="Not now">×</button></div>' : ''}${opts.bare ? opts.body : `<div class="ph"><div><h1>${esc(opts.title)}</h1>${opts.intro ? `<p>${opts.intro}</p>` : ''}</div>${opts.actions ?? ''}</div>${opts.body}`}</main>
</div>
<div id="toast"></div>
<div class="modal" id="confirm"><div class="box"><p id="confirm-q"></p><div class="acts"><button class="btn ghost" type="button" id="confirm-no">Cancel</button><button class="btn" type="button" id="confirm-yes">Yes</button></div></div></div>
<script>${SHELL_JS(can(u, 'inbox'))}</script>${opts.script ? `<script>${opts.script}</script>` : ''}
</body></html>`;
}

const SHELL_JS = (inbox: boolean) => `
(function(){
  var side=document.getElementById('side'),scrim=document.getElementById('scrim');
  function nav(o){side.classList.toggle('open',o);scrim.classList.toggle('on',o);}
  document.getElementById('menu').onclick=function(){nav(true)};scrim.onclick=function(){nav(false)};
  window.toast=function(m,err){var t=document.getElementById('toast');t.textContent=m;t.className=err?'on err':'on';clearTimeout(t._h);t._h=setTimeout(function(){t.className=err?'err':''},err?6000:3200);};
  var q=new URLSearchParams(location.search);
  if(q.get('ok')||q.get('err')){toast(q.get('ok')||q.get('err'),!!q.get('err'));q.delete('ok');q.delete('err');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:''));}
  // Our own confirm pop-up: data-confirm="Question?" on a form or button.
  var modal=document.getElementById('confirm'),pending=null;
  window.mjConfirm=function(msg){return new Promise(function(res){document.getElementById('confirm-q').textContent=msg;modal.classList.add('on');pending=res;});};
  function close(v){modal.classList.remove('on');if(pending){pending(v);pending=null;}}
  document.getElementById('confirm-yes').onclick=function(){close(true)};document.getElementById('confirm-no').onclick=function(){close(false)};
  modal.onclick=function(e){if(e.target===modal)close(false)};
  document.addEventListener('submit',function(e){var f=e.target,b=e.submitter,msg=(b&&b.getAttribute('data-confirm'))||f.getAttribute('data-confirm');
    if(!msg||f._ok)return;e.preventDefault();mjConfirm(msg).then(function(y){if(!y)return;f._ok=1;if(b&&b.name){var h=document.createElement('input');h.type='hidden';h.name=b.name;h.value=b.value;f.appendChild(h);}f.submit();});},true);
  document.querySelectorAll('[data-copy]').forEach(function(b){b.onclick=function(){navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function(){toast('Copied')});};});
  ${inbox ? `
  var lastNeeds=null;
  // One short "ding" per new waiting chat. One sound engine for the page (not a new one each time), started on the first tap
  // (phones only allow sound after a tap), a fade-out so it ends on its own, and a hard stop by timer too: a phone that freezes
  // the page's clock in the background can otherwise leave the tone playing.
  var actx=null,lastBeep=0;
  function ac(){if(!actx){try{actx=new (window.AudioContext||window.webkitAudioContext)();}catch(_){actx=null;}}return actx;}
  function wake(){var a=ac();if(a&&a.state==='suspended'&&a.resume)a.resume().catch(function(){});}
  ['pointerdown','keydown','touchstart'].forEach(function(ev){document.addEventListener(ev,wake,{passive:true});});
  function beep(){
    var now=Date.now();if(now-lastBeep<4000)return;
    var a=ac();if(!a||a.state!=='running')return;lastBeep=now;
    try{var t=a.currentTime,o=a.createOscillator(),g=a.createGain();o.type='sine';
      o.frequency.setValueAtTime(880,t);o.frequency.setValueAtTime(1320,t+.09);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.09,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.24);
      o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+.26);
      setTimeout(function(){try{g.gain.value=0;o.stop();}catch(_){}try{o.disconnect();g.disconnect();}catch(_){}},450);
    }catch(_){}
  }
  function counts(){fetch('/Ctrl/api/counts').then(function(r){return r.ok?r.json():null}).then(function(j){if(!j)return;var n=j.needs||0;
    document.querySelectorAll('[data-badge=needs]').forEach(function(b){b.textContent=n;b.hidden=!n;});var dd=j.due||0;document.querySelectorAll('[data-badge=due]').forEach(function(b){b.textContent=dd;b.hidden=!dd;});document.getElementById('mdot').style.display=n?'block':'none';
    if(lastNeeds!==null&&n>lastNeeds){beep();if(document.hidden&&!window.__pushOn&&window.Notification&&Notification.permission==='granted'){try{new Notification('Hovina: a customer is waiting',{body:n+' chat'+(n>1?'s':'')+' need a reply',tag:'hovina-waiting'});}catch(_){}}}
    lastNeeds=n;document.title=(n?'('+n+') ':'')+document.title.replace(/^\\(\\d+\\) /,'');}).catch(function(){});}
  counts();setInterval(counts,8000);
  // Drop-down notifications (web push): work with the browser closed, one per new message.
  (function(){
    var box=document.getElementById('push'),main=document.getElementById('push-main'),off=document.getElementById('push-off'),
        bar=document.getElementById('pushbar'),barT=document.getElementById('pushbar-t'),barOn=document.getElementById('pushbar-on');
    if(!box||!bar)return;
    var ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    var installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
    var ok='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
    var reg=null,sub=null,busy=false;
    window.hvPush={on:false,blocked:false,turnOn:function(){turnOn()}};
    function hide(){try{return localStorage.getItem('hv-push-later')==='1'}catch(_){return false}}
    if(!ok){
      if(ios&&!installed&&!hide()){barT.textContent='To get notifications on iPhone: tap Share, then "Add to Home Screen", and open Hovina from there.';barOn.hidden=true;bar.hidden=false;}
      return;
    }
    function u8(s){s=s.replace(/-/g,'+').replace(/_/g,'/');var r=atob(s+'==='.slice((s.length+3)%4)),a=new Uint8Array(r.length);for(var i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return a;}
    function send(action,s){var j=s.toJSON();return fetch('/Ctrl/api/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:action,endpoint:j.endpoint,keys:j.keys,device:navigator.userAgent.slice(0,120)})}).then(function(r){return r.json()});}
    function ui(){
      var on=!!sub&&Notification.permission==='granted';window.__pushOn=on;
      box.hidden=false;box.classList.toggle('on',on);off.hidden=!on;
      main.textContent=on?'🔔 Notifications on · test':(Notification.permission==='denied'?'🔕 Notifications blocked':'🔕 Turn on notifications');
      bar.hidden=on||hide()||Notification.permission==='denied';
      window.hvPush.on=on;window.hvPush.blocked=Notification.permission==='denied';document.dispatchEvent(new Event('hvpush'));
    }
    function turnOn(){
      if(busy)return;busy=true;
      Notification.requestPermission().then(function(p){
        if(p!=='granted'){toast('Notifications are blocked for this site. Allow them in the browser’s site settings, then try again.');return null;}
        return fetch('/Ctrl/api/push').then(function(r){return r.json()}).then(function(j){
          if(!j.key){toast('Notifications are not set up on the server yet.');return null;}
          return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(j.key)});
        });
      }).then(function(s){if(!s)return;sub=s;return send('on',s).then(function(){return send('test',s)}).then(function(){toast('Notifications are on. A test one is on its way.')});})
      .catch(function(){toast('Could not turn notifications on. In a private (incognito) tab they never work: open the admin in a normal tab and try again.')}).then(function(){busy=false;ui();});
    }
    navigator.serviceWorker.register('/Ctrl/sw.js',{scope:'/Ctrl/'}).then(function(r){reg=r;return r.pushManager.getSubscription();})
      .then(function(s){sub=s;if(s&&Notification.permission==='granted')send('on',s).catch(function(){});ui();}).catch(function(){});
    main.onclick=function(){
      if(sub&&Notification.permission==='granted'){send('test',sub).then(function(j){toast(j&&j.sent?'Test sent. It should drop down in a moment.':'The test did not go through. Turn notifications off and on again.');});}
      else if(Notification.permission==='denied'){toast('Notifications are blocked for this site. Allow them in the browser’s site settings.');}
      else turnOn();
    };
    barOn.onclick=turnOn;
    document.getElementById('pushbar-x').onclick=function(){try{localStorage.setItem('hv-push-later','1')}catch(_){}bar.hidden=true;};
    off.onclick=function(){if(!sub)return;var s=sub;send('off',s).catch(function(){}).then(function(){return s.unsubscribe()}).then(function(){sub=null;ui();toast('Notifications are off on this device.');});};
  })();` : ''}
})();`;
