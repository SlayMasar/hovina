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
  intake_plan?: string | null;
  intake_chosen?: string | null;
  pay_plan?: string | null;      // plan being paid for
  pay_amount?: number | null;    // USD charged now (the setup fee)
  pay_phone?: string | null;     // EcoCash number charged, 2637...
  pay_ref?: string | null;       // Pesepay reference
  pay_poll?: string | null;      // Pesepay poll url
  pay_at?: number | null;        // when the request was sent
  paid_at?: number | null;
  pay_nudged?: number | null;    // when the team was told they tapped pay but did not pay
  pay_kind?: string | null;      // 'monthly' while paying a monthly fee in the chat
  intake_nudged?: number | null; // when the "Still there?" reminder went out (once per person)
  notes?: string | null;
  blocked?: number;
  last_dir?: string | null;     // who wrote last: 'in' (them) or 'out' (us)
  last_in_at?: number | null;   // their last message (WhatsApp's 24-hour window runs from it)
  brain_notes?: string | null;
  ad_ref?: string | null;              // JSON: the Click-to-WhatsApp ad they first came from
  pinned_at?: number | null;      // pinned to the top of the inbox list  // the brain's notes card about this customer (JSON: business, need, plan, worries)
}

export interface Incoming {
  kind: string;               // text, button, image, audio, location, ...
  text: string;               // the text, or the button title
  buttonId?: string;          // id of a tapped reply button
  referral?: { headline?: string; body?: string; source_url?: string; source_type?: string } | null; // set when they came from a Click-to-WhatsApp ad
  flow?: { jobs?: string[]; other?: string } | null;  // answers from the "what should the bot do" form (tick boxes)
  order?: { ids: string[]; note?: string } | null;    // a basket sent from the WhatsApp shop (product ids; the same item twice counts once)
}

export type Reply =
  | { type: 'text'; body: string }
  | { type: 'buttons'; body: string; buttons: { id: string; title: string }[] }
  | { type: 'list'; body: string; button: string; rows: { id: string; title: string; description?: string }[] }
  | { type: 'flow'; body: string; cta: string; flow: 'bot_jobs'; screen: string }
  | { type: 'card'; image: string; body: string; buttons: { id: string; title: string }[] }   // a photo with reply buttons under it
  | { type: 'video'; link: string; caption: string }
  | { type: 'carousel'; body: string; cards: { image: string; body: string; buttons: { id: string; title: string }[] }[] };  // swipeable cards with a photo each

export interface Decision {
  replies: Reply[];
  patch: Partial<Contact>;    // what to change on the contact
  alert?: string;             // tell the team (new lead, handover, waiting customer)
  why: string;                // short label, for the inbox and tests
  askAi?: boolean;            // the rules had nothing specific: the AI may answer instead (see aiDecision)
  summary?: string;           // a ready lead summary for the team's alert
  charge?: { phone: string; planId: string; amount: number };  // send this EcoCash payment request (the Worker does it, through Mejesi's Pesepay)
  checkPay?: boolean;         // look up whether the pending payment went through
  /** Mid-flow and the message may not answer what we asked: the AI reads the chat and says. advance = what to do if it IS the answer (null: no answer expected). */
  step?: { advance: Decision | null };
}

export const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
const has = (t: string, words: string[]) => words.some((w) => (w.includes(' ') ? t.includes(w) : new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(t)));

const PLEASANTRIES = /^(ok(ay)?|k|kk|sure|cool|great|nice|alright|alright then|noted|thanks?|thank you( so much| very much)?|thanx|thx|ty|ndatenda|maita basa|tatenda|appreciated|perfect|good|fine|yes thanks|will do|👍|🙏|👌|❤️|😊|🙂|👍🏽|👍🏾|🙏🏽|🙏🏾)[ .!🙏👍]*$/u;
const HUMAN = ['consultant', 'talk to us', 'talk to a person', 'talk to someone', 'speak to', 'real person', 'human', 'agent', 'call me', 'phone me', 'can i call', 'manager', 'representative', 'someone help', 'customer care', 'whatsapp me'];
const LEAD_PHRASE = /^hi hovina,? i'?d like (a |an )?(.+)$/;
/** An advert of ours that sells a bot (its headline or text says bot, assistant or autopilot). A future advert for something else just doesn't say those words. */
const BOT_AD = /\b(bots?|chatbots?|assistants?|autopilot)\b/;
/** A bare hello, or "send"/"info": nothing yet to answer. */
const GREETING = /^(hi+|hie|hey+|hello+|hallo|hullo|mhoro|makadii|makadini|hesi|howzit|yo|boe|bho+|maresero|maresewo|mareswera|maswera|mamuka|muri sei|tiripo|ndiripo|unjani|mangwanani|masikati|manheru|wadii|sawubona|salibonani|good (morning|afternoon|evening)|send|info|information|start|help|test|ok(ay)?)(\s+(there|hovina|team|guys|sir|madam|bro|please|pliz))?[.!?\s]*$/;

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
  'Plans start at *$100 setup + $20/month*. Tap "Get a quote" and we\'ll suggest the right one for you.';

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
  if (/\b(logistics|enterprises?|investments?|holdings|motors|auto|autos|electronics|hardware|boutique|salon|studio|store|shop|traders?|trading|company|services|solutions|group|pvt|ltd|official|beauty|fashions?|designs?|media|photography)\b/i.test(c.name ?? '')) return '';   // a business name
  if (w.replace(/[^\p{L}]/gu, '').length < 2) return '';
  if (/[@\d_./:#]/.test(w) || w.length > 20) return '';   // an email, a handle, a number or a link is not a first name
  if (w.length > 3 && w === w.toUpperCase() && /\p{Lu}/u.test(w)) return '';
  if (/^(the|mr|mrs|ms|dr)\.?$/i.test(w)) return '';
  if (!/^[\p{Script=Latin}'’-]+$/u.test(w.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, ''))) return '';   // another script, or letters mixed with symbols
  if (/^(ndine|ndiri|ini|zita|business|shop|store|logistics|official|mambo|mister|sir|madam|baba|mai|amai|sekuru|gogo)$/i.test(w)) return '';   // words that are not a first name
  return ' ' + w.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '');
};
const NOTE_EVERY = 12 * HOUR;

/** A person should take this chat. The customer gets at most one short note per 12 hours (none if `note` is null and one was sent recently). */
export function handover(c: Contact, now: number, hours: number, why: string, note: Reply | null, extra: Partial<Contact> = {}): Decision {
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
const TALK: Btn = { id: 'human', title: 'Talk to a consultant' };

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

/** The four tick boxes in the form, one per plan (titles up to 24 characters). The smallest plan covering the ticks is suggested. */
export const BOT_JOBS: { id: string; title: string; description: string; plan: PlanId }[] = [
  { id: 'want_answer', title: 'Answer customers 24/7', description: 'Catalogue, FAQs and a team inbox for up to 3 staff', plan: 'assistant' },
  { id: 'want_sell', title: 'Sell & take payments', description: 'Orders, EcoCash or card, delivery or pickup', plan: 'sales' },
  { id: 'want_ai', title: 'Understand anything (AI)', description: 'Any wording, English & Shona, learns your documents', plan: 'ai' },
  { id: 'want_connect', title: 'Branches & my systems', description: 'Many numbers, ERP or CRM, custom workflows', plan: 'enterprise' },
  { id: 'want_other', title: 'Something else', description: 'Type what you have in mind', plan: 'assistant' },
]

export type PlanId = 'assistant' | 'sales' | 'ai' | 'enterprise';
const SITE = 'https://hovina.co.zw';
/** The four plans (the same as the price flyer). The card photo is that plan's part of the full flyer. */
export const PLANS: { id: PlanId; name: string; price: string; short: string; points: string[]; body: string }[] = [
  { id: 'assistant', name: 'WhatsApp Assistant', price: '$100 setup + $20/month', short: 'Catalogue, smart replies, team inbox', points: ['Photo catalogue', 'Smart auto-replies', 'Team inbox, up to 3 staff'],
    body: 'Run your WhatsApp like a real business: a photo catalogue, smart replies that answer your FAQs from trigger words, and a shared team inbox for up to 3 staff.' },
  { id: 'sales', name: 'Sales Bot', price: '$200 setup + $30/month', short: 'Checkout, EcoCash & card, fulfilment', points: ['Cart & checkout', 'EcoCash, card or cash', 'Order fulfilment'],
    body: 'Everything in WhatsApp Assistant, plus a cart and checkout: customers order and pay with EcoCash, card or cash without leaving WhatsApp, and you track orders, stock and sales.' },
  { id: 'ai', name: 'AI Bot', price: '$400 setup + $50/month', short: 'Understands any wording, learns your docs', points: ['Understands any wording', 'English & Shona', 'Learns your documents'],
    body: 'Everything in Sales Bot, now with AI: it understands any wording in English and Shona, answers from your own documents, recommends products and follows up for you.' },
  { id: 'enterprise', name: 'Enterprise Bot', price: "Let's talk", short: 'Custom, many branches, your systems', points: ['Many numbers & branches', 'ERP & CRM links', 'Custom AI & dashboards'],
    body: 'Built around your organisation: several numbers or branches, links to your ERP and CRM, custom AI agents, workflows and dashboards.' },
];
const RANK: PlanId[] = ['assistant', 'sales', 'ai', 'enterprise'];
/** The website packages (the same as the website price flyer). All once-off, no monthly hosting fees. */
export const WEB_PLANS: { id: string; name: string; price: string; points: string[]; all: string[] }[] = [
  { id: 'web_landing', name: 'Landing Page', price: '$60 once-off', points: ['Single, focused page', 'Map & WhatsApp button', 'Shows up on Google'], all: ['Single, focused page', 'About & photos', 'Map & contacts', 'WhatsApp button', 'Shows up on Google'] },
  { id: 'web_business', name: 'Business Website', price: '$120 once-off', points: ['Up to 5 pages', 'Services & gallery', 'Contact form'], all: ['Up to 5 pages', 'Services & gallery', 'Contact form', 'News you update', 'Your own design'] },
  { id: 'web_shop', name: 'E-commerce Website', price: '$350 once-off', points: ['Products or bookings', 'EcoCash, card or cash', 'Admin portal'], all: ['Products or bookings', 'Secure checkout', 'EcoCash, card or cash', 'Orders & stock', 'Vouchers & promos', 'Admin portal'] },
  { id: 'web_app', name: 'Web Application', price: "Let's talk", points: ['Portals & dashboards', 'Management systems', 'Automation'], all: ['Built to your needs', 'Portals & dashboards', 'Management systems', 'Automation', 'Scalable & secure'] },
];
/** "What do you mainly need?" (one choice) and the package it points to. */
export const WEB_NEEDS: { id: string; title: string; description: string; plan: string }[] = [
  { id: 'need_landing', title: 'Put us on the map', description: 'One page: about, photos, map and a WhatsApp button', plan: 'web_landing' },
  { id: 'need_business', title: 'Show our services & work', description: 'Up to 5 pages, gallery, contact form, news', plan: 'web_business' },
  { id: 'need_shop', title: 'Sell or take bookings', description: 'Products or bookings, paid with EcoCash, card or cash', plan: 'web_shop' },
  { id: 'need_app', title: 'A custom system/portal', description: 'Dashboards, portals, management systems', plan: 'web_app' },
  { id: 'need_unsure', title: 'Not sure yet', description: "We'll suggest the best fit", plan: 'web_business' },
];
type AnyPlan = { id: string; name: string; price: string; points: string[]; body?: string; all?: string[] };
const ALL_PLANS: AnyPlan[] = [...PLANS, ...WEB_PLANS];
const idsOf = (id?: string | null) => String(id ?? '').split('+').filter(Boolean);
/** A plan, or a basket of several ("sales+web_landing": bots first, then websites): its price is the setup fees added up, plus the monthly fees of the bots. */
export function planOf(id?: string | null): AnyPlan | undefined {
  const parts = idsOf(id);
  if (parts.length <= 1) return ALL_PLANS.find((p) => p.id === id);
  const ps = parts.map((x) => ALL_PLANS.find((p) => p.id === x));
  if (ps.some((p) => !p || setupFee(p) == null)) return undefined;
  const list = ps as AnyPlan[];
  const setup = list.reduce((n, p) => n + (setupFee(p) ?? 0), 0);
  const month = list.reduce((n, p) => n + (monthlyOf(p) ?? 0), 0);
  const hasBot = list.some((p) => !isWeb(p.id));
  return { id: parts.join('+'), name: list.map((p) => p.name).join(' + '), price: `$${setup} ${hasBot ? 'setup' : 'once-off'}${month ? ` + $${month}/month` : ''}`, points: list.flatMap((p) => p.points).slice(0, 3) };
}
const isWeb = (id?: string | null) => idsOf(id).length > 0 && idsOf(id).every((x) => x.startsWith('web_'));
const hasWeb = (id?: string | null) => idsOf(id).some((x) => x.startsWith('web_'));
const hasBot = (id?: string | null) => idsOf(id).some((x) => !x.startsWith('web_'));
export const planNameOf = (id?: string | null) => planOf(id)?.name ?? String(id ?? '');

/** Ticks from the earlier forms (before the 4-box form), and the plan each points to. */
const OLD_TICKS: Record<string, PlanId> = {
  'Answer questions': 'assistant', 'Collect enquiries': 'assistant', 'Customer support': 'assistant', 'Updates & promos': 'assistant', 'Forms & sign-ups': 'assistant',
  'Show products & prices': 'assistant', 'Auto-answer FAQs': 'assistant', 'Staff share one WhatsApp': 'assistant', 'Organise chats & leads': 'assistant',
  'Take orders': 'sales', 'Take payments': 'sales', 'Bookings': 'sales', 'Quotes & invoices': 'sales', 'Order fulfilment': 'sales', 'Track stock & sales': 'sales',
  'Understand any message': 'ai', 'Answer from my documents': 'ai', 'Smart follow-ups': 'ai', 'Book appointments': 'ai',
  'Several numbers/branches': 'enterprise', 'Connect to my systems': 'enterprise',
};

/** The smallest plan that covers everything they ticked. */
export function suggestPlan(wants: string[]): PlanId {
  let best = 0;
  for (const w of wants) {
    const job = BOT_JOBS.find((j) => j.title === w);
    const plan = job && job.id !== 'want_other' ? job.plan : OLD_TICKS[w];
    if (plan) best = Math.max(best, RANK.indexOf(plan));
  }
  return RANK[best];
}

/** Example videos, one per plan (Enterprise is "let's talk"). */
export const EXAMPLES: Partial<Record<PlanId, { file: string; caption: string }>> = {
  assistant: { file: 'assistant-demo.mp4', caption: 'A WhatsApp Assistant in action: smart replies answer the usual questions, customers browse the catalogue, and your team takes over in one shared inbox.' },
  sales: { file: 'sales-bot-demo.mp4', caption: "A Sales Bot in action: a customer browses, picks, pays with EcoCash, and the order lands on the owner's phone." },
  ai: { file: 'ai-bot-demo.mp4', caption: 'An AI Bot in action: it understands Shona and voice notes, answers from your price list, builds a quote and follows up by itself.' },
};

const PAY_BTN = (id: string): Btn => ({ id: `choose_${id}`, title: 'Pay with EcoCash' });
/** "Pay & start" (EcoCash right here) and "Talk to a consultant" for people who need a human before paying. "Let's talk" plans have no price to pay, so they only get the person. */
/** The consultant button on a plan card remembers which plan it was on (human_sales), so the team's alert can say so. */
const talkOn = (p: AnyPlan): Btn => ({ id: `human_${p.id}`, title: TALK.title });
const talkTap = (id?: string) => id === 'human' || !!id?.startsWith('human_');
const payOrTalk = (p: AnyPlan): Btn[] => (setupFee(p) == null ? [talkOn(p)] : [PAY_BTN(p.id), talkOn(p)]);

/** The swipeable cards of the bot plans, or (web) of the website packages. */
export function plansCarousel(web = false, recommended?: string | null): Reply {
  // The plan we suggested goes FIRST: people tap the button on the first card they see, and in the chats that was the cheapest plan whatever we had suggested.
  const all: AnyPlan[] = web ? WEB_PLANS : PLANS;
  const first = all.find((p) => p.id === recommended);
  const ordered = first ? [first, ...all.filter((p) => p !== first)] : all;
  return {
    type: 'carousel',
    body: web ? 'Swipe to see all our website packages 👉' : 'Swipe to see all our plans 👉',
    cards: ordered.map((p) => ({
      image: `${SITE}/bot-plans/card-${p.id}.jpg`,
      body: `${p === first ? '⭐ *Recommended for you*\n' : ''}*${p.name}*\n${p.price}\n\n${p.points.map((x) => '• ' + x).join('\n')}`,
      buttons: payOrTalk(p),
    })),
  };
}

export function planCard(p: AnyPlan): Reply {
  if (isWeb(p.id)) {
    return {
      type: 'card', image: `${SITE}/bot-plans/card-${p.id}.jpg`,
      body: `*${p.name}*\n${p.price}\n\n${(p.all ?? p.points).map((x) => '• ' + x).join('\n')}\n\nEvery website includes free hosting (no monthly fees), an info@ email that comes to your WhatsApp, and a month of free support.`,
      buttons: [...payOrTalk(p), { id: 'plans_list_web', title: '📋 Other packages' }].slice(0, 3),
    };
  }
  const buttons = payOrTalk(p);
  buttons.push(EXAMPLES[p.id as PlanId] ? { id: `example_${p.id}`, title: '🎬 See an example' } : { id: 'plans_list', title: '📋 Other plans' });
  return { type: 'card', image: `${SITE}/bot-plans/plan-${p.id}.jpg`, body: `*${p.name}*\n${p.price}\n\n${p.body}`, buttons };
}

/** WEB: after "what do you mainly need": suggest a package and show the website packages carousel. */
function showWebPlans(c: Contact, now: number, need: string, planId: string): Decision {
  const plan = planOf(planId)!;
  const done = { ...c, intake_wants: JSON.stringify([need]), intake_plan: plan.id };
  return {
    replies: [{ type: 'text', body: `Thanks! For that, we'd suggest the *${plan.name}*: ${plan.price}.` }, plansCarousel(true, plan.id)],
    patch: { intake_step: 'web_plans', intake_wants: JSON.stringify([need]), intake_plan: plan.id, intake_at: now, lead: 1 },
    alert: 'new lead',
    summary: intakeSummary(done),
    why: 'web: plans',
  };
}

function startWeb(c: Contact, now: number, source: string): Decision {
  return {
    replies: [{ type: 'text', body: `Hi${first(c)} 👋 Let's build your website.\n\nWhat kind of business is it? Tell us a little about it.` }],
    patch: { mode: 'bot', human_until: 0, intake_step: 'web_business', intake_at: now, intake_business: null, intake_wants: '[]', intake_plan: null, intake_chosen: null, lead: 1, interest: 'website', source: c.source ?? source },
    why: 'web: business?',
  };
}

/**
 * Schools and other organisations (churches, hospitals, NGOs, councils, banks...) always get the Enterprise Bot:
 * what they need (fees, records, many staff, their own systems) is a build we quote after a talk, whatever they ticked.
 */
const SCHOOL_WORDS = /\b(schools?|primary|secondary|high school|college|academy|university|varsity|polytechnic|institute|kindergarten|kindergaten|creche|pre-?school|ecd|boarding|chikoro|zvikoro)\b/;
const ORG_WORDS = /\b(church|churches|ministries|parish|mission|assembly of god|hospital|clinic|medical cent(?:er|re)|ngo|non-?profit|foundation|council|municipality|ministry of|government|parastatal|bank|insurance|microfinance|building society|group of companies|holdings|association|union|sacco)\b/;
export function orgKind(business?: string | null): 'school' | 'org' | null {
  const t = norm(business || '');
  if (!t || /\btutor/.test(t) && !SCHOOL_WORDS.test(t.replace(/\btutor\w*/g, ''))) return null;   // a private tutor is a small business
  if (SCHOOL_WORDS.test(t)) return 'school';
  if (ORG_WORDS.test(t)) return 'org';
  return null;
}
const ORG_LINE = {
  school: "For a school, we build a full *School Assistant*: fees and EcoCash payments, results, notices, trips and applications, all on WhatsApp and linked to your school records.",
  org: "For an organisation like yours, we build an *Enterprise Bot* around how you work: many staff and branches, your records and systems, and the dashboards you need.",
};

/** After the tick boxes: suggest a plan and show the plans catalogue. The team gets the lead now. */
function showPlans(c: Contact, now: number, wants: string[]): Decision {
  const org = orgKind(c.intake_business);
  // Small businesses often tick every box, "Branches & my systems" too, and then got "Enterprise: Let's talk" with no price to pay.
  // For them the AI Bot (which does everything ticked except many branches) is the suggestion; Enterprise stays for organisations, or when branches is the point.
  let id = org ? 'enterprise' : suggestPlan(wants);
  const allTicked = id === 'enterprise' && wants.filter((w) => BOT_JOBS.some((j) => j.title === w && j.id !== 'want_other')).length >= 3;
  if (!org && allTicked) id = 'ai';
  const plan = planOf(id)!;
  const done = { ...c, intake_wants: JSON.stringify(wants), intake_plan: plan.id };
  return {
    replies: [
      { type: 'text', body: org ? `Thanks! ${ORG_LINE[org]}\n\nThat's our *${plan.name}*: we agree what you need, then give you a quote. Tap *Talk to a consultant* on it below 👇` : `Thanks! ${wants.some((w) => BOT_JOBS.some((j) => j.title === w)) ? 'From what you ticked' : 'From what you told us'}, we'd suggest the *${plan.name}*: ${plan.price}.${allTicked ? ' (Several branches or your own systems? That is the *Enterprise Bot*, also below.)' : ''}` },
      plansCarousel(false, plan.id),
    ],
    patch: { intake_step: 'plans', intake_wants: JSON.stringify(wants), intake_plan: plan.id, intake_at: now, lead: 1 },
    alert: 'new lead',
    summary: intakeSummary(done),
    why: 'intake: plans',
  };
}

const BOT_TRIGGER = /^(bot|bots|whatsapp bot|i want a bot|a bot|chatbot)[.!]*$/;

/**
 * Universal codes: a message that is exactly one of these always starts its flow, whatever the chat is doing
 * (in the middle of other questions, waiting for the team, or already handled by the team). Add new flows here.
 */
export const CODES: { name: string; match: RegExp; buttons?: string[]; start: (c: Contact, now: number) => Decision }[] = [
  // Older messages had "See plans & prices" on the start_bot id, which restarted the questions: the button's words win, so it always shows the plans.
  { name: 'PRICES_TAP', match: /^see plans (?:&|and) prices$/, start: (c, now) => pricesDecision(c, now, 'Here are our bot plans 👇') },
  { name: 'BOT', match: BOT_TRIGGER, buttons: ['start_bot'], start: (c, now) => startIntake(c, now, c.source ?? 'ad: Text BOT') },
  // "See plans" on the follow-up template sent to people who finished the questions before the plans existed.
  { name: 'PLANS', match: /(?!)/, buttons: ['see_plans'], start: (c, now) => showPlans(c, now, wantsOf(c)) },
  // "Watch a demo" and "See plans & prices" on the reply to someone who is lost.
  { name: 'DEMO', match: /(?!)/, buttons: ['see_demo'], start: (c, now) => demoDecision(c, now, 'Want one like this for your business? 👇') },
  { name: 'PRICES', match: /(?!)/, buttons: ['see_prices'], start: (c, now) => pricesDecision(c, now, 'Here are our bot plans 👇') },
  // Someone already chatting with us (e.g. answering "a website or a WhatsApp bot?") gets the website packages straight away; a fresh chat is asked about its business first.
  { name: 'WEB', match: /^(web|website|websites|a website|web site|i want a website)[.!]*$/, start: (c, now) => (teamHandling(c, now) ? { replies: [], patch: {}, alert: 'waiting', why: 'quiet: team handling' } : chattedRecently(c, now) ? webPricesDecision(c, now, 'Here are our website packages 👇') : startWeb(c, now, c.source ?? 'code: WEB')) },
];
export const codeFor = (t: string, buttonId?: string) => CODES.find((k) => k.match.test(t) || (!!buttonId && !!k.buttons?.includes(buttonId)));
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

// ---------- paying for a chosen plan (EcoCash via Pesepay) ----------

/** What is charged now: the setup fee ("$100 setup + $20/month" → 100, "$60 once-off" → 60). Null for "Let's talk" plans, which a person quotes. */
export function setupFee(p: { price: string }): number | null {
  const m = /^\$(\d+(?:\.\d+)?)/.exec(p.price);
  return m ? Number(m[1]) : null;
}
export const monthlyOf = (p: { price: string }): number | null => {
  const m = /\+\s*\$(\d+(?:\.\d+)?)\s*\/\s*month/.exec(p.price);
  return m ? Number(m[1]) : null;
};
export const usd = (n: number) => '$' + (Number.isInteger(n) ? n : n.toFixed(2));

/** An EcoCash (Econet) number typed any usual way → 263771234567, or null. */
export function ecoNumber(text: string): string | null {
  const d = String(text ?? '').replace(/[\s()+-]/g, '');
  const m = /^(?:263|0)?(7[78]\d{7})$/.exec(d);
  return m ? '263' + m[1] : null;
}
export const localNumber = (p: string) => '0' + p.replace(/^263/, '');

/** What a website client must send us. */
export const WEB_NEEDS_LIST = [
  'Your business name, logo (if you have one) and photos',
  'What to say: about, services, prices, contact details and where you are',
  'Sites or colours you like for the look',
  'Shop or bookings: your products or services with prices, and company details so customers can pay by EcoCash',
];
/** What a client must send us, by plan. The Assistant needs no EcoCash papers (customers do not pay inside the chat); Sales Bot and above do; the AI Bot also needs documents to learn from. */
export function botNeeds(planId?: string | null): string[] {
  const ids = idsOf(planId);
  const base = [
    'Your company registration certificate (to register your business with Meta)',
    "A new SIM card for the bot's own WhatsApp number (or any of your phone numbers that's not already on WhatsApp)",
    'Your products list with prices and photos (the catalogue on your current WhatsApp is a good start)',
    'Your opening hours, location and the questions customers ask most, and other info you think we should train the assistant to be able to answer',
  ];
  if (ids.includes('sales') || ids.includes('ai')) base.splice(1, 0, 'Your company details for EcoCash, so customers can pay you inside the chat');
  if (ids.includes('ai')) base.push('Your documents (price lists, policies, FAQs) for the AI to learn from');
  return base;
}
const howBot = (planId?: string | null) =>
  "Here's how it works 👇\n\n" +
  `We set up a WhatsApp bot on its own number, linked to your products and company info. Customers can ${idsOf(planId).some((x) => x === 'sales' || x === 'ai') ? 'browse, enquire, place orders and pay' : 'browse and enquire'}, and you get the notifications on your phone and on your web dashboard.\n\n` +
  '*What we need from you:*\n' + botNeeds(planId).map((n) => `• ${n}`).join('\n') + '\n\n' +
  'We do the whole setup, and start as soon as we have these ✅';
const HOW_WEB =
  "Here's how it works 👇\n\n" +
  'We design and build your website, send you a preview link to look at on your phone, make your changes, then put it online with free hosting.\n\n' +
  '*What we need from you:*\n' + WEB_NEEDS_LIST.map((n) => `• ${n}`).join('\n') + '\n\n' +
  'We do the build ✅';

function askNumber(p: AnyPlan, fee: number, again = false, intro = '', monthly = false): Reply[] {
  const month = monthlyOf(p);
  if (monthly && !again) return [{ type: 'text', body: `${intro}Your *${p.name}* monthly fee is *${usd(fee)}*. We'll send an EcoCash payment request to your phone.\n\nWhich EcoCash number should we charge? Reply with it, for example *0771234567* 👇` }];
  const head = again
    ? "That doesn't look like an EcoCash number. EcoCash numbers start with 077 or 078 🙂\n\nWhich EcoCash number should we charge? Reply with it, for example *0771234567* (or type *cancel* to stop)."
    : `To get started, the setup fee for the *${p.name}* is *${usd(fee)}*${month ? ` (the ${usd(month)}/month only starts once it is live)` : ''}. We'll send an EcoCash payment request to your phone.\n\nWhich EcoCash number should we charge? Reply with it, for example *0771234567* 👇`;
  return [{ type: 'text', body: intro + head }];
}

export function startPay(c: Contact, now: number, p: AnyPlan, fee: number): Decision {
  const patch = { intake_chosen: p.id, intake_step: 'pay_number', intake_at: now, pay_plan: p.id, pay_amount: fee, pay_phone: null, pay_ref: null, pay_poll: null, pay_at: null, pay_nudged: null, pay_kind: null };
  return {
    replies: askNumber(p, fee, false, `Great choice! 🙌 You picked the *${p.name}*.\n\n`),
    patch,
    why: 'plan chosen: asking for the EcoCash number',     // no alert yet: the team is told once, when it is paid (or when they ask for a consultant)
  };
}

const PAY_ESCAPE = /^(?:home|menu|cancel|back|stop|exit|no|nope|never ?mind|leave it|not now|later)[.!?\s]*$/;
/** Talk about paying ("how do I pay", "which number", "ndobhadhara sei"): only then does an open payment keep the chat on the EcoCash number. */
export const PAY_TALK = /\b(pay|paying|paid|payment|bhadhar\w*|eco ?cash|number|nhamba|charge|prompt|pin)\b/i;
export const PAY_STALE = 60 * 60_000;
/** An open payment lets go of the chat when they write about something else ("Hi", "ok", a question), or after an hour.
 *  Their message is then answered as usual: asking for an EcoCash number is never casual, only after "Pay with EcoCash" or a clear "I want to pay". */
export function stalePay(c: Contact, m: Incoming, now: number): boolean {
  if (c.intake_step !== 'pay_number' || m.buttonId === 'pay_change') return false;
  const t = m.kind === 'text' ? m.text ?? '' : '';
  if (t && (ecoNumber(t) || /\d{3}/.test(t))) return false;
  if (now - (c.intake_at ?? 0) > PAY_STALE) return true;
  return m.kind === 'text' && !PAY_TALK.test(t);
}

/** The pay_number / pay_wait steps. A question (or a request for a person) goes to the team, as everywhere else. */
function payStep(c: Contact, m: Incoming, now: number): Decision | null {
  const monthly = c.pay_kind === 'monthly';
  const p = planOf(c.pay_plan) ?? (monthly ? { id: c.pay_plan ?? 'custom', name: 'monthly plan', price: '', points: [] } : undefined);
  const fee = c.pay_amount ?? (p && !monthly ? setupFee(p) : null);
  if (!p || fee == null) return finishIntake(c, now);
  if (m.kind !== 'text') {
    if (m.buttonId === 'pay_change') return { replies: askNumber(p, fee, false, '', monthly), patch: { intake_step: 'pay_number', intake_at: now }, why: 'pay: change number' };
    return m.kind === 'button' || m.kind === 'interactive' ? { replies: [], patch: {}, why: 'pay: ignored button' } : finishIntake(c, now);
  }
  const num = ecoNumber(m.text);
  if (num) {
    return {
      replies: [{ type: 'text', body: `📲 Sending a payment request of *${usd(fee)}* to *${localNumber(num)}*.\n\nCheck your phone and enter your EcoCash PIN to approve it. I'll confirm here as soon as it goes through ✅` }],
      patch: { intake_step: 'pay_wait', intake_at: now, pay_phone: num, pay_ref: null, pay_poll: null, pay_at: now },
      charge: { phone: num, planId: p.id, amount: fee },
      why: 'pay: charge',
    };
  }
  if (c.intake_step === 'pay_wait') return { replies: [], patch: { intake_at: now }, checkPay: true, why: 'pay: check' };
  if (PAY_ESCAPE.test(norm(m.text ?? ''))) return { replies: [{ type: 'text', body: 'No problem 👍 Nothing was charged. Tap *Pay with EcoCash* on a plan any time, or type *BOT* to start again.' }], patch: { intake_step: 'plans', intake_at: now }, why: 'pay: cancelled' };
  const words = (m.text ?? '').trim().split(/\s+/).length;
  if ((m.text ?? '').includes('?') || words >= 3) return { ...finishIntake(c, now), askAi: true, step: { advance: null } };     // a question, not a number: the AI may answer and keep their place
  // Only a try at a number ("077 12") gets "that doesn't look like an EcoCash number". "Hi", "ok" and the like are answered by the AI, with no push for the number.
  if (/\d/.test(m.text ?? '')) return { replies: askNumber(p, fee, true), patch: { intake_at: now }, why: 'pay: not a number' };
  return { ...finishIntake(c, now), askAi: true, step: { advance: null } };
}

/** After the money arrives: thank them and hand the chat to the team (the build itself is done by hand). */
/** "Pay now" on the monthly reminder: ask for the EcoCash number for this month's fee (the same steps as the setup fee). */
export function startMonthlyPay(c: Contact, plan: string, amount: number, now: number): Decision {
  const p = planOf(plan) ?? { id: plan, name: 'monthly plan', price: '', points: [] };
  return {
    replies: askNumber(p, amount, false, '', true),
    patch: { mode: 'bot', human_until: 0, intake_step: 'pay_number', intake_at: now, pay_plan: plan, pay_amount: amount, pay_kind: 'monthly', pay_phone: null, pay_ref: null, pay_poll: null, pay_at: null, pay_nudged: now },
    why: 'monthly: asking for the EcoCash number',
  };
}

/** A monthly fee arrived: thank them with the new date, back to the team's normal handling. */
export function monthlyPaidDecision(c: Contact, now: number, paidUntil: string): Decision {
  const p = planOf(c.pay_plan);
  return {
    replies: [{ type: 'text', body: `✅ Payment received: *${usd(c.pay_amount ?? 0)}* for your ${p?.name ?? 'monthly plan'}. Thank you! 🎉\n\nYou're paid up until *${paidUntil}*.` }],
    patch: { intake_step: null, pay_kind: null, mode: 'human', handover_at: now, human_until: now + HUMAN_HOURS * HOUR, ack_sent: 1, welcomed_at: now },
    why: 'monthly paid',
  };
}

export function paidDecision(c: Contact, now: number): Decision {
  const p = planOf(c.pay_plan);
  const web = isWeb(c.pay_plan);
  const both = hasWeb(c.pay_plan) && hasBot(c.pay_plan);
  const how = both ? `${howBot(c.pay_plan)}\n\n*And for the website:*\n${HOW_WEB.replace(/^Here's how it works 👇\n\n/, '')}` : web ? HOW_WEB : howBot(c.pay_plan);
  return {
    replies: [
      { type: 'text', body: `✅ Payment received: *${usd(c.pay_amount ?? 0)}* for the *${p?.name ?? 'plan'}*. Thank you! 🎉` },
      { type: 'text', body: `${how}\n\nSend what we need right here in this chat, and someone from Hovina will start your ${both ? 'bot and website' : web ? 'website' : 'bot'} and reply shortly 🙌` },
    ],
    patch: { intake_step: null, mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1, welcomed_at: now, paid_at: now, lead: 1 },
    why: 'paid',
  };
}

/** The message that tells the owner someone paid. */
export function paidAlert(c: Contact, link: string): string {
  const p = planOf(c.pay_plan);
  return `💰 *PAID*: ${c.name ?? 'Someone'} (+${c.phone}) paid ${usd(c.pay_amount ?? 0)} (setup) for the *${p?.name ?? c.pay_plan}*\n` +
    `📱 EcoCash ${c.pay_phone ? localNumber(c.pay_phone) : ''}${c.pay_ref ? ` · ref ${c.pay_ref}` : ''}\n\nNext: get their ${isWeb(c.pay_plan) ? 'logo, photos and content' : 'documents and SIM'}.${isWeb(c.pay_plan) ? '' : `\nWhen it's live, send me: *live ${localNumber(c.phone)}* (I'll remind you before each month runs out).`}\nChat: ${link}`;
}

/** The team's nudge: they tapped Pay with EcoCash an hour ago and nothing was paid. */
export const NUDGE_AFTER = HOUR;
export function nudgeAlert(c: Contact, link: string): string {
  const p = planOf(c.pay_plan);
  return `⏳ *Tapped pay, no payment yet*: ${c.name ?? 'Someone'} (+${c.phone}) chose the *${p?.name ?? c.pay_plan}* (${usd(c.pay_amount ?? 0)} setup) and stopped${c.pay_phone ? ' after the EcoCash request' : ' before sending an EcoCash number'}.\n\nFollow up: ${link}`;
}

export function payFailedReplies(c: Contact, reason: 'failed' | 'expired' | 'unavailable'): Reply[] {
  const head = reason === 'failed' ? "The EcoCash payment didn't go through (it was declined or cancelled)." : reason === 'expired' ? "We didn't get an approval on your phone in time." : "We couldn't send the EcoCash request just now.";
  return [{ type: 'text', body: `${head} 😕\n\nSend your EcoCash number again to retry (*${usd(c.pay_amount ?? 0)}*).` }];
}

export function intakeSummary(c: Contact): string {
  const wants = wantsOf(c);
  const plan = planOf(c.intake_plan), chosen = planOf(c.intake_chosen);
  const ok = c.interest !== 'website' ? orgKind(c.intake_business) : null;
  return `${c.interest === 'website' ? '🌐 Website lead' : ok === 'school' ? '🏫 School lead · Enterprise' : ok === 'org' ? '🏢 Organisation lead · Enterprise' : '🤖 Bot lead'}${c.name ? ': ' + c.name : ''}\n🏪 ${c.intake_business || 'Business not given'}\n✅ Wants: ${wants.length ? wants.join(', ') : 'not chosen yet'}` +
    (chosen ? `\n📦 Chose: ${chosen.name} (${chosen.price})` : plan ? `\n💡 Suggested: ${plan.name} (${plan.price})` : '') +
    (c.source ? '\n📣 From: ' + c.source : '');
}

/** A later alert about a lead the team already has the full summary of: who, and only what is new. */
function followUp(c: Contact, alert: string): string {
  const who = `${c.name ?? 'Someone'} (+${c.phone})`;
  const chosen = planOf(c.intake_chosen), paying = planOf(c.pay_plan);
  return alert === 'plan chosen' && chosen ? `📦 Plan chosen: ${who}\n${chosen.name} (${chosen.price})`
    : `🙋 Asked for a consultant: ${who}` + (paying ? `\n📦 Was about to pay for: ${paying.name} (${usd(c.pay_amount ?? 0)} setup)` : '');
}

function finishIntake(c: Contact, now: number, extra: Partial<Contact> = {}, body = ACK, alert = 'new lead'): Decision {
  const done = { ...c, ...extra };
  return {
    replies: [{ type: 'text', body }],
    patch: { ...extra, intake_step: null, mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1, welcomed_at: now },
    alert,
    summary: c.intake_plan ? followUp(done, alert) : intakeSummary(done),     // the full lead alert already went out when the plans were shown
    why: 'intake done',
  };
}

/** The first question of the bot flow (no name on purpose). One example each for selling, a service and a digital product. */
export const BUSINESS_QUESTION =
  "Hi 👋 I was hoping you'd drop by!\n\n" +
  'Tell me a little about your business. What do you sell or what services do you offer, and where are you based?\n\n' +
  'For example:\n• "I run a clothing shop in Harare"\n• "I offer catering in Mutare"\n• "I want a bot to help my kids learn Chinese"';

/** The same question for someone who was already chatting in the last few hours: no fresh "hello", straight to the point. */
export const BUSINESS_QUESTION_AGAIN =
  "Great, let's get your bot set up 🙌 What kind of business is it for?\n\n" +
  'Tell me what you sell or the services you offer, and where you\'re based.\n\n' +
  'For example:\n• "I run a clothing shop in Harare"\n• "I offer catering in Mutare"\n• "I want a bot to help my kids learn Chinese"';
const RECENT_HOURS = 6;
/** Has this person been chatting with us (the bot or the team) in the last few hours? */
const chattedRecently = (c: Contact, now: number) => Math.max(c.welcomed_at || 0, c.handover_at || 0, c.intake_at || 0, c.last_human_at || 0) > now - RECENT_HOURS * HOUR;

function startIntake(c: Contact, now: number, source: string): Decision {
  return {
    replies: [{ type: 'text', body: chattedRecently(c, now) ? BUSINESS_QUESTION_AGAIN : BUSINESS_QUESTION }],
    patch: { mode: 'bot', human_until: 0, intake_step: 'business', intake_at: now, intake_business: null, intake_wants: '[]', intake_plan: null, intake_chosen: null, lead: 1, interest: 'bot', source: c.source ?? source },
    why: 'intake: business?',
  };
}

const NOT_A_BUSINESS = /\b(?:i (?:do ?n'?t|dont) have (?:a |any )?(?:business|shop|company)|no business|not (?:a|for a|for my) business|just (?:looking|checking|curious|browsing)|(?:sold|selling|for sale) here|what do you sell|are you selling|do you sell)\b/;

/** The one reminder for people who sent BOT and went quiet at the first question. */
export const INTAKE_NUDGE = 'Still there? 👋 Just tell me what your business is, even one word like "salon" or "shop" 🙂';
const NUDGE_WAIT = 3 * HOUR;
/**
 * Due when: still at the business question, asked 3+ hours ago, the bot spoke last, nobody from the team stepped in, never reminded,
 * their last message is under 22 hours old (WhatsApp's 24-hour window), and it is daytime in Harare (7am to 8pm).
 */
export function intakeNudgeDue(c: Contact, now: number): boolean {
  if (c.intake_step !== 'business' || c.intake_nudged || c.blocked) return false;
  if (c.mode === 'human' && (c.human_until ?? 0) > now) return false;
  if ((c.last_human_at ?? 0) > (c.intake_at ?? 0)) return false;
  if (c.last_dir && c.last_dir !== 'out') return false;
  const asked = c.intake_at ?? 0;
  if (now - asked < NUDGE_WAIT) return false;
  if (!c.last_in_at || now - c.last_in_at > 22 * HOUR) return false;
  const hour = new Date(now + 2 * HOUR).getUTCHours();
  return hour >= 7 && hour < 20;
}

/** What the chat is waiting for, in words for the AI. Null = nothing in particular. */
export function pendingQuestion(c: Contact, now: number): string | null {
  if (!c.intake_step || now - (c.intake_at ?? 0) > INTAKE_HOURS * HOUR) return null;
  const pay = planOf(c.pay_plan);
  switch (c.intake_step) {
    case 'business': return 'what kind of business they run (what they sell or the services they offer, and where): the bot asked "Tell me a little about your business"';
    case 'wants': case 'wants_text': return 'what the bot should do for them (the bot sent a tick-box form: tap "Choose")';
    case 'plans': return 'for them to pick a bot plan from the cards the bot sent (tap "Pay with EcoCash" on one) or tap "Talk to a consultant"';
    case 'web_business': return 'what kind of business the website is for';
    case 'web_needs': return 'what the website should mainly do (the bot sent a list to choose from)';
    case 'web_plans': return 'for them to pick a website package from the cards the bot sent (tap "Pay with EcoCash") or tap "Talk to a consultant"';
    case 'pay_number': return `nothing urgent: they tapped "Pay with EcoCash" for the ${pay?.name ?? 'plan'} (${usd(c.pay_amount ?? 0)} setup fee). Answer what they said. Only if they bring up paying, remind them to reply with their EcoCash number; never push them to pay`;
    case 'pay_wait': return 'for them to approve the EcoCash payment request on their phone';
  }
  return null;
}

/** Where this chat stands, for the AI: what we're waiting for, what we already know, and whether a person from the team is on it. */
export function chatBrief(c: Contact, now: number): string {
  const ago = (ms?: number | null) => { if (!ms) return ''; const m = Math.round((now - ms) / 60_000); return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const lines: string[] = [];
  const pending = pendingQuestion(c, now);
  lines.push(pending ? `- The bot is waiting for: ${pending}.` : '- The bot is not waiting for anything in particular.');
  if (c.interest) lines.push(`- They are interested in: ${c.interest === 'bot' ? 'a WhatsApp bot' : c.interest}.`);
  if (c.intake_business) lines.push(`- Their business, in their words: "${c.intake_business.slice(0, 200)}".`);
  const wants = wantsOf(c);
  if (wants.length) lines.push(`- What they want the bot to do: ${wants.join(', ').slice(0, 250)}.`);
  const sug = planOf(c.intake_plan);
  if (sug) lines.push(`- The plan the bot suggested: ${sug.name} (${sug.price}).`);
  const chosen = planOf(c.intake_chosen);
  if (chosen && chosen !== sug) lines.push(`- The plan they picked: ${chosen.name} (${chosen.price}).`);
  if (c.paid_at) lines.push(`- They PAID ${usd(c.pay_amount ?? 0)} ${ago(c.paid_at)}: the team is now handling their build.`);
  else if (c.pay_at) lines.push(`- They tried to pay ${ago(c.pay_at)}; it has not gone through.`);
  if (c.last_human_at) lines.push(`- A person from the Hovina team last wrote in this chat ${ago(c.last_human_at)}.`);
  else if (inHumanMode(c, now)) lines.push('- The chat has been passed to the Hovina team; nobody from the team has replied yet.');
  return lines.join('\n');
}

/** A free-text reply that is clearly a description (a few words, not a question or a hello): taken as the answer without asking the AI. */
const clearAnswer = (t: string) => t.split(' ').length >= 3 && !QUESTION.test(t) && !GREETING.test(t) && !NOT_A_BUSINESS.test(t) && !CONFUSED.test(t);
/** The question again, short, for when the AI can't help (a hello in the middle of the questions). */
function reAsk(c: Contact, now: number, body: string): Decision { return { replies: [{ type: 'text', body }], patch: { intake_at: now }, why: 'intake: asked again' }; }

/** While the two questions are running. Null = not in the questions (the normal rules apply). */
function intake(c: Contact, m: Incoming, t: string, now: number): Decision | null {
  if (!c.intake_step || now - (c.intake_at ?? 0) > INTAKE_HOURS * HOUR) return null;
  if (m.kind === 'sticker' || m.kind === 'reaction' || (m.kind === 'text' && PLEASANTRIES.test(t))) return { replies: [], patch: {}, why: 'intake: pleasantry' };
  if (has(t, HUMAN) || talkTap(m.buttonId)) {
    const d = finishIntake(c, now);
    const asked = m.buttonId?.startsWith('human_') ? planOf(m.buttonId.slice(6)) : undefined;
    if (asked && d.summary) d.summary += `\n📦 About: ${asked.name} (${asked.price})`;
    return d;
  }
  if (c.intake_step === 'pay_number' || c.intake_step === 'pay_wait') return payStep(c, m, now);
  if (c.intake_step === 'business') {
    if (m.kind !== 'text') return finishIntake(c, now);                       // a photo or voice note: let a person look
    const business = (m.text || '').trim().slice(0, 500);
    const advance: Decision = {
      replies: [{ type: 'flow', body: 'Great, thanks! What should the bot do for you? Tap below and tick everything that applies.', cta: 'Choose', flow: 'bot_jobs', screen: 'JOBS' }],
      patch: { intake_step: 'wants', intake_business: business, intake_at: now },
      why: 'intake: wants?',
    };
    if (clearAnswer(t)) return advance;
    // "Hello", "How?", "Teaching", "I don't have a business, I want to see what's sold": the AI reads the chat and says whether it answers the question.
    // Without the AI: a hello or a non-answer gets the question again; one or two words are taken as the business, as before.
    const fallback = GREETING.test(t) || NOT_A_BUSINESS.test(t) || QUESTION.test(t) ? reAsk(c, now, 'Hi 👋 What kind of business is it? Tell me what you sell or the services you offer.') : advance;
    return { ...fallback, why: fallback === advance ? advance.why : 'intake: not a business', askAi: true, step: { advance } };
  }
  if (c.intake_step === 'wants' || c.intake_step === 'wants_text') {
    const wants = wantsOf(c);
    if (m.flow) {
      const picked = (m.flow.jobs ?? []).map((id) => BOT_JOBS.find((j) => j.id === `want_${id}`)?.title).filter((x): x is string => !!x);
      const other = (m.flow.other ?? '').trim().slice(0, 300);
      return showPlans(c, now, [...new Set([...wants, ...picked, ...(other ? [other] : [])])]);
    }
    const job = BOT_JOBS.find((j) => j.id === m.buttonId);
    if (job && job.id === 'want_other') return { replies: [{ type: 'text', body: 'Sure! Type what you would like the bot to do.' }], patch: { intake_step: 'wants_text', intake_at: now }, why: 'intake: other?' };
    if (job) {
      const next = [...new Set([...wants, job.title])];
      const left = BOT_JOBS.filter((j) => j.id !== 'want_other' && !next.includes(j.title)).length;
      if (!left) return showPlans(c, now, next);
      return {
        replies: [{ type: 'buttons', body: `✅ ${next.join(', ')}\n\nAnything else?`, buttons: [{ id: 'want_more', title: '➕ Add another' }, { id: 'want_done', title: "✅ That's all" }] }],
        patch: { intake_wants: JSON.stringify(next), intake_at: now },
        why: 'intake: more?',
      };
    }
    if (m.buttonId === 'want_more') return { replies: [jobsList(c, false)], patch: { intake_at: now }, why: 'intake: wants?' };  // older single-choice list
    if (m.buttonId === 'want_done') return showPlans(c, now, wants);
    if (m.kind === 'text' && t) {
      const advance = showPlans(c, now, [...wants, (m.text || '').trim().slice(0, 300)]);
      if (clearAnswer(t) && !GREETING.test(t)) return advance;
      const fallback = GREETING.test(t) || QUESTION.test(t) ? reAsk(c, now, 'Tap *Choose* above and tick what the bot should do for you 👆 Or just type it.') : advance;
      return { ...fallback, askAi: true, step: { advance } };
    }
    return finishIntake(c, now);
  }
  if (c.intake_step === 'web_business') {
    if (m.kind !== 'text') return finishIntake(c, now);
    if (!clearAnswer(t)) {
      const advance = intake({ ...c, intake_step: 'web_business_ok' }, m, t, now)!;
      const fallback = GREETING.test(t) || NOT_A_BUSINESS.test(t) || QUESTION.test(t) ? reAsk(c, now, 'Hi 👋 What kind of business is the website for?') : advance;
      return { ...fallback, askAi: true, step: { advance } };
    }
  }
  if (c.intake_step === 'web_business' || c.intake_step === 'web_business_ok') {
    if (m.kind !== 'text') return finishIntake(c, now);
    return {
      replies: [{ type: 'list', body: 'Great, thanks! What do you mainly need the website to do?', button: 'Choose', rows: WEB_NEEDS.map(({ id, title, description }) => ({ id, title, description })) }],
      patch: { intake_step: 'web_needs', intake_business: (m.text || '').trim().slice(0, 500), intake_at: now },
      why: 'web: needs?',
    };
  }
  if (c.intake_step === 'web_needs') {
    const need = WEB_NEEDS.find((n) => n.id === m.buttonId);
    if (need) return showWebPlans(c, now, need.title, need.plan);
    if (m.kind === 'text' && t) {
      const advance = showWebPlans(c, now, (m.text || '').trim().slice(0, 300), 'web_business');
      if (clearAnswer(t)) return advance;
      const fallback = GREETING.test(t) || QUESTION.test(t) ? reAsk(c, now, 'Pick one from the list above 👆, or tell me what the website should do.') : advance;
      return { ...fallback, askAi: true, step: { advance } };
    }
    return finishIntake(c, now);
  }
  if (c.intake_step === 'plans' || c.intake_step === 'web_plans') {
    const id = m.buttonId ?? '';
    if (id === 'plans_list_web') return { replies: [plansCarousel(true)], patch: { intake_at: now }, why: 'web: list' };
    const p = planOf(id.replace(/^plan_/, ''));
    if (id.startsWith('plan_') && p) return { replies: [planCard(p)], patch: { intake_at: now }, why: `plans: ${p.id}` };
    if (id === 'plans_list') return { replies: [plansCarousel()], patch: { intake_at: now }, why: 'plans: list' };
    const ex = id.startsWith('example_') ? planOf(id.slice(8)) : undefined;
    if (ex && EXAMPLES[ex.id as PlanId]) {
      return {
        replies: [
          { type: 'video', link: `${SITE}/bot-plans/${EXAMPLES[ex.id as PlanId]!.file}`, caption: EXAMPLES[ex.id as PlanId]!.caption },
          { type: 'buttons', body: 'Want one like this for your business?', buttons: [...payOrTalk(ex), { id: 'plans_list', title: '📋 Other plans' }] },
        ],
        patch: { intake_at: now }, why: 'plans: example',
      };
    }
    if (m.kind === 'text' && t.length <= 40) {
      const word = c.intake_step === 'web_plans'
        ? ([[/\blanding\b/, 'web_landing'], [/\bbusiness\b/, 'web_business'], [/\b(?:shop|e-?commerce|store)\b/, 'web_shop']] as const)
        : ([[/\bassistant\b/, 'assistant'], [/\bsales\b/, 'sales'], [/\bai\b/, 'ai'], [/\benterprise\b/, 'enterprise']] as const);
      const named = planOf(word.find(([re]) => re.test(t))?.[1]);
      if (named) return { replies: [planCard(named)], patch: { intake_at: now }, why: `plans: typed ${named.id}` };
    }
    const chosen = planOf(id.replace(/^choose_/, ''));
    if (id.startsWith('choose_') && chosen) {
      const fee = setupFee(chosen);
      if (fee != null) return startPay(c, now, chosen, fee);     // pay the setup fee by EcoCash, right here
      return finishIntake(c, now, { intake_chosen: chosen.id }, `Great choice! 🙌 You picked the *${chosen.name}*. This one is priced on what you need, so someone from Hovina will reply right here shortly to get ${isWeb(chosen.id) ? 'your website' : 'your build'} started.`, 'plan chosen');
    }
    return { ...finishIntake(c, now), askAi: m.kind === 'text', step: { advance: null } };      // a question or anything else: the AI reads the chat, answers and keeps their place; without it the team takes it from here
  }
  return null;
}

/** A basket sent from the WhatsApp shop: show what they picked with the total, and offer to pay now or talk to a person. The team hears about it straight away. */
export function orderDecision(c: Contact, m: Incoming, now: number): Decision {
  const ids = [...new Set(m.order?.ids ?? [])];
  const known = ids.map((id) => ALL_PLANS.find((p) => p.id === id)).filter((p): p is AnyPlan => !!p);
  const note = (m.order?.note ?? '').trim().slice(0, 300);
  const noteLine = note ? `\n✍️ ${note}` : '';
  const listing = known.map((p) => `• ${p.name}: ${p.price}`).join('\n');
  const payable = known.length > 0 && known.length === ids.length && known.every((p) => setupFee(p) != null);
  const base = { lead: 1, source: c.source ?? 'chat: shop basket' };
  if (!payable) {
    const names = known.length ? listing : 'Nothing we recognise';
    return {
      replies: [{ type: 'text', body: `Thanks! 🛒 We got your basket:\n\n${names}${noteLine}\n\nSomeone from Hovina will reply right here shortly to sort it out 🙌` }],
      patch: { ...base, interest: known.some((p) => isWeb(p.id)) && !known.some((p) => !isWeb(p.id)) ? 'website' : 'bot', mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1, welcomed_at: now, intake_step: null },
      alert: 'new lead',
      summary: `🛒 Basket: ${c.name ?? 'Someone'} (+${c.phone})\n${names}${noteLine}`,
      why: 'order: for a person',
    };
  }
  // bots first, then websites: the same order every time
  const sorted = [...known].sort((a, b) => Number(isWeb(a.id)) - Number(isWeb(b.id)));
  const id = sorted.map((p) => p.id).join('+');
  const plan = planOf(id)!;
  const fee = setupFee(plan)!;
  const month = monthlyOf(plan);
  const body = `🛒 *Your basket*\n\n${sorted.map((p) => `• ${p.name}: ${p.price}`).join('\n')}${noteLine}\n\n*Pay now: ${usd(fee)}*${month ? `\nThen ${usd(month)}/month, only once your bot is live.` : ''}\n\nPay by EcoCash right here, or talk to a consultant first 👇`;
  return {
    replies: [{ type: 'buttons', body, buttons: [PAY_BTN(id), talkOn(plan)] }],
    patch: { ...base, interest: sorted.some((p) => !isWeb(p.id)) ? 'bot' : 'website', intake_step: 'plans', intake_at: now, intake_chosen: id, intake_plan: id },
    alert: 'new lead',
    summary: `🛒 Basket: ${c.name ?? 'Someone'} (+${c.phone})\n${sorted.map((p) => `• ${p.name} (${p.price})`).join('\n')}${noteLine}\n💰 ${usd(fee)} setup${month ? ` + ${usd(month)}/month` : ''}\n(not paid yet; you'll get a PAID message if they pay)`,
    why: 'order: asking to pay',
  };
}

/** Someone who doesn't follow what this chat is ("I don't understand", "give me a clue", "what is this?", "?"), in English or Shona. */
const CONFUSED_SHORT = /^(?:\?+|huh\??|what\??|eh\??|sorry\??|confused|lost|explain|what now|ndoita sei|tsanangura)[.!?]*$/;
const CONFUSED_PHRASE = new RegExp('(?:^|\\b)(?:' + [
  "(?:do ?n'?t|didn'?t|not|nt|am not|iam not|im not)\\s*(?:understand|umderstand|undastand|understanding|umderstanding|get it|get you|follow)",
  "(?:iam|i am|im|i'm)\\s*(?:understanding|umderstanding)",   // "Iam umderstanding" is often "I'm not understanding" with the "not" lost
  "(?:i am|iam|im|i'm) (?:lost|confused)",
  '(?:give|gimme)(?: me)? (?:a |some )?clue', 'what do you mean', "what(?:'s|s| is) (?:this|that|going on)",
  'what (?:should|do) i (?:do|type|say|send)', 'explain (?:please|pliz|plz|more|better|again)',
  'handisi kunzwisisa', 'handinzwisise', 'handina kunzwisisa', 'hapana chandanzwa', 'zvinorevei', 'handisi kunzwa',
].join('|') + ')');
/** Someone who doesn't follow what this chat is ("I don't understand", "give me a clue", "what is this?", "?"), in English or Shona. Short messages only. */
export const CONFUSED = { test: (t: string) => t.length <= 70 && (CONFUSED_SHORT.test(t) || CONFUSED_PHRASE.test(t)) };

function confusedDecision(c: Contact, now: number): Decision {
  return {
    replies: [{ type: 'buttons', body: "No worries 😊 Hovina builds WhatsApp bots for businesses: they answer your customers, take orders and EcoCash payments, day and night.\n\nTap one to start:", buttons: [{ id: 'see_demo', title: 'Watch a demo' }, { id: 'see_prices', title: 'See plans & prices' }, TALK] }],
    patch: { welcomed_at: now },
    alert: inHumanMode(c, now) ? 'waiting' : undefined,
    why: 'confused: options',
  };
}
function demoDecision(c: Contact, now: number, body: string): Decision {
  const ex = EXAMPLES.sales!;
  return {
    replies: [{ type: 'video', link: `${SITE}/bot-plans/${ex.file}`, caption: ex.caption }, { type: 'buttons', body, buttons: [{ id: 'see_prices', title: 'See plans & prices' }, TALK] }],
    patch: { lead: 1, interest: c.interest ?? 'bot', source: c.source ?? 'chat: bot', welcomed_at: now },
    alert: inHumanMode(c, now) ? 'waiting' : undefined,
    why: 'demo',
  };
}
function webPricesDecision(c: Contact, now: number, body: string): Decision {
  return {
    replies: [{ type: 'text', body }, plansCarousel(true)],
    patch: { intake_step: 'web_plans', intake_at: now, lead: 1, interest: 'website', source: c.source ?? 'chat: website', ...(inHumanMode(c, now) ? { mode: 'bot', human_until: 0 } : {}) },
    why: 'web prices',
  };
}

/** The plan the brain noted for this customer, if any. */
function readPlanNote(c: Contact): string {
  try { return String((JSON.parse(c.brain_notes || '{}') as { plan?: string }).plan ?? ''); } catch { return ''; }
}

/** Buttons that must work from any message, whatever step the chat is on now (content and choices, never a restart). */
function strayButton(c: Contact, m: Incoming, now: number): Decision | null {
  const id = m.buttonId ?? '';
  if (!id || (m.kind !== 'button' && m.kind !== 'interactive')) return null;
  const step = c.intake_step ?? '';
  const inPlans = (step === 'plans' || step === 'web_plans') && now - (c.intake_at ?? 0) < INTAKE_HOURS * HOUR;
  const keep = inHumanMode(c, now) ? {} : { intake_at: now };
  if (!inPlans) {
    if (id === 'plans_list') return pricesDecision(c, now, 'Here are our bot plans 👇');
    if (id === 'plans_list_web') return webPricesDecision(c, now, 'Here are our website packages 👇');
    const ex = id.startsWith('example_') ? planOf(id.slice(8)) : undefined;
    if (ex && EXAMPLES[ex.id as PlanId]) {
      return {
        replies: [
          { type: 'video', link: `${SITE}/bot-plans/${EXAMPLES[ex.id as PlanId]!.file}`, caption: EXAMPLES[ex.id as PlanId]!.caption },
          { type: 'buttons', body: 'Want one like this for your business?', buttons: [...payOrTalk(ex), { id: 'plans_list', title: '📋 Other plans' }] },
        ],
        patch: { ...keep, intake_step: 'plans', intake_at: now }, alert: inHumanMode(c, now) ? 'waiting' : undefined, why: 'stray: example',
      };
    }
    const one = id.startsWith('plan_') ? planOf(id.slice(5)) : undefined;
    if (one) return { replies: [planCard(one)], patch: { intake_step: one.id.startsWith('web_') ? 'web_plans' : 'plans', intake_at: now }, why: `stray: ${one.id}` };
    // "Choose" on a plan with no fixed price (Enterprise, Web Application): a person takes it from here.
    const chosen = id.startsWith('choose_') ? planOf(id.slice(7)) : undefined;
    if (chosen && setupFee(chosen) == null) {
      if (inHumanMode(c, now)) return { replies: [], patch: { intake_chosen: chosen.id }, alert: 'waiting', why: 'stray: custom plan (team on it)' };
      return handover(c, now, LEAD_HOURS, 'new lead', { type: 'text', body: `Great choice! 🙌 The *${chosen.name}* is priced on what you need, so someone from Hovina will reply right here shortly to go through it with you.` }, { lead: 1, intake_chosen: chosen.id, interest: chosen.id.startsWith('web_') ? 'website' : 'bot' });
    }
  }
  // An answer from the "what should the bot do?" list after the chat moved on: counted, then the plans.
  if (step !== 'wants' && step !== 'wants_text') {
    const job = BOT_JOBS.find((j) => j.id === id);
    if (job && job.id === 'want_other') return { replies: [{ type: 'text', body: 'Sure! Type what you would like the bot to do.' }], patch: { intake_step: 'wants_text', intake_at: now }, why: 'stray: want other' };
    if (job) return showPlans(c, now, [...new Set([...wantsOf(c), job.title])]);
    if (id === 'want_done') return showPlans(c, now, wantsOf(c));
    if (id === 'want_more') return { replies: [jobsList(c, false)], patch: { intake_step: 'wants', intake_at: now }, why: 'stray: wants?' };
  }
  if (step !== 'web_needs') {
    const need = WEB_NEEDS.find((n) => n.id === id);
    if (need) return showWebPlans(c, now, need.title, need.plan);
  }
  // "Change number" after the payment step ended: start that payment again.
  if (id === 'pay_change' && step !== 'pay_number') {
    const p = planOf(c.pay_plan) ?? planOf(c.intake_chosen);
    const fee = p ? setupFee(p) : null;
    return p && fee != null ? startPay(c, now, p, fee) : pricesDecision(c, now, 'Here are our bot plans 👇');
  }
  return null;
}

function pricesDecision(c: Contact, now: number, body: string): Decision {
  // The plan we already suggested (the brain's notes, or the questions) goes first, marked as recommended.
  const noted = readPlanNote(c);
  const rec = [c.intake_chosen, c.intake_plan, noted].find((id) => !!id && !String(id).startsWith('web_') && !!planOf(String(id))) ?? null;
  return {
    replies: [{ type: 'text', body }, plansCarousel(false, rec)],
    patch: { intake_step: 'plans', intake_at: now, lead: 1, interest: c.interest ?? 'bot', source: c.source ?? 'chat: bot', ...(inHumanMode(c, now) ? { mode: 'bot', human_until: 0 } : {}) },
    why: 'prices',
  };
}

/**
 * "What is your EcoCash number?" / "where do I pay?": people expect to send money to a number. We send a payment request to THEIR phone instead.
 * Answered by the rules (no AI), with the Pay button of the plan they were looking at.
 */
const PAY_HOW = /\b(?:eco ?cash|inn ?bucks|merchant|mukuru|bank|account)\b.{0,25}\b(?:number|details|code|account)\b|\b(?:number|details|code)\b.{0,25}\b(?:eco ?cash|inn ?bucks|merchant)\b|\bwhere (?:do|can|should|must|will) (?:i|we) pay\b|\bhow (?:do|can|should|must|will) (?:i|we) pay\b|\bsend (?:you )?(?:the )?money\b/;
function payHowDecision(c: Contact, now: number): Decision {
  const p = planOf(c.pay_plan) ?? planOf(c.intake_chosen) ?? planOf(c.intake_plan);
  const body = "You don't need to send money to a number 🙂 Tap *Pay with EcoCash* on a plan and we send a payment request to your own phone. You just approve it with your EcoCash PIN.\n\nWould you rather pay another way? Tap *Talk to a consultant*.";
  const flip = { mode: 'bot' as const, human_until: 0 };
  if (p && setupFee(p) != null) return { replies: [{ type: 'buttons', body, buttons: payOrTalk(p) }], patch: { intake_step: 'plans', intake_at: now, ...flip }, why: 'how to pay' };
  return { replies: [{ type: 'text', body }, plansCarousel(false, c.intake_plan)], patch: { intake_step: 'plans', intake_at: now, lead: 1, ...flip }, why: 'how to pay: plans' };
}
/** A plain "how much / what are your prices": answerable without anyone, so it gets answered even when a chat is with the team, once they have been quiet a while. */
const PRICE_Q = /\b(?:how much|prices?|pricing|costs?|charges?|fees?|subscriptions?|monthly|rates?|packages?)\b/;
const QUIET_MINUTES = 15;

/** Someone from the team has replied in this chat and is still on it: the bot stays out of the way. */
export const teamHandling = (c: Contact, now: number) => inHumanMode(c, now) && c.last_human_at >= c.handover_at && c.last_human_at > 0;
/** A question about timing or progress ("when will it be done?", "how long does it take?", "any update?"): only a person knows, so no price list. */
const STATUS_Q = /\b(when|how long|how soon|ready|done|finished|completed?|status|progress|updates?|deliver(?:y|ed)?|deadline|waiting|still)\b/;

/** A question rather than a request ("can it…", "does it…", "how…", or a question mark). */
const QUESTION = /\?|^(?:can|could|does|do|is|are|will|would|how|what|which|why|when|where|who)\b/;

export function decide(c: Contact, m: Incoming, now: number): Decision {
  const t = norm(m.text || '');
  // 0. A universal code ("BOT", ...) always starts its flow, even mid-questions or while the team is on the chat.
  // "Get a quote" from someone whose business we already know: the plans (with our suggestion first), not the first question again.
  if (m.buttonId === 'start_bot' && (c.intake_business || readPlanNote(c)) && c.intake_step !== 'business') return pricesDecision(c, now, 'Here are our bot plans 👇');
  const code = (m.kind === 'text' || m.kind === 'button') ? codeFor(t, m.buttonId) : undefined;
  if (code) return code.start(c, now);
  // A button on an older message (the chat has moved on, or it is days later): it still does what it says, never a fresh "hello".
  const stray = strayButton(c, m, now);
  if (stray) {
    // While someone from the team is on the chat, the answer goes out but the chat stays theirs.
    if (!teamHandling(c, now)) return stray;
    const { mode: _m, human_until: _h, ...rest } = stray.patch as Partial<Contact>;
    return { ...stray, patch: rest, alert: 'waiting' };
  }

  const teamOnIt = teamHandling(c, now);

  // A basket from the shop: handled before anything else (the team may be mid-chat; they see it and the customer gets the total).
  if (m.kind === 'order' && m.order) return orderDecision(c, m, now);

  // A payment tap ("Pay with EcoCash") always works, even after "Talk to a consultant" or while a person is on the chat: someone who taps to pay must never get silence.
  const payTap = m.kind === 'button' || m.kind === 'interactive' ? planOf((m.buttonId ?? '').replace(/^choose_/, '')) : undefined;
  if (m.buttonId?.startsWith('choose_') && payTap && setupFee(payTap) != null && c.intake_step !== 'pay_number' && c.intake_step !== 'pay_wait') {
    const d = startPay(c, now, payTap, setupFee(payTap)!);
    return inHumanMode(c, now) ? { ...d, patch: { ...d.patch, mode: 'bot', human_until: 0 } } : d;
  }

  // 1. Someone from the team has replied in this chat: the bot says nothing at all, except a plain price or "how do I pay" question once they have been quiet a while.
  if (teamOnIt) {
    const quiet = now - c.last_human_at >= QUIET_MINUTES * 60_000;
    if (quiet && m.kind === 'text' && !STATUS_Q.test(t)) {
      if (PAY_HOW.test(t)) return { ...payHowDecision(c, now), alert: 'waiting' };
      if (PRICE_Q.test(t) && t.length <= 90) {
        const web = interestOf(t) === 'website';
        return { ...(web ? webPricesDecision(c, now, 'Here are our website packages 👇') : pricesDecision(c, now, 'Here are our bot plans 👇')), alert: 'waiting' };
      }
    }
    return { replies: [], patch: {}, alert: 'waiting', why: 'quiet: team handling' };
  }

  // "What is your EcoCash number?": nobody sends money to a number here; we ask their phone to approve a payment.
  if (m.kind === 'text' && PAY_HOW.test(t)) return payHowDecision(c, now);

  // Lost ("I don't understand", "give a clue", "?"): one plain line about what we do and three things to tap.
  if (m.kind === 'text' && CONFUSED.test(t) && !/^pay_/.test(c.intake_step || '')) return confusedDecision(c, now);   // (while paying, the payment step handles it)

  // "Text BOT" (the bots ad), the WhatsApp-bot ad link, or "Get a quote" on a bot answer: two questions first.
  const running = intake(c, m, t, now);
  if (running) return running;
  const botLead = BOT_TRIGGER.test(t) || /^hi hovina,? i'?d like (a )?whatsapp bot/.test(t) || m.buttonId === 'start_bot' || (m.referral && (!chattedRecently(c, now) || c.interest === 'bot') && interestOf(norm(`${m.referral.headline ?? ''} ${m.referral.body ?? ''} ${t}`)) === 'bot');
  if (botLead) {
    const source = m.referral ? `ad: ${m.referral.headline || 'Facebook/Instagram'}` : BOT_TRIGGER.test(t) ? 'ad: Text BOT' : m.buttonId === 'start_bot' ? 'chat: bot' : 'link: bot';
    return startIntake(c, now, source);
  }

  // 2. Came from a Click-to-WhatsApp ad, or one of our ad links ("Hi Hovina, I'd like a website").
  const lead = LEAD_PHRASE.exec(t);
  // A bot advert and just a hello ("Hey", "Send"): the bot starts its own questions, instead of passing the chat to a person who is not there yet.
  if (m.referral && !chattedRecently(c, now) && m.kind === 'text' && BOT_AD.test(norm(`${m.referral.headline ?? ''} ${m.referral.body ?? ''}`)) && (!t || GREETING.test(t))) {
    return startIntake(c, now, `ad: ${m.referral.headline || m.referral.source_url || 'Facebook/Instagram'}`);
  }
  // (not for a price question: that gets the prices below; not again for someone we already greeted, whose messages may carry the ad's referral too)
  const priceAsk = m.kind === 'text' && PRICE_Q.test(t) && t.length <= 90 && !STATUS_Q.test(t);
  if (((m.referral && !chattedRecently(c, now)) || lead) && !priceAsk) {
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
  if (talkTap(m.buttonId)) return handover(c, now, HUMAN_HOURS, 'asked for a person', { type: 'text', body: ackText(now) });
  const st = m.buttonId ? START[m.buttonId] : undefined;
  if (st) {
    return handover(c, now, LEAD_HOURS, 'new lead', {
      type: 'text',
      // (no "tell us about your business" for someone who already did)
      body: c.intake_business
        ? `Great choice! 🙌 Someone from the team will reply right here shortly to go through ${st.ask} with you.`
        : `Great choice! Tell us a little about your business and what you'd like ${st.ask} to do. Someone from the team will reply right here shortly 🙌`,
    }, { lead: 1, interest: st.interest, source: c.source ?? `chat: ${st.ask.replace(/^an? /, '')}` });
  }

  // 7. About something we make: answer it (also while a chat waits for the team, as long as nobody has replied yet).
  const k = STATUS_Q.test(t) ? null : keywordAnswer(t);
  // A question about bots ("can the bot reply in Shona?") is answered first (by the AI); a plain "I want a bot" goes straight into the questions.
  if (k?.interest === 'bot') return QUESTION.test(t) && m.kind === 'text' ? { ...startIntake(c, now, c.source ?? 'chat: bot'), askAi: true } : startIntake(c, now, c.source ?? 'chat: bot');
  // "How much?" with no word for what: the AI tells bots from websites from the chat so far; without it, the bot plans (what most people ask about).
  if (k && !interestOf(t) && m.kind === 'text') return { ...pricesDecision(c, now, 'Here are our bot plans 👇'), askAi: true };
  if (k) {
    const newLead = !!k.interest && !c.lead;
    const more = k.buttons ? '' : '\n\nTell us about your business and what you need, and someone from the team will take it from there 🙌';
    return {
      replies: [k.buttons ? { type: 'buttons', body: k.body, buttons: k.buttons } : { type: 'text', body: k.body + more }],
      patch: { ...(k.interest ? { lead: 1, interest: c.interest ?? k.interest, source: c.source ?? (m.referral ? `ad: ${m.referral.headline || 'Facebook/Instagram'}` : 'chat') } : {}), welcomed_at: now, ...(inHumanMode(c, now) ? {} : { mode: 'human', handover_at: now, human_until: now + LEAD_HOURS * HOUR, ack_sent: 1 }) },
      alert: newLead ? 'new lead' : 'waiting',
      why: `info: ${k.interest || 'contact'}`,
    };
  }

  // 8. Anything else (hi, a question, a story): one short note at most every 12 hours, then a person takes it.
  if (inHumanMode(c, now)) return { replies: [], patch: {}, alert: 'waiting', why: 'quiet: waiting for team', askAi: m.kind === 'text' };
  return { ...handover(c, now, HUMAN_HOURS, 'new message', null), askAi: m.kind === 'text' };
}

// ---------- AI (Cloudflare Workers AI) ----------

export type AiIntent = 'smalltalk' | 'info' | 'website' | 'bot' | 'app' | 'video' | 'human' | 'prices' | 'prices_web' | 'demo';

/** What the price flyers list beyond the headline prices (the AI may quote these; nothing else). */
const BOT_FEATURES: Record<string, string> = {
  assistant: 'Photo catalogue, smart auto-replies, team inbox for your staff (up to 3), assign chats to staff, customer labels & notes, trigger-word FAQ answers',
  sales: 'Everything in WhatsApp Assistant, plus cart & checkout, EcoCash/card/cash, order fulfilment, stock & order tracking, sales records & reports',
  ai: 'Everything in Sales Bot, plus understands any wording, learns your documents, recommends products, smart follow-ups, chat summaries',
  enterprise: 'Custom business workflows, many numbers & branches, ERP & CRM integrations, custom AI agents, advanced analytics, custom dashboards',
};
const EXTRAS_FACTS =
  `EVERY BOT INCLUDES: its own WhatsApp number, its own admin portal, hand-over to the owner when needed, English & Shona, hosting & updates included, and the number setup done by Hovina. Hovina builds it, runs it and looks after it.\n` +
  `BOT EXTRAS AND NO SURPRISES: a website with your bot from $60; promo messages you send cost Meta's fee (Meta charges it, Hovina does not set it); chats that customers start are free; the monthly plan can be cancelled any time.\n` +
  `WEBSITE EXTRAS: inbox in your admin portal +$30; extra email address +$5; care plan (changes & help) $10 a month. The only yearly cost is your domain name, which is registered in your name; hosting is free, always. Every website has a WhatsApp line where customers reach you and looks great on every phone.`;
/** How a job goes from "yes" to handover, in plain steps (what we need, what Hovina does). Kept free of technical detail on purpose. */
const PROCESS_FACTS =
  `HOW WE WORK, STEP BY STEP (what to tell a customer who asks "how does it work", "what do you need from me", "what happens after I pay"):\n` +
  `WHATSAPP BOT (any plan):\n` +
  `  1. They pick a plan in this chat and pay the setup fee by EcoCash.\n` +
  `  2. We need from them, by plan (give the FULL list for the plan they ask about, never just the extra items). WhatsApp Assistant ($100): ${botNeeds('assistant').join('; ')}. Sales Bot ($200): ${botNeeds('sales').join('; ')}. AI Bot ($400): ${botNeeds('ai').join('; ')}. The Assistant never needs EcoCash papers (customers do not pay inside the chat).\n` +
  `  3. We then: register the business with Meta, set up the bot on its own number, load their products and info, set up the replies (and for Sales Bot and above the orders and EcoCash payments), set up the hand-over to them, and give them their admin portal and phone notifications.\n` +
  `  4. We test it with them, then it goes live. The monthly fee starts once it is live.\n` +
  `  5. Handover: they get their admin portal login and a short guide; Hovina hosts it and keeps it updated.\n` +
  `LANDING PAGE (one page) and BUSINESS WEBSITE (up to 5 pages):\n` +
  `  1. They pick a package and pay the once-off price by EcoCash.\n` +
  `  2. We need: business name, logo if they have one, photos, what to say (about, services, prices, contact details, map location), their WhatsApp number, phone and email, and any sites or colours they like for the look.\n` +
  `  3. We then: design and build it, send a preview link to look at on their phone, make their changes, add the contact form and WhatsApp button, set up the info@ email that reaches their WhatsApp, and get it showing on Google.\n` +
  `  4. We put it online on free hosting; their domain name is registered in their name.\n` +
  `  5. Handover: they get the live site and one month of free support.\n` +
  `E-COMMERCE OR BOOKING WEBSITE (sells products or takes bookings, like a shop or a service business with online booking):\n` +
  `  1. They pay the once-off price by EcoCash.\n` +
  `  2. We need: everything for a business website, plus their products or services with prices and photos, how they work (opening hours, delivery or booking rules), and company details so customers can pay by EcoCash.\n` +
  `  3. We then: build the shop or booking pages, set up checkout with EcoCash, card or cash, set up their admin portal (orders and stock, or bookings), test a real payment with them.\n` +
  `  4. It goes live, and we show them how to use the admin portal.\n` +
  `  5. Handover: one month of free support.\n` +
  `WEB APPLICATION OR SYSTEM (portal, dashboard, management system): every one is different, so a person talks through what they need first and gives a quote. In general: we agree what it must do, build it in stages with previews to try, test it, put it live, and show them how to use it. Do not promise anything specific; send them to a person for the quote.\n` +
  `ANIMATED VIDEO OR ADVERT: priced on what is needed; a person asks what they want and gives a quote.\n`;
/** Prices (in US dollars) the AI may quote: the plans plus the extras on the flyers. */
const EXTRA_PRICES = ['30', '5', '10', '60'];

/** The plans and packages as plain facts for the AI, built from the same data the bot sells from (so they never drift apart). */
export function offerFacts(): string {
  const bots = PLANS.map((p) => `  • ${p.name}: ${p.price}. ${BOT_FEATURES[p.id] ?? p.body}`).join('\n');
  const webs = WEB_PLANS.map((p) => `  • ${p.name}: ${p.price}. Includes: ${(p.all ?? p.points).join(', ')}.`).join('\n');
  return `WHATSAPP BOT PLANS (setup fee paid once, then a monthly fee that only starts when the bot is live):\n${bots}\n\nWEBSITE PACKAGES (once-off, no monthly hosting fees):\n${webs}\n\n${EXTRAS_FACTS}\n\n${PROCESS_FACTS}`;
}
export interface AiAnswer { intent: AiIntent; reply: string; answer?: boolean; plan?: string }

const NEXT_BUTTONS: Record<string, Btn[]> = {
  website: [{ id: 'start_web_landing', title: 'Landing Page $60' }, { id: 'start_web_business', title: 'Business site $120' }, { id: 'start_web_shop', title: 'E-commerce $350' }],
  bot: [{ id: 'start_bot', title: '✍️ Get a quote' }, TALK],
  app: [{ id: 'start_app', title: '✍️ Tell us your idea' }, TALK],
  video: [{ id: 'start_video', title: '✍️ Get a quote' }, TALK],
};

/** Parse the model's JSON answer; anything odd → null (the normal rules answer instead). */
export function parseAi(raw: string): AiAnswer | null {
  const m = /\{[\s\S]*\}/.exec(raw ?? '');
  if (!m) {
    // Once a chat has an earlier AI reply, the model sometimes drops the JSON and just chats back in plain text (it copies the
    // plain replies in the history). A short plain reply is small talk: better said than a customer left on read.
    const plain = String(raw ?? '').replace(/^["'\s]+|["'\s]+$/g, '');
    return plain && plain.length <= 400 && !/[{}\[\]]/.test(plain) ? { intent: 'smalltalk', reply: plain } : null;
  }
  try {
    const j = JSON.parse(m[0]) as { intent?: string; reply?: string; answer?: unknown; plan?: unknown };
    const intent = String(j.intent ?? '').toLowerCase() as AiIntent;
    const reply = String(j.reply ?? '').trim();
    const answer = j.answer === true || j.answer === 'true';
    const plan = typeof j.plan === 'string' && ALL_PLANS.some((p) => p.id === j.plan) ? j.plan : undefined;
    if (answer) return { intent: (['smalltalk', 'info', 'website', 'bot', 'app', 'video', 'human', 'prices', 'prices_web', 'demo'].includes(intent) ? intent : 'smalltalk'), reply, answer: true, ...(plan ? { plan } : {}) };
    if (!['smalltalk', 'info', 'website', 'bot', 'app', 'video', 'human', 'prices', 'prices_web', 'demo'].includes(intent) || !reply) return null;
    return { intent, reply, ...(plan ? { plan } : {}) };
  } catch { return null; }
}

/** A reply the AI may send: short, no prices or links we don't have. */
const ALLOWED_PRICES = new Set([...PLANS, ...WEB_PLANS].flatMap((p) => [...p.price.matchAll(/\$(\d+(?:\.\d+)?)/g)].map((m) => String(Number(m[1])))).concat(EXTRA_PRICES));
export function safeAiReply(reply: string): boolean {
  if (reply.length > 700) return false;
  const prices = reply.match(/(?:\$|usd\s?|us\$)\s?(\d[\d,.]*)/gi) ?? [];
  if (prices.some((p) => !ALLOWED_PRICES.has(String(Number(p.replace(/[^\d.]/g, '').replace(/\.+$/, '')))))) return false;
  const links = reply.match(/(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|co\.zw|net|org|io|app)\b\S*/gi) ?? [];
  if (links.some((l) => !/hovina\.co\.zw|^mejesi\.com\/brand\/College%20of%20Chinese[.,!?)]*$/i.test(l))) return false;
  if (/\b\d+\s*(-|to)?\s*\d*\s*(business\s)?(days?|weeks?|months?)\b/i.test(reply) && !/\/\s*month|per month|a month|month of free support/i.test(reply)) return false;   // no invented timelines
  if (/\b(discount|refund|guarantee[ds]?|money[- ]back|% off)\b/i.test(reply)) return false;                                                                   // no promises about money
  return true;
}

/** Turn the AI's answer into what we send. `fallback` is what the rules would have done. */
const IN_FLOW = ['plans', 'web_plans', 'pay_number'];
export function aiDecision(c: Contact, ai: AiAnswer | null, now: number, fallback: Decision): Decision {
  // Mid-flow: the AI read the chat and says whether the message answers what we asked, or names a plan ("this one", "the sales one").
  if (fallback.step && ai) {
    if (ai.answer && fallback.step.advance) return fallback.step.advance;
    const named = ai.plan ? planOf(ai.plan) : undefined;
    if (named && (c.intake_step === 'plans' || c.intake_step === 'web_plans')) {
      const say = ai.reply && safeAiReply(ai.reply) ? [{ type: 'text' as const, body: ai.reply }] : [];
      return { replies: [...say, planCard(named)], patch: { intake_at: now }, why: `ai: picked ${named.id}` };
    }
  }
  if (!ai || ai.answer || !ai.reply || !safeAiReply(ai.reply)) return fallback;
  if (ai.intent === 'prices' || ai.intent === 'prices_web') {
    // They asked how much: show the plan cards (with Pay with EcoCash / Talk to a consultant) and carry on from there.
    const web = ai.intent === 'prices_web';
    return {
      replies: [{ type: 'text', body: ai.reply }, plansCarousel(web)],
      patch: { intake_step: web ? 'web_plans' : 'plans', intake_at: now, lead: 1, interest: c.interest ?? (web ? 'website' : 'bot'), source: c.source ?? `chat: ${web ? 'website' : 'bot'}`, ...(inHumanMode(c, now) ? { mode: 'bot', human_until: 0 } : {}) },
      why: `ai: ${ai.intent}`,
    };
  }
  if (ai.intent === 'demo') {
    // They asked to see it: send the demo video of a shop bot, then offer the plans.
    const ex = EXAMPLES.sales!;
    return {
      replies: [{ type: 'video', link: `${SITE}/bot-plans/${ex.file}`, caption: ex.caption }, { type: 'buttons', body: ai.reply, buttons: [{ id: 'see_prices', title: 'See plans & prices' }, TALK] }],
      patch: { lead: 1, interest: c.interest ?? 'bot', source: c.source ?? 'chat: bot', welcomed_at: now },
      alert: inHumanMode(c, now) ? 'waiting' : undefined,
      why: 'ai: demo',
    };
  }
  // A question in the middle of the plans or the payment: answer it and keep their place (a person only if the AI says so).
  // (The AI is told what we are waiting for and brings them back to it in its own words, so no fixed nudge is added, except the number we need to charge.)
  const mid = c.intake_step && (IN_FLOW.includes(c.intake_step) || fallback.step) && ai.intent !== 'human';
  if (mid) {
    return { replies: [{ type: 'text', body: ai.reply }], patch: { intake_at: now }, alert: inHumanMode(c, now) ? 'waiting' : undefined, why: 'ai: question mid-flow' };
  }
  const waiting = inHumanMode(c, now);
  if (ai.intent === 'info') {
    return { replies: [{ type: 'text', body: ai.reply }], patch: { welcomed_at: now }, alert: waiting ? 'waiting' : undefined, why: 'ai: info' };
  }
  if (ai.intent === 'bot') {
    // Answer the question, then offer the plans (nobody is pushed into the questions or handed over just for asking).
    return {
      replies: [{ type: 'buttons', body: ai.reply, buttons: [{ id: 'see_prices', title: 'See plans & prices' }, TALK] }],
      patch: { lead: 1, interest: c.interest ?? 'bot', source: c.source ?? 'chat: bot', welcomed_at: now },
      alert: waiting ? 'waiting' : undefined,
      why: 'ai: bot',
    };
  }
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
