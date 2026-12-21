// The Inbox: chat list and conversation side by side on a computer, one at a time on a phone (full screen, WhatsApp-like).
import type { AdminUser } from './auth.ts';
import { page } from './layout.ts';

const CSS = String.raw`
main.inbox-main{padding:22px 26px}
.ib{display:grid;grid-template-columns:minmax(300px,370px) minmax(0,1fr);height:calc(100vh - 44px);background:var(--card);border:1px solid var(--line);border-radius:24px;overflow:hidden;box-shadow:0 1px 0 rgba(10,42,47,.04),0 18px 40px -28px rgba(10,42,47,.35)}
/* list pane */
.ib>*{min-width:0}
.lp{display:flex;flex-direction:column;border-right:1px solid var(--line);min-height:0;background:var(--card)}
.lp-h{padding:18px 18px 10px;display:flex;align-items:center;justify-content:space-between;gap:10px}
.lp-h h1{font:800 26px 'Bricolage Grotesque',system-ui;letter-spacing:-.8px}
.icon-btn{width:38px;height:38px;border-radius:12px;border:1px solid var(--line);background:var(--white);display:grid;place-items:center;cursor:pointer;color:var(--ink);flex:none}
.icon-btn svg{width:19px;height:19px}
.icon-btn:hover{background:#f6f2ea}
.seg{display:flex;gap:4px;margin:0 18px;padding:4px;background:#ece7dd;border-radius:14px}
.seg button{flex:1;border:0;background:none;border-radius:10px;padding:8px 6px;font:600 13.5px 'DM Sans';color:var(--mute);cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}
.seg button.on{background:var(--white);color:var(--ink);box-shadow:0 1px 3px rgba(10,42,47,.12)}
.seg b{font:700 11px/18px 'DM Sans';min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:var(--ink);color:var(--paper)}
.seg button:not(.on) b{background:#d9d2c4;color:var(--ink)}
.search{margin:12px 18px 8px;position:relative}
.search input{width:100%;border:1px solid var(--line);background:var(--white);border-radius:12px;padding:10px 12px 10px 36px;font:400 15px 'DM Sans';outline:none}
.search input:focus{border-color:var(--ink)}
.search svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);width:17px;height:17px;color:var(--mute)}
.rows{flex:1;overflow-y:auto;padding:4px 8px 12px}
.r{display:flex;gap:12px;align-items:center;padding:11px 10px;border-radius:14px;cursor:pointer;text-decoration:none;position:relative}
.r:hover{background:#f4efe6}
.r.on{background:#efe8da}
.av{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font:800 17px 'Bricolage Grotesque',system-ui;color:#fff}
.r .mid{flex:1;min-width:0}
.r .top{display:flex;align-items:baseline;gap:8px}
.r .nm{font:700 15.5px 'DM Sans';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
.r .tm{font-size:12px;color:var(--mute);flex:none}
.r.unread .tm{color:var(--green);font-weight:700}
.r .bot{display:flex;align-items:center;gap:6px;margin-top:3px}
.r .tx{font-size:13.5px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
.r.unread .tx{color:var(--ink);font-weight:600}
.r .cnt{flex:none;min-width:20px;height:20px;border-radius:99px;background:var(--green);color:#fff;font:700 11.5px/20px 'DM Sans';text-align:center;padding:0 6px}
.tag{flex:none;font:600 10.5px 'DM Mono',monospace;letter-spacing:.3px;text-transform:uppercase;padding:2px 7px;border-radius:6px;background:#f3e3c7;color:#7a4f22}
.tag.you{background:#dcf3e6;color:#16643c}
.tag.done{background:#eee;color:#888}
.empty{padding:50px 24px;text-align:center;color:var(--mute);font-size:14.5px;line-height:1.5}
.empty b{display:block;color:var(--ink);font:800 19px 'Bricolage Grotesque',system-ui;margin-bottom:4px}
/* chat pane */
.cp{display:flex;flex-direction:column;min-width:0;min-height:0;background:#efeae2}
.cp-empty{flex:1;display:grid;place-items:center;text-align:center;color:var(--mute);padding:30px}
.cp-empty .ic{width:66px;height:66px;border-radius:20px;background:var(--card);display:grid;place-items:center;margin:0 auto 14px;border:1px solid var(--line)}
.cp-empty .ic svg{width:30px;height:30px;color:var(--bronze)}
.ch{display:flex;align-items:center;gap:12px;padding:12px 14px;background:var(--card);border-bottom:1px solid var(--line);min-height:68px}
.ch .back{display:none}
.ch .av{width:40px;height:40px;font-size:15px}
.ch .who{flex:1;min-width:0}
.ch .who b{display:block;font:700 16px 'DM Sans';white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch .who span{display:block;font-size:12.5px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.mode{flex:none;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--white);border-radius:99px;padding:6px 11px;font:600 12.5px 'DM Sans';cursor:pointer;white-space:nowrap}
.mode i{width:8px;height:8px;border-radius:50%;background:#9aa6ac}
.mode.h i{background:var(--green)}
.mode .short{display:none}
.menu-wrap{position:relative}
.menu{position:absolute;right:0;top:calc(100% + 6px);background:var(--white);border:1px solid var(--line);border-radius:16px;box-shadow:0 18px 40px rgba(10,42,47,.18);padding:6px;min-width:220px;z-index:20;display:none}
.menu.on{display:block}
.menu button,.menu a{display:flex;align-items:center;gap:10px;width:100%;border:0;background:none;text-align:left;padding:10px 12px;border-radius:10px;font:500 14.5px 'DM Sans';cursor:pointer;text-decoration:none;color:var(--ink)}
.menu button:hover,.menu a:hover{background:#f4efe6}
.menu hr{border:0;border-top:1px solid var(--line);margin:4px 6px}
.strip{display:flex;align-items:center;gap:8px;justify-content:center;padding:7px 12px;background:#fbf1de;color:#6b4a1e;font:500 12.5px 'DM Sans';border-bottom:1px solid #f0dfbf;text-align:center}
.brief{background:var(--card);border-bottom:1px solid var(--line);padding:10px 14px;font-size:13.5px;display:grid;gap:5px}
.brief b{font:700 12px 'DM Mono',monospace;letter-spacing:.6px;text-transform:uppercase;color:var(--bronze)}
.brief div{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;line-height:1.4}
.brief span{font:600 11px 'DM Mono',monospace;letter-spacing:.5px;text-transform:uppercase;color:var(--mute);min-width:64px}
.brief em{font-style:normal;font-weight:600;font-size:12.5px;background:#f3e3c7;color:#7a4f22;border-radius:6px;padding:2px 8px}
.strip button{border:0;background:none;font:700 12.5px 'DM Sans';color:var(--ink);text-decoration:underline;cursor:pointer;padding:0}
.msgs{flex:1;overflow-y:auto;padding:16px 6% 10px;display:flex;flex-direction:column;gap:3px;background-color:#efeae2;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='90'%3E%3Cg fill='none' stroke='%23e2dbcf' stroke-width='1.4'%3E%3Ccircle cx='15' cy='16' r='5'/%3E%3Cpath d='M55 10l7 7-7 7-7-7z'/%3E%3Cpath d='M10 62q7-8 14 0t14 0'/%3E%3Crect x='60' y='55' width='13' height='10' rx='2'/%3E%3C/g%3E%3C/svg%3E")}
.day{align-self:center;font:600 11.5px 'DM Sans';letter-spacing:.3px;background:rgba(255,255,255,.92);border-radius:8px;padding:4px 10px;color:#54656f;margin:10px 0 8px;box-shadow:0 1px .5px rgba(0,0,0,.08)}
.b{max-width:min(78%,560px);padding:6px 9px 7px 10px;border-radius:12px;font:400 15px/1.42 'DM Sans';white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 1px .5px rgba(11,20,26,.13);margin-top:2px}
.b.in{align-self:flex-start;background:#fff;border-top-left-radius:4px}
.b.out{align-self:flex-end;border-top-right-radius:4px}
.b.bot{background:#fff8ec}
.b.team{background:#d9fdd3}
.b + .b.in,.b.in + .b.in{border-top-left-radius:12px}
.b .lbl{display:flex;align-items:center;gap:5px;font:600 11.5px 'DM Sans';color:var(--bronze);margin-bottom:2px}
.b .lbl svg{width:13px;height:13px}
.b.team .lbl{color:#1f7a49}
.b .meta{float:right;margin:8px 0 -3px 12px;font-size:11px;color:#7a8a87;display:inline-flex;align-items:center;gap:3px;line-height:1;white-space:nowrap}
.b::after{content:'';display:block;clear:both}
.b .meta svg{width:15px;height:11px}
.b .meta .read{color:#53bdeb}
.b img{display:block;max-width:100%;max-height:320px;border-radius:9px;margin:-2px -4px 6px}
.b .file{display:flex;align-items:center;gap:8px;padding:8px 10px;background:rgba(10,42,47,.05);border-radius:9px;text-decoration:none;font-weight:600;margin-bottom:4px}
.b .fail{display:block;color:var(--red);font-size:12px;margin-top:4px}
.btns{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.btns span{font:600 12.5px 'DM Sans';color:#027eb5;background:rgba(255,255,255,.8);border:1px solid #d7e7ef;border-radius:8px;padding:4px 9px}
.comp{background:var(--card);border-top:1px solid var(--line);padding:10px 12px calc(10px + env(safe-area-inset-bottom));display:flex;align-items:flex-end;gap:8px;position:relative}
.comp .field{flex:1;display:flex;align-items:flex-end;background:var(--white);border:1px solid var(--line);border-radius:22px;padding:4px 6px 4px 4px;min-height:46px}
.comp .field:focus-within{border-color:var(--ink)}
.comp textarea{flex:1;resize:none;border:0;outline:none;background:none;padding:9px 6px;font:400 15.5px/1.35 'DM Sans';max-height:140px;min-height:22px}
.comp .qb{border:0;background:none;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;color:var(--mute);cursor:pointer;flex:none}
.comp .qb:hover,.comp .qb.on{color:var(--bronze);background:#f6efe2}
.comp .qb svg{width:21px;height:21px}
.send{width:46px;height:46px;border-radius:50%;border:0;background:var(--green);color:#fff;display:grid;place-items:center;cursor:pointer;flex:none;transition:transform .12s,opacity .12s}
.send:disabled{opacity:.45;cursor:default}
.send:not(:disabled):active{transform:scale(.94)}
.send svg{width:21px;height:21px;margin-left:2px}
.qr{position:absolute;left:12px;bottom:calc(100% + 8px);background:var(--white);border:1px solid var(--line);border-radius:16px;box-shadow:0 18px 40px rgba(10,42,47,.18);padding:6px;width:min(360px,calc(100% - 24px));display:none;z-index:15}
.qr.on{display:block}
.qr h6{font:600 11px 'DM Mono',monospace;letter-spacing:1.2px;text-transform:uppercase;color:var(--mute);padding:8px 10px 4px}
.qr button{display:block;width:100%;text-align:left;border:0;background:none;padding:9px 10px;border-radius:10px;cursor:pointer}
.qr button:hover{background:#f4efe6}
.qr button b{display:block;font:600 14px 'DM Sans'}
.qr button span{display:block;font-size:12.5px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.b video{display:block;max-width:100%;max-height:320px;border-radius:9px;margin:-2px -4px 6px;background:#000}
.b audio{display:block;width:260px;max-width:100%;height:40px;margin:2px 0 4px}
.b img.stk{width:130px;max-height:130px;object-fit:contain;margin:0;background:none}
.b .file{gap:10px;min-width:220px;color:var(--ink)}
.fi{width:36px;height:42px;border-radius:7px;background:#fff;border:1px solid var(--line);display:grid;place-items:center;flex:none;color:var(--bronze)}
.fi svg{width:20px;height:20px}
.fn{display:flex;flex-direction:column;min-width:0}
.fn b{font:600 14px 'DM Sans';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}
.fn small{font-size:12px;color:var(--mute);margin-top:1px}
.ap{position:absolute;left:12px;right:12px;bottom:calc(100% + 8px);background:var(--white);border:1px solid var(--line);border-radius:16px;box-shadow:0 18px 40px rgba(10,42,47,.18);padding:10px;display:none;align-items:center;gap:12px;z-index:14}
.ap.on{display:flex}
.ap img{width:52px;height:52px;border-radius:10px;object-fit:cover;flex:none}
.ap .fn{flex:1}
.ap .bar{height:4px;border-radius:4px;background:#eee8dc;margin-top:6px;overflow:hidden}
.ap .bar i{display:block;height:100%;width:0;background:var(--green);transition:width .2s}
.qr button.sure{background:var(--ink)}
.qr button.sure b,.qr button.sure span{color:#fff}
.qr button:disabled{opacity:.5;cursor:default}
.closed{padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--line);font-size:13.5px;color:var(--mute);text-align:center}
@media(max-width:1000px){
  main.inbox-main{padding:0}
  .ib{grid-template-columns:minmax(0,1fr);height:calc(100dvh - 60px);border:0;border-radius:0;box-shadow:none}
  .ib.chat-open{height:100dvh}
  .ib .cp{display:none}
  .ib.chat-open .lp{display:none}
  .ib.chat-open .cp{display:flex}
  body.chat-open .mtop{display:none}
  .ch{padding:8px 10px 8px 6px;gap:8px;min-height:60px;padding-top:calc(8px + env(safe-area-inset-top))}
  .ch .back{display:grid;border:0;background:none}
  .mode .full{display:none}
  .mode .short{display:inline}
  .msgs{padding:12px 10px 8px}
  .b{max-width:86%}
  .lp-h{padding:16px 16px 8px}
  .seg{margin:0 16px}
  .search{margin:10px 16px 6px}
}
`;

// Client code (no template literals inside, so nothing here is touched by the server).
const SCRIPT = String.raw`
(function(){
var QUICK=[
 ['Prices','🌐 Websites (once-off, no monthly hosting fees):\n• Landing Page: $60\n• Business Website: $120 (up to 5 pages)\n• E-commerce Website: $350\n• Web apps & systems: priced on what you need'],
 ['About their business','Thanks for reaching out! Tell me a bit about your business: what do you sell or do, and who are your customers?'],
 ['Our work','You can see some of our work at https://hovina.co.zw'],
 ['A quick call?','Would a quick call work? What time suits you?'],
 ['Payment','We take EcoCash, card or cash. We start once the deposit is in.'],
 ['Thanks','Thank you! We will be in touch soon 🙌']
];
var I={
 back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
 dots:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
 bell:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg>',
 search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
 send:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.4-7.5a1 1 0 0 0 0-1.8L3.4 3.6a.9.9 0 0 0-1.3 1l1.9 6.2 9 1.2-9 1.2-1.9 6.2a.9.9 0 0 0 1.3 1z"/></svg>',
 bolt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
 bot:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/></svg>',
 chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.6A8 8 0 1 1 21 12z"/></svg>',
 tick:'<svg viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3 3 6-7"/></svg>',
 clip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg>',
 doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5"/></svg>',
 ticks:'<svg viewBox="0 0 18 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6l3 3 6-7M7 8l1.5 1.5 7-7.5"/></svg>'
};
var COLORS=['#0A2A2F','#B07A45','#2f6f62','#7a4f8c','#3a5d9c','#a2533b','#4f6b2f'];
function $(s,r){return (r||document).querySelector(s);}
function e(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function nameOf(c){return c.name||('+'+c.phone);}
function ini(c){var n=(c.name||'').trim();if(!n)return '#';var p=n.split(/\s+/);return (p[0][0]+(p.length>1?p[p.length-1][0]:'')).toUpperCase();}
function col(p){var h=0;for(var i=0;i<p.length;i++)h=(h*31+p.charCodeAt(i))>>>0;return COLORS[h%COLORS.length];}
function av(c){return '<div class="av" style="background:'+col(c.phone)+'">'+e(ini(c))+'</div>';}
function tz(ms,o){return new Date(ms).toLocaleString('en-GB',Object.assign({timeZone:'Africa/Harare'},o));}
function when(ms){var d=new Date(ms),n=new Date();if(d.toDateString()===n.toDateString())return tz(ms,{hour:'2-digit',minute:'2-digit'});var y=new Date(n-864e5);if(d.toDateString()===y.toDateString())return 'Yesterday';return tz(ms,{day:'numeric',month:'short'});}
function fmt(t){return e(t).replace(/\*([^*\n]+)\*/g,'<b>$1</b>').replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener">$1</a>');}
function api(path,body){return fetch('/Ctrl/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Hv':'1'},body:JSON.stringify(body)}:{}).then(function(r){
  if(r.status===401){location.href='/Ctrl/login';throw new Error('Signed out');}return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Something went wrong');return j;});});}

var root=$('#ib'),st={f:'needs',c:null,q:'',rows:[],now:Date.now(),lastId:0,contact:null};
var u=new URLSearchParams(location.search);st.f=u.get('f')||'needs';st.c=(u.get('c')||'').replace(/\D/g,'')||null;
root.innerHTML='<section class="lp"><div class="lp-h"><h1>Inbox</h1><button class="icon-btn" id="bell" title="Alerts" hidden>'+I.bell+'</button></div>'+
 '<div class="seg" id="seg"></div><label class="search">'+I.search+'<input id="q" type="search" placeholder="Search name, number or message"></label><div class="rows" id="rows"></div></section>'+
 '<section class="cp" id="cp"></section>';
if(window.Notification&&Notification.permission==='default'){var bell=$('#bell');bell.hidden=false;bell.onclick=function(){Notification.requestPermission().then(function(){bell.hidden=true;toast('Alerts are on while the admin is open');});};}
$('#q').oninput=function(){st.q=this.value.trim().toLowerCase();drawList();};

function url(){var q=new URLSearchParams();if(st.f!=='needs')q.set('f',st.f);if(st.c)q.set('c',st.c);return '/Ctrl/inbox'+(q.toString()?'?'+q:'');}
function go(c,push){st.c=c;st.lastId=0;st.lastKey='';if(push!==false)history.pushState(null,'',url());root.classList.toggle('chat-open',!!c);document.body.classList.toggle('chat-open',!!c);drawList();openChat();}
window.onpopstate=function(){var q=new URLSearchParams(location.search);st.f=q.get('f')||'needs';go((q.get('c')||'').replace(/\D/g,'')||null,false);loadList();};

// ---------- list ----------
function loadList(){return api('chats?f='+st.f).then(function(j){st.rows=j.rows||[];st.now=j.now;var c=j.counts||{};
  $('#seg').innerHTML=[['needs','Needs reply',c.needs],['leads','Leads',c.leads],['all','All',c.total]].map(function(x){return '<button data-f="'+x[0]+'" class="'+(x[0]===st.f?'on':'')+'">'+x[1]+(x[2]?' <b>'+x[2]+'</b>':'')+'</button>';}).join('');
  [].forEach.call($('#seg').children,function(b){b.onclick=function(){st.f=b.getAttribute('data-f');history.replaceState(null,'',url());loadList();};});
  drawList();}).catch(function(){});}
function drawList(){
  var rows=st.rows.filter(function(r){return !st.q||(nameOf(r)+' '+r.phone+' '+(r.last_text||'')).toLowerCase().indexOf(st.q)>=0;});
  $('#rows').innerHTML=rows.length?rows.map(function(r){var you=r.mode==='human'&&r.human_until>st.now;
    return '<a class="r'+(r.phone===st.c?' on':'')+(r.unread?' unread':'')+'" href="/Ctrl/inbox?c='+r.phone+'" data-c="'+r.phone+'">'+av(r)+'<div class="mid"><div class="top"><div class="nm">'+e(nameOf(r))+'</div><div class="tm">'+(r.last_at?when(r.last_at):'')+'</div></div>'+
    '<div class="bot"><div class="tx">'+(r.last_dir==='out'?'↪ ':'')+e((r.last_text||'').replace(/\n\[[^\]]*\]$/,''))+'</div>'+(r.lead?'<span class="tag">Lead</span>':'')+(r.status==='done'?'<span class="tag done">Done</span>':you?'<span class="tag you">You</span>':'')+(r.unread?'<span class="cnt">'+r.unread+'</span>':'')+'</div></div></a>';}).join('')
   :'<div class="empty">'+(st.q?'<b>No matches</b>Try another name or number.':st.f==='needs'?'<b>All caught up 🎉</b>Nobody is waiting for a reply right now.':'<b>Nothing here yet</b>New WhatsApp chats show up here.')+'</div>';
  [].forEach.call($('#rows').querySelectorAll('a.r'),function(a){a.onclick=function(ev){if(ev.metaKey||ev.ctrlKey)return;ev.preventDefault();go(a.getAttribute('data-c'));};});
}

// ---------- chat ----------
var poll=null;
function openChat(){
  clearInterval(poll);var cp=$('#cp');
  if(!st.c){cp.innerHTML='<div class="cp-empty"><div><div class="ic">'+I.chat+'</div><b style="display:block;color:var(--ink);font:800 20px \'Bricolage Grotesque\',system-ui;margin-bottom:4px">Pick a chat</b>Choose a conversation on the left to read and reply.</div></div>';return;}
  hkey='';cp.innerHTML='<header class="ch" id="ch"></header><div id="strip"></div><div class="msgs" id="msgs"></div><div id="foot"></div>';
  loadChat(true);poll=setInterval(function(){loadChat(false);},4000);
}
var hkey='';
function header(c){
  var k=JSON.stringify([c.phone,c.name,c.mode,c.human_until,c.status,c.lead,c.interest,c.source,c.intake_business,c.intake_wants,c.intake_step,c.intake_plan,c.intake_chosen]);if(k===hkey&&$('#cmenu'))return;hkey=k;
  var you=c.mode==='human'&&c.human_until>st.now,sub=['+'+c.phone];if(c.lead)sub.push('Lead'+(c.interest&&c.interest!=='other'?' · '+c.interest:''));if(c.source)sub.push(c.source);
  $('#ch').innerHTML='<button class="icon-btn back" id="back" title="Back">'+I.back+'</button>'+av(c)+'<div class="who"><b>'+e(nameOf(c))+'</b><span>'+e(sub.join(' · '))+'</span></div>'+
   '<button class="mode'+(you?' h':'')+'" id="mode" title="'+(you?'Hand back to the bot':'Take over from the bot')+'"><i></i><span class="full">'+(you?'You’re on it':'Bot answering')+'</span><span class="short">'+(you?'You':'Bot')+'</span></button>'+
   '<div class="menu-wrap"><button class="icon-btn" id="more" title="More">'+I.dots+'</button><div class="menu" id="cmenu">'+
   (you?'<button data-m="bot">🤖&nbsp; Hand back to the bot</button>':'<button data-m="human">🙋&nbsp; Take over from the bot</button>')+
   (c.status==='done'?'<button data-m="open">↺&nbsp; Reopen</button>':'<button data-m="done">✓&nbsp; Mark as done</button>')+
   '<hr><a href="https://wa.me/'+e(c.phone)+'" target="_blank" rel="noopener">💬&nbsp; Open in WhatsApp (their profile &amp; catalogue)</a>'+(c.name?'<a href="https://www.google.com/search?q='+encodeURIComponent('"'+c.name+'" Zimbabwe')+'" target="_blank" rel="noopener">🔎&nbsp; Search their business</a>':'')+'<button data-copy="+'+e(c.phone)+'">📋&nbsp; Copy number</button></div></div>';
  $('#back').onclick=function(){go(null);};
  $('#mode').onclick=function(){setMode(you?'bot':'human');};
  $('#more').onclick=function(ev){ev.stopPropagation();$('#cmenu').classList.toggle('on');};
  [].forEach.call($('#cmenu').querySelectorAll('[data-m]'),function(b){b.onclick=function(){setMode(b.getAttribute('data-m'));};});
  var cp=$('#cmenu [data-copy]');cp.onclick=function(){navigator.clipboard.writeText(cp.getAttribute('data-copy')).then(function(){toast('Number copied');});};
  $('#strip').innerHTML=you?'<div class="strip">The bot is paused until '+e(tz(c.human_until,{weekday:'short',hour:'2-digit',minute:'2-digit'}))+' · <button id="hb">Hand back</button></div>':'';
  if(you)$('#hb').onclick=function(){setMode('bot');};
  var PLAN_NAMES={assistant:'WhatsApp Assistant',sales:'Sales Bot',ai:'AI Bot',enterprise:'Enterprise Bot',web_landing:'Landing Page',web_business:'Business Website',web_shop:'E-commerce Website',web_app:'Web Application'};
  var wants=[];try{wants=JSON.parse(c.intake_wants||'[]');}catch(_){}
  if(c.intake_business||wants.length||c.intake_step){$('#strip').insertAdjacentHTML('beforeend','<div class="brief"><b>'+(c.interest==='website'?'🌐 Website brief':'🤖 Bot brief')+(c.intake_step?' · answering now…':'')+'</b>'+(c.intake_business?'<div><span>Business</span>'+e(c.intake_business)+'</div>':'')+(wants.length?'<div><span>Wants</span>'+wants.map(function(w){return '<em>'+e(w)+'</em>';}).join('')+'</div>':'')+(c.intake_chosen||c.intake_plan?'<div><span>'+(c.intake_chosen?'Chose':'Suggested')+'</span><em>'+e(PLAN_NAMES[c.intake_chosen||c.intake_plan]||'')+'</em></div>':'')+'</div>');}
}
document.addEventListener('click',function(){var m=$('#cmenu');if(m)m.classList.remove('on');var q=$('#qr');if(q)q.classList.remove('on');var qb=$('.qb');if(qb)qb.classList.remove('on');});
function setMode(m){api('chat/'+st.c+'/mode',{mode:m}).then(function(){toast({bot:'The bot is answering again',human:'You’re on it: the bot stays quiet',done:'Marked as done',open:'Reopened'}[m]);loadChat(false);loadList();}).catch(function(x){toast(x.message,true);});}
function bubble(m){
  var body=m.body||'',btns='';var bm=/\n\[([^\]]*)\]$/.exec(body);if(bm){body=body.slice(0,bm.index);btns='<div class="btns">'+bm[1].split(' | ').map(function(t){return '<span>'+e(t)+'</span>';}).join('')+'</div>';}
  var cls=m.dir==='in'?'in':'out '+m.by,lbl=m.by==='bot'?'<div class="lbl">'+I.bot+'Bot</div>':m.by==='team'?'<div class="lbl">You</div>':'';
  var media='',src=m.media_id?'/Ctrl/media/'+encodeURIComponent(m.media_id):'';
  if(m.kind==='document'){var lines=body.split('\n');var fname=lines.shift()||'Document';body=lines.join('\n');
    media='<a class="file" '+(src?'href="'+src+'" target="_blank"':'')+'><span class="fi">'+I.doc+'</span><span class="fn"><b>'+e(fname)+'</b><small>'+e((fname.split('.').pop()||'file').toUpperCase())+(src?' · Open':'')+'</small></span></a>';}
  else if(src&&m.kind==='image')media='<a href="'+src+'" target="_blank"><img loading="lazy" src="'+src+'" alt="Photo" onerror="this.parentNode.outerHTML=\'<div class=&quot;file&quot;><span class=&quot;fn&quot;><b>📷 Photo</b><small>No longer available on WhatsApp</small></span></div>\'"></a>';
  else if(src&&m.kind==='sticker')media='<img class="stk" loading="lazy" src="'+src+'" alt="Sticker">';
  else if(src&&m.kind==='video')media='<video controls preload="metadata" src="'+src+'"></video>';
  else if(src&&(m.kind==='voice note'||m.kind==='audio'))media='<audio controls preload="none" src="'+src+'"></audio>';
  else if(m.kind==='location')media='<div class="file"><span class="fi">📍</span><span class="fn"><b>Location</b></span></div>';
  else if(m.kind!=='text'&&m.kind!=='button'&&m.kind!=='buttons'&&m.dir==='in')media='<div class="file"><span class="fn"><b>'+e(m.kind)+'</b></span></div>';
  var tick=m.dir==='out'?(m.status==='read'?'<span class="read">'+I.ticks+'</span>':m.status==='delivered'?I.ticks:m.status==='sent'?I.tick:''):'';
  var fail=m.status&&m.status.indexOf('failed')===0?'<span class="fail">Not delivered: '+e(m.status.slice(8))+'</span>':'';
  return '<div class="b '+cls+'">'+lbl+media+fmt(body)+btns+fail+'<span class="meta">'+tz(m.created_at,{hour:'2-digit',minute:'2-digit'})+tick+'</span></div>';
}
function loadChat(first){
  var c0=st.c;return api('chat/'+c0).then(function(j){if(st.c!==c0)return;st.now=j.now;st.contact=j.contact;header(j.contact);
    var box=$('#msgs'),near=box.scrollHeight-box.scrollTop-box.clientHeight<120,day='',h='';
    j.messages.forEach(function(m){var d=new Date(m.created_at).toDateString();if(d!==day){day=d;h+='<div class="day">'+e(tz(m.created_at,{weekday:'short',day:'numeric',month:'short'}))+'</div>';}h+=bubble(m);});
    // redraw when a message comes in OR a tick changes (sent, delivered, read, failed), keeping the scroll place
    var last=j.messages.length?j.messages[j.messages.length-1].id:0,key=last+'|'+j.messages.map(function(m){return m.dir==='out'?m.status||'':'';}).join(',');
    if(key!==st.lastKey||first){var keep=box.scrollTop,grew=last!==st.lastId;box.innerHTML=h;if(first||(grew&&near))box.scrollTop=box.scrollHeight;else box.scrollTop=keep;st.lastId=last;st.lastKey=key;}
    foot(j);
    var r=st.rows.filter(function(x){return x.phone===c0;})[0];if(r&&r.unread){r.unread=0;drawList();}
  }).catch(function(x){toast(x.message,true);});
}
function foot(j){
  var f=$('#foot'),open=Date.now()-(j.contact.last_in_at||0)<864e5;
  if(!open){f.innerHTML='<div class="closed">WhatsApp only allows replies within 24 hours of the customer’s last message. <a href="https://wa.me/'+e(j.contact.phone)+'">Message them from your phone</a> instead.</div>';return;}
  if($('#ta'))return;
  f.innerHTML='<div class="comp"><div class="qr" id="qr"><h6>Send to this customer</h6><button data-k="bot"><b>🤖 Send bot plans</b><span>The swipeable cards, with their buttons</span></button><button data-k="web"><b>🌐 Send website packages</b><span>The swipeable cards, with their buttons</span></button><h6>Quick replies</h6>'+QUICK.map(function(q,i){return '<button data-i="'+i+'"><b>'+e(q[0])+'</b><span>'+e(q[1].split('\n')[0])+'</span></button>';}).join('')+'</div>'+
   '<div class="ap" id="ap"></div><input type="file" id="fileIn" hidden accept="image/jpeg,image/png,video/mp4,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip">'+
   '<div class="field"><button class="qb" id="qb" title="Quick replies">'+I.bolt+'</button><textarea id="ta" rows="1" placeholder="Type a message"></textarea><button class="qb" id="clip" title="Attach a photo or file">'+I.clip+'</button></div><button class="send" id="send" disabled title="Send">'+I.send+'</button></div>';
  var ta=$('#ta'),send=$('#send'),fileIn=$('#fileIn'),ap=$('#ap'),file=null;
  function grow(){ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,140)+'px';send.disabled=!ta.value.trim()&&!file;}
  function size(n){return n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';}
  function showFile(){
    if(!file){ap.classList.remove('on');ap.innerHTML='';ta.placeholder='Type a message';grow();return;}
    var isImg=/^image\//.test(file.type),thumb=isImg?'<img src="'+URL.createObjectURL(file)+'" alt="">':'<span class="fi">'+I.doc+'</span>';
    ap.innerHTML=thumb+'<div class="fn"><b>'+e(file.name)+'</b><small>'+e(size(file.size))+'</small><div class="bar"><i id="pbar"></i></div></div><button class="icon-btn" id="unfile" title="Remove">✕</button>';
    ap.classList.add('on');ta.placeholder=/^audio\//.test(file.type)?'Audio is sent without a caption':'Add a caption (optional)';
    $('#unfile').onclick=function(){file=null;fileIn.value='';showFile();};grow();ta.focus();
  }
  $('#clip').onclick=function(){fileIn.click();};
  fileIn.onchange=function(){file=fileIn.files&&fileIn.files[0]||null;showFile();};
  ta.oninput=grow;
  ta.onkeydown=function(ev){if(ev.key==='Enter'&&!ev.shiftKey&&window.matchMedia('(min-width:1001px)').matches){ev.preventDefault();doSend();}};
  $('#qb').onclick=function(ev){ev.stopPropagation();$('#qr').classList.toggle('on');this.classList.toggle('on');};
  [].forEach.call($('#qr').querySelectorAll('button[data-i]'),function(b){b.onclick=function(){ta.value=QUICK[+b.getAttribute('data-i')][1];grow();ta.focus();};});
  // The plan cards: the first tap arms the item ("Tap again to send", no pop-up), the second sends, so a slip of the thumb never sends cards to a customer.
  [].forEach.call($('#qr').querySelectorAll('button[data-k]'),function(b){
    var label=b.innerHTML,t=null,kind=b.getAttribute('data-k');
    b.onclick=function(ev){
      ev.stopPropagation();
      if(!b.classList.contains('sure')){[].forEach.call($('#qr').querySelectorAll('button[data-k]'),function(o){o.classList.remove('sure');});b.classList.add('sure');b.innerHTML='<b>Tap again to send</b><span>'+(kind==='web'?'The website packages':'The bot plans')+' go to this customer now</span>';clearTimeout(t);t=setTimeout(function(){b.classList.remove('sure');b.innerHTML=label;},4000);return;}
      clearTimeout(t);b.disabled=true;b.classList.remove('sure');b.innerHTML='<b>Sending…</b>';
      api('chat/'+st.c+'/plans',{kind:kind}).then(function(){toast(kind==='web'?'Website packages sent':'Bot plans sent');$('#qr').classList.remove('on');$('#qb').classList.remove('on');}).catch(function(x){toast(x.message,true);}).then(function(){b.disabled=false;b.innerHTML=label;loadChat(false).then(function(){var m=$('#msgs');m.scrollTop=m.scrollHeight;loadList();});});
    };
  });
  function sendFile(){
    var fd=new FormData();fd.append('file',file);fd.append('caption',ta.value.trim());
    var x=new XMLHttpRequest();x.open('POST','/Ctrl/api/chat/'+st.c+'/file');x.setRequestHeader('X-Hv','1');
    x.upload.onprogress=function(ev){var b=$('#pbar');if(b&&ev.lengthComputable)b.style.width=Math.round(ev.loaded/ev.total*100)+'%';};
    x.onload=function(){var j={};try{j=JSON.parse(x.responseText);}catch(_){}
      if(x.status===401){location.href='/Ctrl/login';return;}
      if(x.status>=400){toast(j.error||'Could not send the file',true);grow();return;}
      file=null;fileIn.value='';ta.value='';showFile();loadChat(false).then(function(){var b=$('#msgs');b.scrollTop=b.scrollHeight;loadList();});};
    x.onerror=function(){toast('Upload failed. Check your connection.',true);grow();};
    x.send(fd);
  }
  send.onclick=doSend;
  function doSend(){if(file){send.disabled=true;sendFile();return;}var t=ta.value.trim();if(!t)return;send.disabled=true;api('chat/'+st.c+'/send',{text:t}).then(function(){ta.value='';grow();return loadChat(false);}).then(function(){var b=$('#msgs');b.scrollTop=b.scrollHeight;loadList();}).catch(function(x){toast(x.message,true);grow();});}
}

go(st.c,false);loadList();setInterval(loadList,7000);
})();
`;

export function inboxPage(user: AdminUser): string {
  return page({ user, title: 'Inbox', active: '/Ctrl/inbox', bare: true, mainClass: 'inbox-main', body: '<div class="ib" id="ib"></div>', extraCss: CSS, script: SCRIPT });
}
