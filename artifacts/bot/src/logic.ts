// The Hovina bot's brain: given one incoming message and what we know about the chat, decide what (if anything) to send.
// Pure (no database, no network) so it is easy to test. Rules that keep it from being annoying:
//  - Once a person is handling a chat ("human" mode) the bot says nothing, except ONE "someone will reply" note per handover.
//  - Thanks / ok / 👍 never get a reply.
//  - The full welcome is sent at most once every 12 hours; after that a short menu.
//  - A message the bot does not understand gets one "here's what I can do"; a second one goes to a person instead of looping.

export const HOUR = 3600_000;
export const HUMAN_HOURS = 24;     // how long a handover lasts after the last thing the team said (or the handover itself)
export const LEAD_HOURS = 48;
export const WELCOME_EVERY = 12 * HOUR;
export const UNKNOWN_WINDOW = 12 * HOUR;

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
}

export interface Incoming {
  kind: string;               // text, button, image, audio, location, ...
  text: string;               // the text, or the button title
  buttonId?: string;          // id of a tapped reply button
  referral?: { headline?: string; source_url?: string; source_type?: string } | null; // set when they came from a Click-to-WhatsApp ad
}

export type Reply =
  | { type: 'text'; body: string }
  | { type: 'buttons'; body: string; buttons: { id: string; title: string }[] };

export interface Decision {
  replies: Reply[];
  patch: Partial<Contact>;    // what to change on the contact
  alert?: string;             // tell the team (new lead, handover, waiting customer)
  why: string;                // short label, for the inbox and tests
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const has = (t: string, words: string[]) => words.some((w) => (w.includes(' ') ? t.includes(w) : new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(t)));

const PLEASANTRIES = /^(ok(ay)?|k|kk|sure|cool|great|nice|alright|alright then|noted|thanks?|thank you( so much| very much)?|thanx|thx|ty|ndatenda|maita basa|tatenda|appreciated|perfect|good|fine|yes thanks|will do|👍|🙏|👌|❤️|😊|🙂|👍🏽|👍🏾|🙏🏽|🙏🏾)[ .!🙏👍]*$/u;
const GREETING = /^(hi+|hey+|hello+|helo|hie|hy|yo|mhoro|mhoroi|makadini|makadii|wadii|good (morning|afternoon|evening|day)|morning|evening|howzit|how are you)\b/;
const HUMAN = ['talk to a person', 'talk to someone', 'speak to', 'real person', 'human', 'agent', 'call me', 'phone me', 'can i call', 'manager', 'representative', 'someone help', 'customer care', 'whatsapp me'];
const RESUME = /^(menu|bot|start|start over|restart|main menu)$/;
const LEAD_PHRASE = /^hi hovina,? i'?d like (a |an )?(.+)$/;

export const MENU_BUTTONS = [
  { id: 'web', title: '🌐 A website' },
  { id: 'bot', title: '🤖 A WhatsApp bot' },
  { id: 'human', title: '🙋 Talk to a person' },
];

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

export function ackText(now: number): string {
  return businessOpen(now)
    ? "Thanks! Someone from the Hovina team will reply right here shortly 🙌"
    : "Thanks! We're offline right now, so someone from the team will reply right here first thing in the morning 🙌";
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

function handover(c: Contact, now: number, hours: number, why: string, first: Reply | null, extra: Partial<Contact> = {}): Decision {
  return {
    replies: first ? [first] : [{ type: 'text', body: ackText(now) }],
    patch: { mode: 'human', handover_at: now, human_until: now + hours * HOUR, ack_sent: 1, unknown_count: 0, ...extra },
    alert: why,
    why,
  };
}

export function decide(c: Contact, m: Incoming, now: number): Decision {
  const t = norm(m.text || '');

  // 1. A person is on it: stay quiet. One "someone will reply" note per handover, and only if nobody from the team has replied yet.
  if (inHumanMode(c, now)) {
    if (RESUME.test(t)) return { replies: [menu(c, now, true)], patch: { mode: 'bot', human_until: 0, welcomed_at: now, unknown_count: 0 }, why: 'back to bot' };
    if (!c.ack_sent && c.last_human_at < c.handover_at) {
      return { replies: [{ type: 'text', body: ackText(now) }], patch: { ack_sent: 1 }, alert: 'waiting', why: 'ack once' };
    }
    return { replies: [], patch: {}, alert: 'waiting', why: 'quiet: team handling' };
  }

  // 2. Came from a Click-to-WhatsApp ad, or from one of our ad links ("Hi Hovina, I'd like a website").
  const lead = LEAD_PHRASE.exec(t);
  if (m.referral || lead) {
    const interest = interestOf(lead ? lead[2] : `${m.referral?.headline ?? ''} ${t}`) ?? 'other';
    const source = m.referral ? `ad: ${m.referral.headline || m.referral.source_url || 'Facebook/Instagram'}` : `link: ${interest}`;
    const what = { website: 'a website', bot: 'a WhatsApp bot', app: 'a web app or system', video: 'a video', other: 'your project' }[interest] ?? 'your project';
    const body =
      `Hi${c.name ? ' ' + c.name.split(' ')[0] : ''}, thanks for reaching Hovina! 👋\n\n` +
      `Tell us a little about your business and what you'd like ${what} to do, and someone from the team will reply right here` +
      (businessOpen(now) ? ' shortly.' : ' first thing in the morning.');
    return handover(c, now, LEAD_HOURS, 'new lead', { type: 'text', body }, { lead: 1, interest, source });
  }

  // 3. Buttons.
  const id = m.buttonId;
  if (id === 'human') return handover(c, now, HUMAN_HOURS, 'asked for a person', null);
  if (id === 'web') return info(c, PRICES, 'website', [{ id: 'web_quote', title: '✍️ Get started' }, { id: 'human', title: '🙋 Ask a question' }]);
  if (id === 'bot') return info(c, BOTS, 'bot', [{ id: 'bot_quote', title: '✍️ Get a quote' }, { id: 'human', title: '🙋 Ask a question' }]);
  if (id === 'web_quote' || id === 'bot_quote') {
    const interest = id === 'web_quote' ? 'website' : 'bot';
    return handover(c, now, LEAD_HOURS, 'new lead', {
      type: 'text',
      body: `Great! Tell us about your business and what you'd like the ${interest} to do. Someone from the team will reply right here${businessOpen(now) ? ' shortly' : ' first thing in the morning'} 🙌`,
    }, { lead: 1, interest, source: c.source ?? 'bot menu' });
  }
  if (id === 'menu') return { replies: [menu(c, now, true)], patch: { welcomed_at: now, unknown_count: 0 }, why: 'menu' };

  // 4. Photos, voice notes, documents, locations: a person should look at those (stickers are just a reaction).
  if (m.kind === 'sticker' || m.kind === 'reaction') return { replies: [], patch: {}, why: 'reaction' };
  if (m.kind !== 'text' && m.kind !== 'button' && m.kind !== 'interactive') {
    return handover(c, now, HUMAN_HOURS, `sent a ${m.kind}`, null);
  }
  // Thanks / ok / 👍: no reply, ever.
  if (!t || PLEASANTRIES.test(t)) return { replies: [], patch: {}, why: 'pleasantry' };

  if (RESUME.test(t)) return { replies: [menu(c, now, true)], patch: { welcomed_at: now, unknown_count: 0 }, why: 'menu' };
  if (has(t, HUMAN)) return handover(c, now, HUMAN_HOURS, 'asked for a person', null);

  // 5. Keywords.
  const interest = interestOf(t);
  const pricey = has(t, ['price', 'prices', 'pricing', 'cost', 'costs', 'how much', 'marii', 'quote', 'charge', 'rates', 'fee', 'fees', 'packages', 'package']);
  if (interest === 'bot') return info(c, BOTS, 'bot', [{ id: 'bot_quote', title: '✍️ Get a quote' }, { id: 'human', title: '🙋 Ask a question' }]);
  if (interest === 'app') return handover(c, now, LEAD_HOURS, 'new lead', { type: 'text', body: `${APPS}\n\nTell us what you have in mind and someone from the team will reply right here 🙌` }, { lead: 1, interest: 'app', source: c.source ?? 'chat' });
  if (interest === 'video') return handover(c, now, HUMAN_HOURS, 'asked about video', null, { interest: 'video' });
  if (interest === 'website' || pricey) return info(c, PRICES, 'website', [{ id: 'web_quote', title: '✍️ Get started' }, { id: 'human', title: '🙋 Ask a question' }]);
  if (has(t, ['where are you', 'location', 'address', 'located', 'office', 'hours', 'open', 'contact', 'email', 'website link'])) {
    return { replies: [{ type: 'buttons', body: '📍 We work online across Zimbabwe and beyond.\n\n🌐 hovina.co.zw\n📧 dev@hovina.co.zw\n🕗 Mon to Sat, 8am to 6pm', buttons: MENU_BUTTONS }], patch: { unknown_count: 0 }, why: 'contact info' };
  }

  // 6. Greeting, or their very first message.
  if (GREETING.test(t) || !c.welcomed_at) return { replies: [menu(c, now)], patch: { welcomed_at: now, unknown_count: 0 }, why: 'welcome' };

  // 7. Not understood. Once: show what we can do. Twice: a person takes it (no loops).
  const recent = now - c.unknown_at < UNKNOWN_WINDOW ? c.unknown_count : 0;
  if (recent >= 1) return handover(c, now, HUMAN_HOURS, 'bot did not understand', { type: 'text', body: `I've passed your message to the team. ${ackText(now)}` });
  return {
    replies: [{ type: 'buttons', body: "I'm Hovina's assistant, so I may not have understood that. Pick an option, or just type your question and a person will help.", buttons: MENU_BUTTONS }],
    patch: { unknown_count: recent + 1, unknown_at: now },
    why: 'not understood',
  };
}

function info(c: Contact, body: string, interest: string, buttons: { id: string; title: string }[]): Decision {
  return { replies: [{ type: 'buttons', body, buttons }], patch: { interest: c.interest ?? interest, unknown_count: 0 }, why: `info: ${interest}` };
}

function menu(c: Contact, now: number, force = false): Reply {
  const fresh = force || now - c.welcomed_at > WELCOME_EVERY;
  const first = c.name ? ' ' + c.name.split(' ')[0] : '';
  return {
    type: 'buttons',
    body: fresh
      ? `Hi${first} 👋 Welcome to *Hovina*. We build websites, WhatsApp bots and systems for businesses of every size.\n\nWhat can we help you with?`
      : 'How can we help? 👇',
    buttons: MENU_BUTTONS,
  };
}

/** When someone from the team sends a message from the inbox: the bot steps back for the next 24 hours. */
export function teamReplied(now: number): Partial<Contact> {
  return { mode: 'human', last_human_at: now, human_until: now + HUMAN_HOURS * HOUR, ack_sent: 1 };
}
