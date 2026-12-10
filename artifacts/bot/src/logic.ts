// The Hovina bot's brain: given one incoming message and what we know about the chat, decide what (if anything) to send.
// Pure (no database, no network) so it is easy to test. Rules that keep it from being annoying:
//  - No main menu. The bot answers questions about what Hovina makes (websites, prices, bots, apps, videos, contact),
//    with buttons for the next step where they help (pick a package, get a quote, talk to a person).
//  - Anything else gets at most ONE short "thanks, someone will reply" note every 12 hours, and goes to the team's inbox.
//  - Once someone from the team replies in a chat, the bot says nothing there until 24 hours after the team's last message.
//  - Thanks / ok / 👍 / stickers never get a reply.

export const HOUR = 3600_000;
export const HUMAN_HOURS = 24;     // how long a handover lasts after the last thing the team said (or the handover itself)
export const LEAD_HOURS = 48;

export interface Contact {
  phone: string;
  name?: string | null;
  mode: 'bot' | 'human';
  human_until: number;
  handover_at: number;
  last_human_at: number;
  ack_sent: number;
  welcomed_at: number;
  unknown_at: number;
  unknown_count: number;
  lead: number;
  interest?: string | null;
  source?: string | null;
  created_at: number;
  intake_step?: string | null;
  intake_at?: number;
  intake_business?: string | null;
  intake_wants?: string | null;
}

export interface Incoming {
  kind: string;               // text, button, image, audio, location, ...
  text: string;               // the text, or the button title
  buttonId?: string;          // id of a tapped reply button
  referral?: { headline?: string; body?: string; source_url?: string; source_type?: string } | null; // set when they came from a Click-to-WhatsApp ad
  flow?: { jobs?: string[]; other?: string } | null;  // answers from the "what should the bot do" form (tick boxes)
}

export type Reply =
  | { type: 'text'; body: string }
  | { type: 'buttons'; body: string; buttons: { id: string; title: string }[] }
  | { type: 'list'; body: string; button: string; rows: { id: string; title: string; description?: string }[] }
  | { type: 'flow'; body: string; cta: string; flow: 'bot_jobs'; screen: string };

export interface Decision {
  replies: Reply[];
  patch: Partial<Contact>;    // what to change on the contact
  alert?: string;             // tell the team (new lead, handover, waiting customer)
  why: string;                // short label, for the inbox and tests
  askAi?: boolean;            // the rules had nothing specific: the AI may answer instead (see aiDecision)
  summary?: string;           // a ready lead summary for the team's alert
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const has = (t: string, words: string[]) => words.some((w) => (w.includes(' ') ? t.includes(w) : new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(t)));

const PLEASANTRIES = /^(ok(ay)?|k|kk|sure|cool|great|nice|alright|alright then|noted|thanks?|thank you( so much| very much)?|thanx|thx|ty|ndatenda|maita basa|tatenda|appreciated|perfect|good|fine|yes thanks|will do|👍|🙏|👌|❤️|😊|🙂|👍🏽|👍🏾|🙏🏽|🙏🏾)[ .!🙏👍]*$/u;
const HUMAN = ['talk to a person', 'talk to someone', 'speak to', 'real person', 'human', 'agent', 'call me', 'phone me', 'can i call', 'manager', 'representative', 'someone help', 'customer care', 'whatsapp me'];
const LEAD_PHRASE = /^hi hovina,? i'?d like (a |an )?(.+)$/;

const PRICES =
  '🌐 *Websites, once-off, no monthly hosting fees*\n\n' +
  '• *Landing Page: $60*: one page that puts you on the map\n' +
  '• *Business Website: $120*: up to 5 pages, gallery, contact form\n' +
  '• *E-commerce Website: $350*: sell products or take bookings, EcoCash, card or cash\n' +
  '• *Web Application: let\'s talk*: portals, dashboards, systems\n\n' +
  'Every website includes an info@ email that comes to your WhatsApp, free hosting and a month of free support.';

const BOTS =
  '🤖 *WhatsApp bots*\n\n' +
  'A bot on your own WhatsApp number that answers customers 24/7, takes orders and bookings, gets you paid with EcoCash, card or cash, and hands over to you when a customer needs a person. You see every chat and sale in your own admin page.\n\n' +
  'Every bot is built for the business, so the price depends on what it needs to do.';

const APPS = '🧩 *Web apps & systems*\n\nPortals, dashboards, management systems and automation, built around how you work. These are priced on what you need.';

export function businessOpen(now: number): boolean {
  const d = new Date(now + 2 * HOUR); // Harare is UTC+2 all year
  const day = d.getUTCDay(), h = d.getUTCHours();
  return day !== 0 && h >= 8 && h < 18;
}

export const ACK = 'Thanks! Someone from Hovina will reply right here shortly 🙌';
export function ackText(_now?: number): string {
  return ACK;
}

export function interestOf(t: string): string | undefined {
  if (has(t, ['website', 'web site', 'site', 'landing page', 'online shop', 'e-commerce', 'ecommerce'])) return 'website';
  if (has(t, ['bot', 'chatbot', 'chat bot', 'whatsapp bot', 'automation'])) return 'bot';
  if (has(t, ['app', 'web app', 'system', 'portal', 'dashboard', 'software'])) return 'app';
  if (has(t, ['video', 'animation', 'advert'])) return 'video';
  return undefined;
}

/** Is a person handling this chat right now? */
export function inHumanMode(c: Contact, now: number): boolean {
  return c.mode === 'human' && now < c.human_until;
}

/** " Tanya" for "Tanya Moyo"; nothing for an initial ("C M Maseko") or a company name in capitals ("KAYDERN HOLDINGS"). */
export const first = (c: Pick<Contact, 'name'>) => {
  const w = (c.name ?? '').trim().split(/\s+/)[0] ?? '';
  if (w.replace(/[^\p{L}]/gu, '').length < 2) return '';
  if (w.length > 3 && w === w.toUpperCase() && /\p{Lu}/u.test(w)) return '';
  if (/^(the|mr|mrs|ms|dr)\.?$/i.test(w)) return '';
  return ' ' + w;
};
const NOTE_EVERY = 12 * HOUR;

/** A person should take this chat. The customer gets at most one short note per 12 hours (none if `note` is null and one was sent recently). */
function handover(c: Contact, now: number, hours: number, why: string, note: Reply | null, extra: Partial<Contact> = {}): Decision {
  const noteDue = now - c.welcomed_at > NOTE_EVERY;
  const reply = note ?? (noteDue ? { type: 'text' as const, body: greetingNote(c, now) } : null);
  return {
    replies: reply ? [reply] : [],
    patch: { mode: 'human', handover_at: now, human_until: now + hours * HOUR, ack_sent: 1, ...(reply ? { welcomed_at: now } : {}), ...extra },
    alert: why,
    why,
  };
}

function greetingNote(c: Contact, now: number): string {
  return `Hi${first(c)} 👋 Thanks for messaging *Hovina*. We build websites, WhatsApp bots, apps and systems for businesses of every size.\n\n` +
    'Tell us what you need and someone from the team will reply right here shortly 🙌';
}

type Btn = { id: string; title: string };
const TALK: Btn = { id: 'human', title: '🙋 Talk to a person' };

/** Answers for the things we make, with buttons for the obvious next step. Returns null when the message is not about any of them. */
function keywordAnswer(t: string): { body: string; interest: string; buttons?: Btn[] } | null {
  const interest = interestOf(t);
  const pricey = has(t, ['price', 'prices', 'pricing', 'cost', 'costs', 'how much', 'marii', 'quote', 'charge', 'rates', 'fee', 'fees', 'packages', 'package']);
  if (interest === 'bot') return { body: BOTS, interest, buttons: [{ id: 'start_bot', title: '✍️ Get a quote' }, TALK] };
  if (interest === 'app') return { body: APPS, interest, buttons: [{ id: 'start_app', title: '✍️ Tell us your idea' }, TALK] };
  if (interest === 'video') return { body: '🎬 *Videos*\n\nAnimated explainers and adverts for your business, with your name, products and contacts on them.', interest, buttons: [{ id: 'start_video', title: '✍️ Get a quote' }, TALK] };
  if (interest === 'website' || pricey) {
    return { body: PRICES, interest: 'website', buttons: [{ id: 'start_web_landing', title: 'Landing Page $60' }, { id: 'start_web_business', title: 'Business site $120' }, { id: 'start_web_shop', title: 'E-commerce $350' }] };
  }
  if (has(t, ['where are you', 'location', 'address', 'located', 'office', 'hours', 'opening', 'contact', 'email'])) {
    return { body: '📍 We work online, across Zimbabwe and beyond.\n\n🌐 hovina.co.zw\n📧 dev@hovina.co.zw\n🕗 Mon to Sat, 8am to 6pm', interest: '' };
  }
  return null;
}

const START: Record<string, { interest: string; ask: string }> = {
  start_web_landing: { interest: 'website', ask: 'a Landing Page' },
  start_web_business: { interest: 'website', ask: 'a Business Website' },
  start_web_shop: { interest: 'website', ask: 'an E-commerce Website' },
  start_bot: { interest: 'bot', ask: 'a WhatsApp bot' },
  start_app: { interest: 'app', ask: 'a web app or system' },
  start_video: { interest: 'video', ask: 'a video' },
};

// ---------- "Text BOT": two questions, then the team ----------

/** Everything a bot can do (a WhatsApp list: at most 10 rows, titles up to 24 characters). */
export const BOT_JOBS: { id: string; title: string; description: string }[] = [
  { id: 'want_faq', title: 'Answer questions', description: 'Prices, hours, location and FAQs, any time' },
  { id: 'want_orders', title: 'Take orders', description: 'Menu or catalogue, cart, delivery or collection' },
  { id: 'want_pay', title: 'Take payments', description: 'EcoCash, card or cash, with receipts' },
  { id: 'want_bookings', title: 'Bookings', description: 'Appointments, time slots and reminders' },
  { id: 'want_updates', title: 'Updates & promos', description: 'Order ready, reminders, broadcasts to customers' },
  { id: 'want_leads', title: 'Collect enquiries', description: 'Names, numbers and what each person needs' },
  { id: 'want_support', title: 'Customer support', description: 'Tracking, complaints, hand over to staff' },
  { id: 'want_quotes', title: 'Quotes & invoices', description: 'Send prices, quotes and invoices on WhatsApp' },
  { id: 'want_forms', title: 'Forms & sign-ups', description: 'Registrations, applications, surveys' },
  { id: 'want_other', title: 'Something else', description: 'Type what you have in mind' },
];
const BOT_TRIGGER = /^(bot|bots|whatsapp bot|i want a bot|a bot|chatbot)[.!]*$/;
const INTAKE_HOURS = 24;

const wantsOf = (c: Contact): string[] => { try { return JSON.parse(c.intake_wants || '[]'); } catch { return []; } };

function jobsList(c: Contact, first: boolean): Reply {
  const chosen = wantsOf(c);
  const rows = BOT_JOBS.filter((j) => !chosen.includes(j.title));
  return {
    type: 'list',
    body: first ? 'Great, thanks! What should the bot do for you? Pick from the list.' : 'What else should it do?',
    button: 'Choose',
    rows,
  };
}

export function intakeSummary(c: Contact): string {
  const wants = wantsOf(c);
  return `🤖 Bot lead${c.name ? ': ' + c.name : ''}\n🏪 ${c.intake_business || 'Business not given'}\n✅ Wants: ${wants.length ? wants.join(', ') : 'not chosen yet'}${c.source ? '\n📣 From: ' + c.source : ''}`;
}

function finishIntake(c: Contact, now: number, extra: Partial<Contact> = {}): Decision {
  const done = { ...c, ...extra };
  return {
    replies: [{ type: 'text', body: ACK }],
    patch: { ...extra, intake_step: null, mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1, welcomed_at: now },
    alert: 'new lead',
    summary: intakeSummary(done),
    why: 'intake done',
  };
}

function startIntake(c: Contact, now: number, source: string): Decision {
  return {
    replies: [{ type: 'text', body: `Hi${first(c)} 👋 Let's build your WhatsApp bot.\n\nWhat kind of business is it? Tell us a little about it.` }],
    patch: { mode: 'bot', human_until: 0, intake_step: 'business', intake_at: now, intake_business: null, intake_wants: '[]', lead: 1, interest: 'bot', source: c.source ?? source },
    why: 'intake: business?',
  };
}

/** While the two questions are running. Null = not in the questions (the normal rules apply). */
function intake(c: Contact, m: Incoming, t: string, now: number): Decision | null {
  if (!c.intake_step || now - (c.intake_at ?? 0) > INTAKE_HOURS * HOUR) return null;
  if (m.kind === 'sticker' || m.kind === 'reaction' || (m.kind === 'text' && PLEASANTRIES.test(t))) return { replies: [], patch: {}, why: 'intake: pleasantry' };
  if (has(t, HUMAN) || m.buttonId === 'human') return finishIntake(c, now);
  if (c.intake_step === 'business') {
    if (m.kind !== 'text') return finishIntake(c, now);                       // a photo or voice note: let a person look
    const business = (m.text || '').trim().slice(0, 500);
    return {
      replies: [{ type: 'flow', body: 'Great, thanks! What should the bot do for you? Tap below and tick everything that applies.', cta: 'Choose', flow: 'bot_jobs', screen: 'JOBS' }],
      patch: { intake_step: 'wants', intake_business: business, intake_at: now },
      why: 'intake: wants?',
    };
  }
  if (c.intake_step === 'wants' || c.intake_step === 'wants_text') {
    const wants = wantsOf(c);
    if (m.flow) {
      const picked = (m.flow.jobs ?? []).map((id) => BOT_JOBS.find((j) => j.id === `want_${id}`)?.title).filter((x): x is string => !!x);
      const other = (m.flow.other ?? '').trim().slice(0, 300);
      return finishIntake(c, now, { intake_wants: JSON.stringify([...new Set([...wants, ...picked, ...(other ? [other] : [])])]) });
    }
    const job = BOT_JOBS.find((j) => j.id === m.buttonId);
    if (job && job.id === 'want_other') return { replies: [{ type: 'text', body: 'Sure! Type what you would like the bot to do.' }], patch: { intake_step: 'wants_text', intake_at: now }, why: 'intake: other?' };
    if (job) {
      const next = [...new Set([...wants, job.title])];
      const left = BOT_JOBS.filter((j) => j.id !== 'want_other' && !next.includes(j.title)).length;
      if (!left) return finishIntake(c, now, { intake_wants: JSON.stringify(next) });
      return {
        replies: [{ type: 'buttons', body: `✅ ${next.join(', ')}\n\nAnything else?`, buttons: [{ id: 'want_more', title: '➕ Add another' }, { id: 'want_done', title: "✅ That's all" }] }],
        patch: { intake_wants: JSON.stringify(next), intake_at: now },
        why: 'intake: more?',
      };
    }
    if (m.buttonId === 'want_more') return { replies: [jobsList(c, false)], patch: { intake_at: now }, why: 'intake: wants?' };  // older single-choice list
    if (m.buttonId === 'want_done') return finishIntake(c, now);
    if (m.kind === 'text' && t) return finishIntake(c, now, { intake_wants: JSON.stringify([...wants, (m.text || '').trim().slice(0, 300)]) });
    return finishIntake(c, now);
  }
  return null;
}

export function decide(c: Contact, m: Incoming, now: number): Decision {
  const t = norm(m.text || '');
  const teamOnIt = inHumanMode(c, now) && c.last_human_at >= c.handover_at && c.last_human_at > 0;

  // 1. Someone from the team has replied in this chat: the bot says nothing at all.
  if (teamOnIt) return { replies: [], patch: {}, alert: 'waiting', why: 'quiet: team handling' };

  // "Text BOT" (the bots ad), the WhatsApp-bot ad link, or "Get a quote" on a bot answer: two questions first.
  const running = intake(c, m, t, now);
  if (running) return running;
  const botLead = BOT_TRIGGER.test(t) || /^hi hovina,? i'?d like (a )?whatsapp bot/.test(t) || m.buttonId === 'start_bot' || (m.referral && interestOf(norm(`${m.referral.headline ?? ''} ${m.referral.body ?? ''} ${t}`)) === 'bot');
  // Asked already this week? A typed "BOT" then goes to the normal answers; tapping "Get a quote" always starts the questions.
  const askedRecently = !!(c.intake_wants && c.intake_wants !== '[]' && now - (c.intake_at ?? 0) < 7 * 24 * HOUR);
  if (botLead && (m.buttonId === 'start_bot' || !askedRecently)) {
    const source = m.referral ? `ad: ${m.referral.headline || 'Facebook/Instagram'}` : BOT_TRIGGER.test(t) ? 'ad: Text BOT' : m.buttonId === 'start_bot' ? 'chat: bot' : 'link: bot';
    return startIntake(c, now, source);
  }

  // 2. Came from a Click-to-WhatsApp ad, or one of our ad links ("Hi Hovina, I'd like a website").
  const lead = LEAD_PHRASE.exec(t);
  if (m.referral || lead) {
    const interest = interestOf(lead ? lead[2] : norm(`${m.referral?.headline ?? ''} ${m.referral?.body ?? ''} ${t}`)) ?? 'other';
    const source = m.referral ? `ad: ${m.referral.headline || m.referral.source_url || 'Facebook/Instagram'}` : `link: ${interest}`;
    const what = { website: 'a website', bot: 'a WhatsApp bot', app: 'a web app or system', video: 'a video', other: 'your project' }[interest] ?? 'your project';
    const body =
      `Hi${first(c)}, thanks for reaching Hovina! 👋\n\n` +
      `Tell us a little about your business and what you'd like ${what} to do, and someone from the team will reply right here shortly 🙌`;
    return handover(c, now, LEAD_HOURS, 'new lead', { type: 'text', body }, { lead: 1, interest, source });
  }

  // 3. Reactions, thanks, ok, 👍: never a reply.
  if (m.kind === 'sticker' || m.kind === 'reaction') return { replies: [], patch: {}, why: 'reaction' };
  if (m.kind === 'text' && (!t || PLEASANTRIES.test(t))) return { replies: [], patch: {}, why: 'pleasantry' };

  // 4. Photos, voice notes, documents, locations: for a person.
  if (m.kind !== 'text' && m.kind !== 'button' && m.kind !== 'interactive') return handover(c, now, HUMAN_HOURS, `sent a ${m.kind}`, null);

  // 5. Asked for a person.
  if (has(t, HUMAN)) return handover(c, now, HUMAN_HOURS, 'asked for a person', { type: 'text', body: ackText(now) });

  // 6. Tapped a button from one of our answers.
  if (m.buttonId === 'human') return handover(c, now, HUMAN_HOURS, 'asked for a person', { type: 'text', body: ackText(now) });
  const st = m.buttonId ? START[m.buttonId] : undefined;
  if (st) {
    return handover(c, now, LEAD_HOURS, 'new lead', {
      type: 'text',
      body: `Great choice! Tell us a little about your business and what you'd like ${st.ask} to do. Someone from the team will reply right here shortly 🙌`,
    }, { lead: 1, interest: st.interest, source: c.source ?? `chat: ${st.ask.replace(/^an? /, '')}` });
  }

  // 7. About something we make: answer it (also while a chat waits for the team, as long as nobody has replied yet).
  const k = keywordAnswer(t);
  if (k) {
    const newLead = !!k.interest && !c.lead;
    const more = k.buttons ? '' : '\n\nTell us about your business and what you need, and someone from the team will take it from there 🙌';
    return {
      replies: [k.buttons ? { type: 'buttons', body: k.body, buttons: k.buttons } : { type: 'text', body: k.body + more }],
      patch: { ...(k.interest ? { lead: 1, interest: c.interest ?? k.interest, source: c.source ?? 'chat' } : {}), welcomed_at: now, ...(inHumanMode(c, now) ? {} : { mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1 }) },
      alert: newLead ? 'new lead' : 'waiting',
      why: `info: ${k.interest || 'contact'}`,
    };
  }

  // 8. Anything else (hi, a question, a story): one short note at most every 12 hours, then a person takes it.
  if (inHumanMode(c, now)) return { replies: [], patch: {}, alert: 'waiting', why: 'quiet: waiting for team', askAi: m.kind === 'text' };
  return { ...handover(c, now, HUMAN_HOURS, 'new message', null), askAi: m.kind === 'text' };
}

// ---------- AI (Cloudflare Workers AI) ----------

export type AiIntent = 'smalltalk' | 'website' | 'bot' | 'app' | 'video' | 'human';
export interface AiAnswer { intent: AiIntent; reply: string }

const NEXT_BUTTONS: Record<string, Btn[]> = {
  website: [{ id: 'start_web_landing', title: 'Landing Page $60' }, { id: 'start_web_business', title: 'Business site $120' }, { id: 'start_web_shop', title: 'E-commerce $350' }],
  bot: [{ id: 'start_bot', title: '✍️ Get a quote' }, TALK],
  app: [{ id: 'start_app', title: '✍️ Tell us your idea' }, TALK],
  video: [{ id: 'start_video', title: '✍️ Get a quote' }, TALK],
};

/** Parse the model's JSON answer; anything odd → null (the normal rules answer instead). */
export function parseAi(raw: string): AiAnswer | null {
  const m = /\{[\s\S]*\}/.exec(raw ?? '');
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { intent?: string; reply?: string };
    const intent = String(j.intent ?? '').toLowerCase() as AiIntent;
    const reply = String(j.reply ?? '').trim();
    if (!['smalltalk', 'website', 'bot', 'app', 'video', 'human'].includes(intent) || !reply) return null;
    return { intent, reply };
  } catch { return null; }
}

/** A reply the AI may send: short, no prices or links we don't have. */
export function safeAiReply(reply: string): boolean {
  if (reply.length > 700) return false;
  const prices = reply.match(/(?:\$|usd\s?|us\$)\s?(\d[\d,.]*)/gi) ?? [];
  if (prices.some((p) => !['60', '120', '350'].includes(p.replace(/[^\d.]/g, '').replace(/\.+$/, '').replace(/\.0+$/, '')))) return false;
  const links = reply.match(/(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|co\.zw|net|org|io|app)\b\S*/gi) ?? [];
  if (links.some((l) => !/hovina\.co\.zw/i.test(l))) return false;
  return true;
}

/** Turn the AI's answer into what we send. `fallback` is what the rules would have done. */
export function aiDecision(c: Contact, ai: AiAnswer | null, now: number, fallback: Decision): Decision {
  if (!ai || !safeAiReply(ai.reply)) return fallback;
  const waiting = inHumanMode(c, now);
  if (ai.intent === 'smalltalk') {
    return { replies: [{ type: 'text', body: ai.reply }], patch: { welcomed_at: now }, alert: waiting ? 'waiting' : undefined, why: 'ai: small talk' };
  }
  if (ai.intent === 'human') {
    return { ...handover(c, now, HUMAN_HOURS, 'asked for a person', { type: 'text', body: ai.reply }), why: 'ai: to a person' };
  }
  const buttons = NEXT_BUTTONS[ai.intent];
  const lead = { lead: 1, interest: c.interest ?? ai.intent, source: c.source ?? 'chat' };
  return {
    replies: [buttons ? { type: 'buttons', body: ai.reply, buttons } : { type: 'text', body: ai.reply }],
    patch: { ...lead, welcomed_at: now, ...(waiting ? {} : { mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1 }) },
    alert: c.lead ? 'waiting' : 'new lead',
    why: `ai: ${ai.intent}`,
  };
}

/** When someone from the team sends a message from the inbox: the bot steps back for the next 24 hours. */
export function teamReplied(now: number): Partial<Contact> {
  return { mode: 'human', last_human_at: now, human_until: now + HUMAN_HOURS * HOUR, ack_sent: 1 };
}
