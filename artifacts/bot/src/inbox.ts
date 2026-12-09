// The Inbox page (inside the admin shell): chat list with tabs, and one chat with reply box, quick replies, take over / hand back / done.
import type { AdminUser } from './auth.ts';
import { page } from './layout.ts';

const CSS = `
.tabs{display:flex;gap:8px;padding:0 0 14px;overflow-x:auto}
.tabs button{font:600 15px 'DM Sans';border:1.5px solid var(--ink);background:none;border-radius:99px;padding:8px 14px;cursor:pointer;white-space:nowrap;color:var(--ink)}
.tabs button.on{background:var(--ink);color:var(--paper)}
.tabs b{background:var(--sand);color:var(--ink);border-radius:99px;padding:0 7px;margin-left:6px;font-size:13px}
.list{max-width:900px}
.row{display:flex;gap:12px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:12px 14px;margin-bottom:8px;text-decoration:none}
.av{flex:none;width:44px;height:44px;border-radius:50%;background:var(--ink);color:var(--sand);display:grid;place-items:center;font:800 18px 'Bricolage Grotesque',system-ui}
.row .mid{flex:1;min-width:0}
.row .nm{font:700 16px 'DM Sans';display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.row .tx{color:var(--mute);font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.row .tm{font-size:12px;color:var(--mute);text-align:right}
.dot{display:inline-block;min-width:20px;height:20px;border-radius:99px;background:var(--green);color:#fff;font:700 12px/20px 'DM Sans';text-align:center;padding:0 6px;margin-top:4px}
.pill{font:600 11px 'DM Mono',monospace;letter-spacing:.4px;text-transform:uppercase;border-radius:99px;padding:2px 8px;border:1px solid var(--line)}
.pill.lead{background:var(--sand);border-color:var(--sand)}
.pill.human{background:#dff5e8;border-color:#bfe8d0}
.pill.done{opacity:.6}
.empty{text-align:center;color:var(--mute);padding:40px 10px}
.chat{max-width:900px;display:flex;flex-direction:column;height:calc(100vh - 60px);background:var(--card);border:1px solid var(--line);border-radius:20px;overflow:hidden}
@media(max-width:900px){.chat{height:calc(100vh - 150px);border-radius:16px}}
.ch{padding:12px 14px;border-bottom:1px solid var(--line);background:var(--card)}
.ch .nm{font:700 18px 'DM Sans'}
.ch .sub{font-size:13px;color:var(--mute);margin-top:2px}
.ch .acts{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.ch .acts button{font:600 14px 'DM Sans';border:1.5px solid var(--ink);background:none;border-radius:99px;padding:7px 12px;cursor:pointer;color:var(--ink)}
.ch .acts button.pri{background:var(--ink);color:var(--paper)}
.state{margin-top:10px;font:500 14px 'DM Sans';padding:8px 12px;border-radius:12px;background:#eef3f0}
.state.h{background:#dff5e8}
.msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:6px;background:#efeae2}
.b{max-width:82%;padding:8px 11px 18px;border-radius:12px;font:400 15px/1.4 'DM Sans';white-space:pre-wrap;word-wrap:break-word;position:relative;box-shadow:0 1px .5px rgba(0,0,0,.12)}
.b.in{align-self:flex-start;background:#fff}
.b.bot{align-self:flex-end;background:#fdf3e4}
.b.team{align-self:flex-end;background:#d9fdd3}
.b .who{font:600 11px 'DM Mono',monospace;color:var(--bronze);display:block;margin-bottom:2px}
.b .t{position:absolute;right:8px;bottom:3px;font-size:11px;color:#7a8a87}
.b img{max-width:100%;border-radius:8px;display:block;margin-bottom:4px}
.b .fail{color:#b3261e}
.day{align-self:center;font:500 12px 'DM Sans';background:#fff;border-radius:8px;padding:3px 10px;color:#54656f;margin:6px 0}
.qr{display:flex;gap:6px;overflow-x:auto;padding:8px 12px 0;background:var(--card)}
.qr button{font:500 13px 'DM Sans';white-space:nowrap;border:1px solid var(--line);background:#fff;border-radius:99px;padding:6px 10px;cursor:pointer;color:var(--ink)}
.comp{display:flex;gap:8px;padding:8px 12px 14px;background:var(--card);align-items:flex-end}
.comp textarea{flex:1;resize:none;border:1.5px solid var(--line);border-radius:20px;padding:10px 14px;font:400 16px 'DM Sans';max-height:140px;background:#fff;color:var(--ink)}
.comp button{width:46px;height:46px;border-radius:50%;border:0;background:var(--green);color:#fff;font-size:20px;cursor:pointer;flex:none}
`;

export function inboxPage(user: AdminUser): string {
  const script = `
const QUICK=[["Prices","🌐 Websites (once-off, no monthly hosting fees):\\n• Landing Page: $60\\n• Business Website: $120\\n• E-commerce Website: $350\\n• Web Application: let's talk"],["About their business","Thanks! Tell me a bit about your business: what you sell or do, and where your customers are?"],["Examples","You can see some of our work at https://hovina.co.zw"],["Call?","Would a quick call work? What time suits you?"],["Thanks","Thank you! We'll be in touch soon 🙌"]];
const $=s=>document.querySelector(s), app=$('#app');
const q=new URLSearchParams(location.search);
const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
async function api(path,body){const r=await fetch('/Ctrl/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json','X-Hv':'1'},body:JSON.stringify(body)}:{});
  if(r.status===401){location.href='/Ctrl/login';throw new Error('signed out');} const j=await r.json(); if(!r.ok) throw new Error(j.error||'Failed'); return j;}
const fmt=ms=>{const d=new Date(ms),n=new Date();return d.toDateString()===n.toDateString()?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([],{day:'numeric',month:'short'});};
const ini=c=>(c.name||'+').trim()[0].toUpperCase();
if(window.Notification&&Notification.permission==='default'){const b=$('#notif');b.hidden=false;b.onclick=()=>Notification.requestPermission().then(()=>{b.hidden=true;toast('Alerts on while the admin is open');});}
// ---- list ----
async function list(){
  const f=q.get('f')||'needs';
  app.innerHTML='<div class="tabs"></div><div class="list"></div>';
  async function load(){
    let j;try{j=await api('chats?f='+f);}catch(err){return;}
    const c=j.counts||{};
    $('.tabs').innerHTML=[['needs','Needs reply',c.needs],['leads','Leads',c.leads],['all','All chats',c.total]].map(([k,l,n])=>'<button class="'+(k===f?'on':'')+'" data-f="'+k+'">'+l+(n?'<b>'+n+'</b>':'')+'</button>').join('');
    $('.tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{location.href='/Ctrl/inbox?f='+b.dataset.f;});
    const rows=j.rows||[];
    $('.list').innerHTML=rows.length?rows.map(r=>{const human=r.mode==='human'&&r.human_until>j.now;
      return '<a class="row" href="/Ctrl/inbox?c='+r.phone+'"><div class="av">'+e(ini(r))+'</div><div class="mid"><div class="nm">'+e(r.name||('+'+r.phone))+
      (r.lead?' <span class="pill lead">Lead'+(r.interest&&r.interest!=='other'?' · '+e(r.interest):'')+'</span>':'')+(human?' <span class="pill human">You</span>':'')+(r.status==='done'?' <span class="pill done">Done</span>':'')+
      '</div><div class="tx">'+(r.last_dir==='out'?'↪ ':'')+e(r.last_text||'')+'</div></div><div class="tm">'+(r.last_at?fmt(r.last_at):'')+(r.unread?'<br><span class="dot">'+r.unread+'</span>':'')+'</div></a>';}).join('')
      :'<div class="empty">'+(f==='needs'?'All caught up 🎉 Nobody is waiting for a reply.':'Nothing here yet.')+'</div>';
  }
  await load();setInterval(load,6000);
}

// ---- chat ----
async function chat(phone){
  app.innerHTML='<div class="chat"><div class="ch"></div><div class="msgs"></div><div class="qr"></div><div class="comp"><textarea rows="1" placeholder="Type a reply…"></textarea><button title="Send">➤</button></div></div>';
  const msgs=$('.msgs'),ta=$('.comp textarea');let lastId=0,c=null;
  $('.qr').innerHTML=QUICK.map((x,i)=>'<button data-i="'+i+'">'+e(x[0])+'</button>').join('');
  $('.qr').querySelectorAll('button').forEach(b=>b.onclick=()=>{ta.value=QUICK[+b.dataset.i][1];ta.focus();grow();});
  function grow(){ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,140)+'px';}
  ta.oninput=grow;
  async function setMode(mode,msg){try{await api('chat/'+phone+'/mode',{mode});toast(msg);load();}catch(err){toast(err.message);}}
  function header(j){c=j.contact;const human=c.mode==='human'&&c.human_until>j.now;
    const until=human?new Date(c.human_until).toLocaleString([],{weekday:'short',hour:'2-digit',minute:'2-digit'}):'';
    $('.ch').innerHTML='<div class="nm">'+e(c.name||('+'+c.phone))+'</div><div class="sub">+'+e(c.phone)+(c.lead?' · 🎯 Lead'+(c.interest?' ('+e(c.interest)+')':''):'')+(c.source?' · from '+e(c.source):'')+' · <a href="https://wa.me/'+e(c.phone)+'">Open in WhatsApp</a></div>'+
      '<div class="state'+(human?' h':'')+'">'+(human?'🙋 You are handling this chat. The bot stays quiet until '+e(until)+', or until you hand it back.':'🤖 The bot is answering this chat. Send a reply and it steps back for 24 hours.')+'</div>'+
      '<div class="acts">'+(human?'<button data-m="bot">🤖 Hand back to bot</button>':'<button data-m="human">🙋 Take over</button>')+(c.status==='done'?'<button data-m="open">Reopen</button>':'<button class="pri" data-m="done">✓ Mark done</button>')+'<button data-m="back">← Inbox</button></div>';
    $('.ch').querySelectorAll('button').forEach(b=>b.onclick=()=>{const m=b.dataset.m;if(m==='back')location.href='/Ctrl/inbox';else setMode(m,{bot:'The bot is answering again',human:'The bot will stay quiet',done:'Marked done',open:'Reopened'}[m]);});}
  function bubble(m){
    const who=m.by==='customer'?'':m.by==='bot'?'🤖 Bot':'You';
    let inner='';
    if(m.media_id&&m.kind==='image')inner+='<a href="/Ctrl/media/'+e(m.media_id)+'" target="_blank"><img src="/Ctrl/media/'+e(m.media_id)+'" alt="photo"></a>';
    else if(m.media_id)inner+='<a href="/Ctrl/media/'+e(m.media_id)+'" target="_blank">📎 Open '+e(m.kind)+'</a>\\n';
    inner+=e(m.body||'').replace(/\\*([^*\\n]+)\\*/g,'<b>$1</b>');
    const fail=m.status&&m.status.startsWith('failed')?'<div class="fail">⚠️ '+e(m.status)+'</div>':'';
    const tick=m.dir==='out'?(m.status==='read'?' ✓✓':m.status==='delivered'?' ✓✓':m.status==='sent'?' ✓':''):'';
    return '<div class="b '+(m.dir==='in'?'in':m.by)+'">'+(who?'<span class="who">'+who+'</span>':'')+inner+fail+'<span class="t">'+new Date(m.created_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+tick+'</span></div>';}
  async function load(){let j;try{j=await api('chat/'+phone);}catch(err){toast(err.message);return;}
    header(j);const top=msgs.scrollHeight-msgs.scrollTop-msgs.clientHeight<80;let day='',h='';
    for(const m of j.messages){const d=new Date(m.created_at).toDateString();if(d!==day){day=d;h+='<div class="day">'+new Date(m.created_at).toLocaleDateString([],{weekday:'short',day:'numeric',month:'short'})+'</div>';}h+=bubble(m);}
    const newest=j.messages.length?j.messages[j.messages.length-1].id:0;
    msgs.innerHTML=h;if(newest!==lastId&&(top||!lastId))msgs.scrollTop=msgs.scrollHeight;lastId=newest;}
  async function send(){const text=ta.value.trim();if(!text)return;const btn=$('.comp button');btn.disabled=true;
    try{await api('chat/'+phone+'/send',{text});ta.value='';grow();await load();msgs.scrollTop=msgs.scrollHeight;}catch(err){toast(err.message);}btn.disabled=false;}
  $('.comp button').onclick=send;ta.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey&&window.innerWidth>700){ev.preventDefault();send();}};
  await load();setInterval(load,4000);
}

if(q.get('c')){$('#inbox-head').style.display='none';}
if(q.get('c'))chat(q.get('c').replace(/\\D/g,''));else list();
`;
  const head = '<div class="ph"><div><h1>Inbox</h1><p>WhatsApp chats with customers. The bot steps back as soon as you reply.</p></div><button class="btn ghost small" id="notif" hidden type="button">🔔 Turn on alerts</button></div>';
  return page({ user, title: 'Inbox', active: '/Ctrl/inbox', bare: true, body: `<div id="inbox-head">${head}</div><div id="app"></div>`, extraCss: CSS, script });
}
