// Run: pnpm --filter @workspace/bot test   (or: node artifacts/bot/test/logic.test.ts)
// The Hovina bot's rules: when it speaks, when it stays quiet, when it hands over to a person.
declare const process: { exit(code: number): never };
import { catalogCsv, catalogRows } from '../src/catalog.ts';
import { clientStatus, paymentsCsv } from '../src/clients.ts';
import { startMonthlyPay, monthlyPaidDecision, intakeNudgeDue, INTAKE_NUDGE } from '../src/logic.ts';
import { addMonth, parseTeamCommand, planMonthly, reminderDue, reminderText, subsList, zwNumber, SOON } from '../src/subs.ts';
import { orgKind, stalePay } from '../src/logic.ts';
import { orderDecision, planNameOf, botNeeds, nudgeAlert, ecoNumber, first, paidAlert, paidDecision, payFailedReplies, setupFee, suggestPlan, aiDecision, decide, parseAi, safeAiReply, teamReplied, HOUR, type Contact } from '../src/logic.ts';

let fails = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); } else console.log(`ok   ${name}`);
}

const T0 = Date.UTC(2026, 11, 9, 9, 0); // a Wednesday, 11:00 in Harare (open)
const fresh = (over: Partial<Contact> = {}): Contact => ({ phone: '263771234567', name: 'Tanya Moyo', mode: 'bot', human_until: 0, handover_at: 0, last_human_at: 0, ack_sent: 0, welcomed_at: 0, unknown_at: 0, unknown_count: 0, lead: 0, created_at: T0, ...over });
const apply = (c: Contact, p: Partial<Contact>) => ({ ...c, ...p });
const text = (t: string) => ({ kind: 'text', text: t });

// First contact: no menu, one short note, then it waits for the team
let c = fresh();
let d = decide(c, text('Hi'), T0);
eq('first "Hi": one short note (no buttons), chat goes to the team', [d.replies.length, d.replies[0]?.type, d.patch.mode, d.alert], [1, 'text', 'human', 'new message']);
c = apply(c, d.patch);
d = decide(c, text('Are you there?'), T0 + 60_000);
eq('…the next message gets nothing more', [d.replies.length, d.alert], [0, 'waiting']);
d = decide(c, text('How much is a website?'), T0 + 120_000);
eq('…but a question about what we make is still answered while nobody from the team has replied', d.why, 'info: website');

// Pleasantries never get a reply
for (const t of ['thanks', 'Thank you so much!', 'ok', 'Okay', '👍', '🙏', 'ndatenda', 'Noted.']) {
  eq(`"${t}" gets no reply`, decide(fresh(), text(t), T0).replies.length, 0);
}
eq('a sticker gets no reply', decide(fresh(), { kind: 'sticker', text: '' }, T0).replies.length, 0);

// Keywords for what we make
eq('"how much is a website" → prices', decide(fresh(), text('How much is a website?'), T0).why, 'info: website');
eq('"marii" → the AI tells bots from websites; without it, the bot plans', [decide(fresh(), text('marii'), T0).why, decide(fresh(), text('marii'), T0).askAi], ['prices', true]);
eq('"how much is a website" still gets the website prices', decide(fresh(), text('how much is a website'), T0).why, 'info: website');
eq('a question about bots goes to the AI first', [decide(fresh(), text('can the bot reply in shona'), T0).askAi, decide(fresh(), text('I want a whatsapp bot'), T0).askAi], [true, undefined]);
eq('"I need a chatbot" → straight into the bot questions', decide(fresh(), text('I need a chatbot for my shop'), T0).why, 'intake: business?');
eq('"a system for my school" → apps', decide(fresh(), text('can you build a system for my school'), T0).why, 'info: app');
eq('"site" inside another word does not count', decide(fresh(), text('I want to visit'), T0).why === 'info: website', false);
d = decide(fresh(), text('how much for a website'), T0);
eq('website answer: the 3 packages as buttons, tags a lead and alerts', [d.replies[0].type, d.replies[0].type === 'buttons' && d.replies[0].buttons.length, d.patch.lead, d.alert], ['buttons', 3, 1, 'new lead']);
d = decide(apply(fresh(), d.patch), { kind: 'button', text: 'Business site $120', buttonId: 'start_web_business' }, T0 + 60_000);
eq('tapping a package: asks about their business, lead handed over', [d.why, d.patch.interest, d.replies[0].type === 'text' && d.replies[0].body.includes('a Business Website')], ['new lead', 'website', true]);
eq('"Talk to a person" button hands over', decide(fresh(), { kind: 'button', text: 'Talk to a consultant', buttonId: 'human' }, T0).patch.mode, 'human');
eq('the first note on "Hi" has no buttons (no main menu)', decide(fresh(), text('Hi'), T0).replies[0].type, 'text');

// Asking for a person
d = decide(fresh(), text('Can I talk to a person please'), T0);
eq('asking for a person: one note, handed over', [d.patch.mode, d.replies.length, d.alert], ['human', 1, 'asked for a person']);

// Once the team has replied: total silence, even for keywords
c = apply(apply(fresh(), d.patch), teamReplied(T0 + 10 * 60_000));
for (const t of ['hello?', 'how much for a website', 'are you there', 'Hi']) {
  eq(`after the team replied, "${t}" gets no bot reply`, decide(c, text(t), T0 + 20 * 60_000).replies.length, 0);
}
eq('…still quiet 23 hours after the team\'s last message, for anything but a plain price question', ['are you there', 'Hi'].map((t) => decide(c, text(t), T0 + 10 * 60_000 + 23 * HOUR).replies.length), [0, 0]);
{
  // A price question after the team has gone quiet for a while is answered (a customer waited 3 hours for "how much is your subscription" once)
  const late = decide(c, text('how much is a website'), T0 + 10 * 60_000 + 23 * HOUR);
  eq('a plain "how much" after the team went quiet: the prices, and the team is told', [late.why, late.alert, late.replies.length], ['web prices', 'waiting', 2]);
  eq('…but not when the team wrote 5 minutes ago', decide(c, text('how much is a website'), T0 + 15 * 60_000).replies.length, 0);
  eq('…and not a question about timing', decide(c, text('when will the website be ready, how much is left'), T0 + 10 * 60_000 + 23 * HOUR).replies.length, 0);
}
eq('25 hours after it, keywords are answered again', decide(c, text('how much is a website'), T0 + 10 * 60_000 + 25 * HOUR).why, 'info: website');

// The short note is not repeated within 12 hours
c = fresh({ welcomed_at: T0 - HOUR });
eq('a new chat an hour after the last note: no second note', decide(c, text('hello'), T0).replies.length, 0);
eq('…13 hours after: a note again', decide(fresh({ welcomed_at: T0 - 13 * HOUR }), text('hello'), T0).replies.length, 1);

// Leads from ad links and Click-to-WhatsApp ads
d = decide(fresh(), text("Hi Hovina, I'd like a website"), T0);
eq('ad link: lead, interest website, handed over', [d.patch.lead, d.patch.interest, d.patch.mode, d.alert, d.replies.length], [1, 'website', 'human', 'new lead', 1]);
d = decide(fresh(), text("Hi Hovina, I’d like a WhatsApp bot"), T0);
eq('ad link with a curly apostrophe: interest bot', d.patch.interest, 'bot');
d = decide(fresh(), { kind: 'text', text: 'Hello! Can I get more info on this?', referral: { headline: 'Get your WhatsApp bot', source_type: 'ad' } }, T0);
eq('Facebook ad: lead, source is the ad headline', [d.patch.lead, d.patch.source, d.patch.interest], [1, 'ad: Get your WhatsApp bot', 'bot']);

// Photos and voice notes go to a person
eq('a photo is handed to a person', decide(fresh(), { kind: 'image', text: '' }, T0).patch.mode, 'human');

// After hours the note says so
const night = Date.UTC(2026, 11, 9, 20, 0); // 22:00 Harare
d = decide(fresh(), text('hello'), night);
eq('after hours too: "will reply right here shortly" (no "in the morning")', d.replies[0].type === 'text' && d.replies[0].body.includes('shortly') && !d.replies[0].body.includes('morning'), true);
eq('asking for a person gets exactly the standard line', decide(fresh(), text('talk to a person'), night).replies[0], { type: 'text', body: 'Thanks! Someone from Hovina will reply right here shortly 🙌' });

// "Text BOT": two questions, then the team
c = fresh();
d = decide(c, text('BOT'), T0);
eq('"BOT" starts the questions: what kind of business (open, no buttons)', [d.why, d.replies[0].type, d.patch.intake_step, d.patch.source, d.alert], ['intake: business?', 'text', 'business', 'ad: Text BOT', undefined]);
c = apply(c, d.patch);
d = decide(c, text('I run a salon in Avondale, 3 chairs, lots of bookings on WhatsApp'), T0 + 60_000);
eq('their answer is saved; then the tick-box form (several answers)', [d.why, d.replies[0].type, d.patch.intake_business?.startsWith('I run a salon')], ['intake: wants?', 'flow', true]);
{
  const f = decide(apply(c, d.patch), { kind: 'button', text: '📝 Form sent', flow: { jobs: ['answer', 'sell'], other: 'Remind clients a day before' } }, T0 + 80_000);
  eq('the form answers: a suggested plan + the plans catalogue, and the team gets the lead', [f.why, f.replies[0].type === 'text' && f.replies[0].body.includes('*Sales Bot*'), f.replies[1].type === 'carousel' && f.replies[1].cards.map((x) => [x.image.split('/').pop(), x.buttons.map((b) => b.id).join(',')]), f.alert, f.patch.mode],
    ['intake: plans', true, [['card-sales.jpg', 'choose_sales,human_sales'], ['card-assistant.jpg', 'choose_assistant,human_assistant'], ['card-ai.jpg', 'choose_ai,human_ai'], ['card-enterprise.jpg', 'human_enterprise']], 'new lead', undefined]);
  eq('the lead summary has everything ticked, their note and the suggestion', [f.summary?.includes('Answer customers 24/7, Sell & take payments, Remind clients a day before'), f.summary?.includes('Suggested: Sales Bot')], [true, true]);
  eq('the suggested plan is the first card (people tap what they see first), marked Recommended', f.replies[1].type === 'carousel' && f.replies[1].cards[0].body.startsWith('⭐ *Recommended for you*\n*Sales Bot*'), true);
  eq('each carousel card lists its key points line by line', f.replies[1].type === 'carousel' && f.replies[1].cards[1].body, '*WhatsApp Assistant*\n$100 setup + $20/month\n\n• Photo catalogue\n• Smart auto-replies\n• Team inbox, up to 3 staff');
  let p = apply(apply(c, d.patch), f.patch);
  let g = decide(p, { kind: 'button', text: 'Sales Bot', buttonId: 'plan_sales' }, T0 + 85_000);
  eq('tapping a plan: its card (photo + what it includes) with Choose / See an example / Other plans', [g.replies[0].type, g.replies[0].type === 'card' && g.replies[0].image, g.replies[0].type === 'card' && g.replies[0].buttons.map((x) => x.id)],
    ['card', 'https://hovina.co.zw/bot-plans/plan-sales.jpg', ['choose_sales', 'human_sales', 'example_sales']]);
  g = decide(p, { kind: 'button', text: 'WhatsApp Assistant', buttonId: 'plan_assistant' }, T0 + 85_000);
  eq('WhatsApp Assistant has its own example video', g.replies[0].type === 'card' && g.replies[0].buttons.map((x) => x.id), ['choose_assistant', 'human_assistant', 'example_assistant']);
  eq('Enterprise has no example video', (() => { const e = decide(p, { kind: 'button', text: 'Enterprise Bot', buttonId: 'plan_enterprise' }, T0 + 85_000).replies[0]; return e.type === 'card' && e.buttons.map((x) => x.id); })(), ['human_enterprise', 'plans_list']);
  { const v = decide(p, { kind: 'button', text: '🎬 See an example', buttonId: 'example_ai' }, T0 + 86_000).replies; eq('the AI Bot example sends its own video', [v[0].type === 'video' && v[0].link, v[1].type === 'buttons' && v[1].buttons[0].id], ['https://hovina.co.zw/bot-plans/ai-bot-demo.mp4', 'choose_ai']); }
  g = decide(p, { kind: 'button', text: '🎬 See an example', buttonId: 'example_sales' }, T0 + 86_000);
  eq('"See an example" sends the shop-bot video, then Choose / Other plans', [g.replies[0].type, g.replies[1].type === 'buttons' && g.replies[1].buttons.map((x) => x.id)], ['video', ['choose_sales', 'human_sales', 'plans_list']]);
  eq('"Other plans" shows the carousel again', decide(p, { kind: 'button', text: '📋 Other plans', buttonId: 'plans_list' }, T0 + 86_000).replies[0].type, 'carousel');
  g = decide(p, { kind: 'button', text: '✅ Choose this plan', buttonId: 'choose_sales' }, T0 + 87_000);
  eq('choosing a plan: asks for the EcoCash number with the price (no how-it-works yet, still the bot, no button once they chose to pay), no alert until paid', [g.replies.length, g.replies[0].type === 'text' && g.replies[0].body.includes('*$200*') && g.replies[0].body.includes('$30/month') && !g.replies[0].body.includes('What we need'), g.patch.mode, g.patch.intake_step, g.patch.intake_chosen, g.patch.pay_amount, g.alert], [1, true, undefined, 'pay_number', 'sales', 200, undefined]);
  g = decide(p, text('How long does it take to build?'), T0 + 87_000);
  eq('a question while looking at the plans goes to the team', [g.why, g.replies[0].type === 'text' && g.replies[0].body], ['intake done', 'Thanks! Someone from Hovina will reply right here shortly 🙌']);
}
{
  // Universal codes: BOT always starts the flow
  const mid = apply(fresh(), { intake_step: 'plans', intake_at: T0, intake_wants: '["Sell & take payments"]', intake_plan: 'sales' });
  eq('BOT in the middle of the plans step starts the questions again (not handed to the team)', [decide(mid, text('bot'), T0 + 60_000).why, decide(mid, text('bot'), T0 + 60_000).patch.intake_plan], ['intake: business?', null]);
  const handled = apply(fresh(), { mode: 'human', handover_at: T0, last_human_at: T0 + 1000, human_until: T0 + 24 * HOUR });
  eq('BOT works even while the team is on the chat', decide(handled, text('BOT'), T0 + 5000).why, 'intake: business?');
  eq('other words while the team is on the chat stay quiet', decide(handled, text('hello'), T0 + 5000).why, 'quiet: team handling');
  eq('"bot" inside a sentence is not the code', decide(mid, text('how long does a bot take?'), T0 + 60_000).why, 'intake done');
}
{
  // WEB code: the website flow
  let w = fresh();
  let r = decide(w, text('WEB'), T0);
  eq('WEB starts the website questions', [r.why, r.replies[0].type === 'text' && r.replies[0].body.includes("Let's build your website"), r.patch.interest], ['web: business?', true, 'website']);
  w = apply(w, r.patch);
  r = decide(w, text('We do plumbing in Harare'), T0 + 1000);
  eq('then: what do you mainly need (one choice)', [r.why, r.replies[0].type === 'list' && r.replies[0].rows.map((x) => x.id)], ['web: needs?', ['need_landing', 'need_business', 'need_shop', 'need_app', 'need_unsure']]);
  w = apply(w, r.patch);
  r = decide(w, { kind: 'button', text: 'Sell or take bookings', buttonId: 'need_shop' }, T0 + 2000);
  eq('their need suggests a package, then the website packages carousel', [r.why, r.replies[0].type === 'text' && r.replies[0].body.includes('*E-commerce Website*'), r.replies[1].type === 'carousel' && r.replies[1].cards.map((x) => x.image.split('/').pop()), r.alert, r.summary?.startsWith('🌐 Website lead')],
    ['web: plans', true, ['card-web_shop.jpg', 'card-web_landing.jpg', 'card-web_business.jpg', 'card-web_app.jpg'], 'new lead', true]);
  w = apply(w, r.patch);
  r = decide(w, { kind: 'button', text: '📄 Details', buttonId: 'plan_web_business' }, T0 + 3000);
  eq('Details: everything the package includes, Choose / Other packages', [r.replies[0].type === 'card' && r.replies[0].body.includes('• News you update'), r.replies[0].type === 'card' && r.replies[0].buttons.map((x) => x.id)], [true, ['choose_web_business', 'human_web_business', 'plans_list_web']]);
  eq('Other packages shows the website carousel again', (() => { const x = decide(w, { kind: 'button', text: '📋 Other packages', buttonId: 'plans_list_web' }, T0 + 3500).replies[0]; return x.type === 'carousel' && x.cards.length; })(), 4);
  r = decide(w, { kind: 'button', text: '✅ Choose', buttonId: 'choose_web_shop' }, T0 + 4000);
  eq('choosing a package asks to pay the website price', [r.patch.mode, r.patch.intake_chosen, r.patch.pay_amount, r.alert, r.summary?.includes('Chose: E-commerce Website') ?? true, true, r.replies[0].type === 'text' && r.replies[0].body.includes('*$350*')], [undefined, 'web_shop', 350, undefined, true, true, true]);
  eq('BOT in the middle of the website flow switches to the bot flow', decide(w, text('bot'), T0 + 5000).why, 'intake: business?');
}
{
  // People who finished the old questions get a "See plans" template; tapping it continues into the plans.
  const old = apply(fresh(), { mode: 'human', handover_at: T0, human_until: T0 + 48 * HOUR, intake_business: 'I sell perfumes', intake_wants: '["Answer questions","Take orders","Take payments"]' });
  const r = decide(old, { kind: 'button', text: 'See plans', buttonId: 'see_plans' }, T0 + 26 * HOUR);
  eq('"See plans" on the follow-up continues to the suggested plan + carousel', [r.why, r.replies[0].type === 'text' && r.replies[0].body.includes('*Sales Bot*'), r.replies[1].type, r.patch.intake_step], ['intake: plans', true, 'carousel', 'plans']);
  eq('old ticks still map to a plan', [suggestPlan(['Answer questions']), suggestPlan(['Answer questions', 'Take payments'])], ['assistant', 'sales']);
}
eq('suggested plan = the smallest that covers every tick', [suggestPlan(['Answer customers 24/7']), suggestPlan(['Answer customers 24/7', 'Sell & take payments']), suggestPlan(['Sell & take payments', 'Understand anything (AI)']), suggestPlan(['Branches & my systems']), suggestPlan(['something typed'])], ['assistant', 'sales', 'ai', 'enterprise', 'assistant']);
c = apply(c, d.patch);
d = decide(c, { kind: 'button', text: 'Understand anything (AI)', buttonId: 'want_ai' }, T0 + 90_000);
eq('picking one: "Add another / That\'s all"', [d.why, d.replies[0].type === 'buttons' && d.replies[0].buttons.map((b) => b.id)], ['intake: more?', ['want_more', 'want_done']]);
c = apply(c, d.patch);
d = decide(c, { kind: 'button', text: '➕ Add another', buttonId: 'want_more' }, T0 + 100_000);
eq('add another: the list again without what they already chose', d.replies[0].type === 'list' && d.replies[0].rows.some((r) => r.title === 'Understand anything (AI)'), false);
c = apply(c, d.patch);
d = decide(c, { kind: 'button', text: 'Sell & take payments', buttonId: 'want_sell' }, T0 + 110_000);
c = apply(c, d.patch);
d = decide(c, { kind: 'button', text: "✅ That's all", buttonId: 'want_done' }, T0 + 120_000);
eq('that\'s all: the plans, lead alert with a summary', [d.why, d.alert, d.summary?.includes('Understand anything (AI), Sell & take payments'), d.summary?.includes('salon')], ['intake: plans', 'new lead', true, true]);
c = apply(c, d.patch);
d = decide(c, { kind: 'button', text: '✅ Choose this plan', buttonId: 'choose_ai' }, T0 + 130_000);
c = apply(c, d.patch);
eq('AI Bot costs $400 to start', c.pay_amount, 400);
c = apply(c, { intake_step: null, mode: 'human', human_until: T0 + 130_000 + 48 * HOUR, handover_at: T0 + 130_000 });   // (what a finished payment or a "talk to a person" does)
eq('after that the bot is quiet', decide(apply(c, teamReplied(T0 + 200_000)), text('hello?'), T0 + 300_000).replies.length, 0);
eq('texting BOT again later starts the questions again', decide(apply(c, { mode: 'bot', human_until: 0 }), text('bot'), T0 + 3 * 24 * HOUR).why, 'intake: business?');
eq('…but tapping "Get a quote" when we know their business shows the plans, not the first question again', decide(apply(c, { mode: 'bot', human_until: 0 }), { kind: 'button', text: '✍️ Get a quote', buttonId: 'start_bot' }, T0 + 3 * 24 * HOUR).why, 'prices');
eq('…while a new person tapping it gets the questions', decide(fresh(), { kind: 'button', text: '✍️ Get a quote', buttonId: 'start_bot' }, T0).why, 'intake: business?');
eq('…and texting BOT a week later starts them again', decide(apply(c, { mode: 'bot', human_until: 0 }), text('bot'), T0 + 8 * 24 * HOUR).why, 'intake: business?');
// typing instead of picking
let c2 = apply(fresh(), decide(fresh(), text('Bot'), T0).patch);
c2 = apply(c2, decide(c2, text('Hardware shop in Mbare'), T0 + 1000).patch);
d = decide(c2, text('I want it to send quotes and take orders'), T0 + 2000);
eq('typing what it should do: their words, then the plans', [d.why, d.summary?.includes('send quotes and take orders')], ['intake: plans', true]);
eq('"Something else" asks them to type it', decide(c2, { kind: 'button', text: 'Something else', buttonId: 'want_other' }, T0 + 2000).patch.intake_step, 'wants_text');
eq('"thanks" during the questions gets nothing', decide(c2, text('thanks'), T0 + 2000).replies.length, 0);
eq('the WhatsApp-bot ad link also starts the questions', decide(fresh(), text("Hi Hovina, I'd like a WhatsApp bot"), T0).why, 'intake: business?');
eq('a WhatsApp ad whose post text is about bots starts the questions, whatever the first message says', decide(fresh(), { kind: 'text', text: 'Hello! Can I get more info on this?', referral: { headline: '', body: 'We build WhatsApp bots for businesses', source_type: 'ad' } }, T0).why, 'intake: business?');
eq('"Get a quote" on the bot answer starts the questions', decide(fresh(), { kind: 'button', text: '✍️ Get a quote', buttonId: 'start_bot' }, T0).why, 'intake: business?');


// AI layer
eq('parseAi reads the JSON', parseAi('{"intent":"smalltalk","reply":"Hi! Doing great 😊"}'), { intent: 'smalltalk', reply: 'Hi! Doing great 😊' });
eq('parseAi finds JSON inside extra text', parseAi('Sure: {"intent":"human","reply":"Someone will reply"} ok')?.intent, 'human');
eq('parseAi rejects an unknown intent', parseAi('{"intent":"sell","reply":"x"}'), null);
eq('parseAi rejects junk', [parseAi(''), parseAi('{not json'), parseAi('[1,2]')], [null, null, null]);
eq('a real price is allowed', safeAiReply('The E-commerce Website is $350 once-off.'), true);
eq('…also at the end of a sentence, or as $120.00', safeAiReply('It is $350. The business one is $120.00'), true);
eq('an invented price is blocked', safeAiReply('We can do it for $25!'), false);
eq('the bot plan prices are allowed too', [safeAiReply('Sales Bot is $200 setup + $30/month.'), safeAiReply('AI Bot: $400 then $50/month'), safeAiReply('Assistant is $100 setup and $20 a month')], [true, true, true]);
eq('invented timelines and money promises are blocked', [safeAiReply('We will have it ready in 3 days!'), safeAiReply('It takes 2 weeks.'), safeAiReply('We offer a full refund.'), safeAiReply('I can give you a discount')], [false, false, false, false]);
eq('"a month of free support" and "per month" are fine', [safeAiReply('Includes a month of free support.'), safeAiReply('$30 per month after setup')], [true, true]);
eq('a link to another site is blocked', safeAiReply('See www.example.com'), false);
eq('our own site is fine', safeAiReply('See hovina.co.zw for our work'), true);
let fb = decide(fresh(), text('Ndeipi shamwari, makadii?'), T0);
eq('an unmatched message asks the AI', fb.askAi, true);
d = aiDecision(fresh(), { intent: 'smalltalk', reply: 'Ndeipi! Tiri bho, makadiiwo imi?' }, T0, fb);
eq('AI small talk: one reply, no handover, no alert', [d.replies.length, d.patch.mode, d.alert], [1, undefined, undefined]);
d = aiDecision(fresh(), { intent: 'website', reply: 'E-commerce website yedu i $350.' }, T0, fb);
eq('AI website intent: reply with the package buttons, lead + handover', [d.replies[0].type, d.patch.lead, d.patch.mode, d.alert], ['buttons', 1, 'human', 'new lead']);
d = aiDecision(fresh(), { intent: 'human', reply: 'Someone from the Hovina team will reply right here shortly.' }, T0, fb);
eq('AI human intent: handover with the AI wording', [d.patch.mode, d.alert, d.replies.length], ['human', 'asked for a person', 1]);
eq('AI with an invented price falls back to the rules', aiDecision(fresh(), { intent: 'smalltalk', reply: 'Only $25 today!' }, T0, fb), fb);
eq('AI unavailable falls back to the rules', aiDecision(fresh(), null, T0, fb), fb);
const team = apply(apply(fresh(), { mode: 'human', handover_at: T0, human_until: T0 + 24 * HOUR }), teamReplied(T0 + 60_000));
eq('once the team replied, the AI is not asked at all', decide(team, text('Ndeipi shamwari'), T0 + 120_000).askAi, undefined);
eq('thanks never asks the AI', decide(fresh(), text('thanks'), T0).askAi, undefined);

// Paying for a chosen plan (EcoCash, Pesepay)
eq('setup fees', [setupFee({ price: '$100 setup + $20/month' }), setupFee({ price: '$60 once-off' }), setupFee({ price: "Let's talk" })], [100, 60, null]);
eq('EcoCash numbers', [ecoNumber('0771234567'), ecoNumber('+263 78 123 4567'), ecoNumber('263771234567'), ecoNumber('077 123 4567'), ecoNumber('0712345678'), ecoNumber('hello'), ecoNumber('12345')], ['263771234567', '263781234567', '263771234567', '263771234567', null, null, null]);
{
  let p = apply(fresh(), { mode: 'bot', intake_step: 'plans', intake_at: T0, intake_business: 'Salon' });
  d = decide(p, { kind: 'button', text: 'Choose', buttonId: 'choose_assistant' }, T0 + 1000);
  p = apply(p, d.patch);
  eq('Assistant: $100 setup, the $20/month waits until it is live', [d.replies[0].type === 'text' && d.replies[0].body.includes('*$100*') && d.replies[0].body.includes('$20/month only starts once it is live'), p.pay_plan, p.pay_amount], [true, 'assistant', 100]);
  d = decide(p, text('hello what is this?'), T0 + 2000);
  eq('a question while asked for the number goes to the team', [d.patch.mode, d.charge], ['human', undefined]);
  d = decide(p, text('077 12'), T0 + 2000);
  eq('a wrong number: asked again, no button once they chose to pay', [d.why, d.charge, d.replies[0].type === 'text'], ['pay: not a number', undefined, true]);
  d = decide(p, text('hmm'), T0 + 2000);
  eq('"hmm" while asked for the number: no push for the number, the AI answers', [d.askAi, d.charge, d.replies.some((r) => r.type === 'text' && /EcoCash number/.test(r.body))], [true, undefined, false]);
  eq('an open payment lets go on "Hi" (even a minute later) and after an hour; a number or a pay question keeps it', [stalePay(p, text('Hi'), T0 + 2 * 3600_000), stalePay(p, text('0771234567'), T0 + 2 * 3600_000), stalePay(p, text('Hi'), T0 + 60_000), stalePay(p, text('how do I pay?'), T0 + 60_000), stalePay(p, text('which number?'), T0 + 60_000)], [true, false, true, false, false]);
  d = decide(p, { kind: 'button', text: 'Talk to a consultant', buttonId: 'human' }, T0 + 2000);
  eq('Talk to a person works during payment', [d.patch.mode, d.alert], ['human', 'new lead']);
  d = decide(p, { kind: 'image', text: '' }, T0 + 2000);
  eq('a photo during payment goes to the team', d.patch.mode, 'human');
  d = decide(p, text('0771234567'), T0 + 3000);
  eq('a number: charge $100 to it', [d.why, d.charge, d.patch.intake_step, d.patch.pay_phone, d.replies[0].type === 'text' && d.replies[0].body.includes('*$100*') && d.replies[0].body.includes('0771234567')], ['pay: charge', { phone: '263771234567', planId: 'assistant', amount: 100 }, 'pay_wait', '263771234567', true]);
  p = apply(p, d.patch);
  d = decide(p, text('I have paid'), T0 + 60_000);
  eq('waiting: any message checks the payment (no reply of its own)', [d.checkPay, d.replies.length, d.charge], [true, 0, undefined]);
  d = decide(p, text('0781112222'), T0 + 60_000);
  eq('waiting: a new number charges again', [d.charge?.phone, d.patch.pay_phone], ['263781112222', '263781112222']);
  d = decide(p, { kind: 'button', text: 'Talk to a consultant', buttonId: 'human' }, T0 + 60_000);
  eq('waiting: Talk to a person works', d.patch.mode, 'human');
  d = decide(p, { kind: 'sticker', text: '' }, T0 + 60_000);
  eq('waiting: a sticker gets nothing', d.replies.length, 0);
  const paid = paidDecision(apply(p, { pay_ref: 'REF1' }), T0 + 90_000);
  eq('paid: thanks, back to the team for 48h, step cleared', [paid.replies[0].type === 'text' && paid.replies[0].body.startsWith('✅ Payment received: *$100*') && paid.replies[1].type === 'text' && paid.replies[1].body.includes('What we need from you') && paid.replies[1].body.includes('A new SIM card'), paid.patch.mode, paid.patch.intake_step, paid.patch.human_until, paid.patch.paid_at], [true, 'human', null, T0 + 90_000 + 48 * HOUR, T0 + 90_000]);
  const n = nudgeAlert(apply(p, { intake_business: 'Salon' }), 'https://hovina.co.zw/Ctrl/inbox?c=263771234567');
  eq('nudge: who, plan, fee, where they stopped, link, and not the whole lead summary again', [n.includes('Tapped pay, no payment yet'), n.includes('WhatsApp Assistant'), n.includes('$100'), n.includes('after the EcoCash request'), n.includes('Salon'), n.includes('/Ctrl/inbox?c=')], [true, true, true, true, false, true]);
  eq('nudge: before a number was sent', nudgeAlert(apply(p, { pay_phone: null }), 'x').includes('before sending an EcoCash number'), true);
  const a = paidAlert(apply(p, { pay_ref: 'REF1' }), 'https://hovina.co.zw/Ctrl/inbox?c=263771234567');
  eq('owner is told: who, how much, which plan, ref, link (not the lead summary again)', [a.includes('PAID'), a.includes('$100'), a.includes('WhatsApp Assistant'), a.includes('0771234567'), a.includes('REF1'), a.includes('/Ctrl/inbox?c='), a.includes('Wants:')], [true, true, true, true, true, true, false]);
  eq('a declined payment asks for the number again with Talk to a person', payFailedReplies(p, 'failed').map((r) => r.type === 'text' && r.body.includes('didn\'t go through')), [true]);
}
{
  const e = apply(fresh(), { mode: 'bot', intake_step: 'plans', intake_at: T0 });
  d = decide(e, { kind: 'button', text: 'Choose', buttonId: 'choose_enterprise' }, T0 + 1000);
  eq('Enterprise ("Let\'s talk") is not charged: straight to a person', [d.patch.mode, d.patch.pay_amount, d.alert], ['human', undefined, 'plan chosen']);
  d = decide(apply(e, { intake_step: 'web_plans' }), { kind: 'button', text: 'Choose', buttonId: 'choose_web_app' }, T0 + 1000);
  eq('Web Application is not charged either', [d.patch.mode, d.patch.pay_amount], ['human', undefined]);
  d = decide(apply(e, { intake_step: 'web_plans' }), { kind: 'button', text: 'Choose', buttonId: 'choose_web_landing' }, T0 + 1000);
  eq('Landing Page: $60, no monthly mention', [d.patch.pay_amount, d.replies[0].type === 'text' && d.replies[0].body.includes('*$60*') && !d.replies[0].body.includes('/month')], [60, true]);
}

{
  const q = apply(fresh(), { mode: 'bot', intake_step: 'plans', intake_at: T0, intake_business: 'Salon', intake_wants: '["Take orders"]' });
  d = decide(q, { kind: 'button', text: 'Talk to a consultant', buttonId: 'human_sales' }, T0 + 1000);
  eq('Talk to a consultant on a plan card: the usual lead alert with business, wants and which plan', [d.alert, d.patch.mode, d.summary?.includes('Salon'), d.summary?.includes('Take orders'), d.summary?.includes('About: Sales Bot')], ['new lead', 'human', true, true, true]);
  const seen = apply(q, { intake_plan: 'sales', intake_chosen: null });
  d = decide(seen, { kind: 'button', text: 'Talk to a consultant', buttonId: 'human_ai' }, T0 + 1000);
  eq('…when the full lead alert already went out, this one is only who and what is new', [d.alert, d.summary?.includes('Asked for a consultant: Tanya Moyo (+263771234567)'), d.summary?.includes('About: AI Bot'), d.summary?.includes('Salon'), d.summary?.includes('Take orders')], ['new lead', true, true, false, false]);
}
{
  const mid = apply(fresh(), { mode: 'bot', intake_step: 'plans', intake_at: T0, intake_plan: 'sales' });
  const ask = decide(mid, text('what is the monthly fee after setup?'), T0 + 1000);
  eq('a question at the plans: the AI may answer first (fallback is the hand-over)', [ask.askAi, ask.patch.mode], [true, 'human']);
  const ans = aiDecision(mid, { intent: 'info', reply: 'Sales Bot is $200 setup then $30/month once it is live.' }, T0 + 2000, ask);
  eq('…the answer keeps their place (still in the plans, no hand-over, no alert, no fixed nudge: the AI brings them back itself)', [ans.replies[0].type === 'text' && ans.replies[0].body === 'Sales Bot is $200 setup then $30/month once it is live.', ans.patch.mode, ans.patch.intake_step, ans.alert], [true, undefined, undefined, undefined]);
  eq('…but if the AI says a person is needed, it is the hand-over', aiDecision(mid, { intent: 'human', reply: 'Someone from the Hovina team will reply right here shortly.' }, T0 + 2000, ask).patch.mode, 'human');
  eq('…and with the AI off or over its cap, the hand-over', aiDecision(mid, null, T0 + 2000, ask), ask);
  const pn = apply(fresh(), { mode: 'bot', intake_step: 'pay_number', intake_at: T0, pay_plan: 'sales', pay_amount: 200 });
  const q = decide(pn, text('do I need a new SIM or my own number?'), T0 + 1000);
  const a2 = aiDecision(pn, { intent: 'bot', reply: 'The bot gets its own new SIM and number.' }, T0 + 2000, q);
  eq('a question while asked for the EcoCash number: answered, no push for the number', [q.askAi, a2.replies[0].type === 'text' && !a2.replies[0].body.includes('EcoCash number'), a2.patch.mode, a2.patch.intake_step], [true, true, undefined, undefined]);
  const bi = aiDecision(fresh(), { intent: 'bot', reply: 'Sales Bot is $200 setup + $30/month.' }, T0, decide(fresh(), text('hmm'), T0));
  eq('a bot question outside the flow: answer + See plans & prices / Talk to a consultant, no hand-over', [bi.replies[0].type === 'buttons' && bi.replies[0].buttons.map((b) => b.id), bi.patch.mode, bi.patch.lead], [['see_prices', 'human'], undefined, 1]);
  eq('an info answer is just the answer', [aiDecision(fresh(), { intent: 'info', reply: 'We work Monday to Saturday, 8am to 6pm.' }, T0, decide(fresh(), text('hmm'), T0)).why, parseAi('{"intent":"info","reply":"ok"}')?.intent], ['ai: info', 'info']);
}
{
  const f = decide(fresh(), text('hmm'), T0);
  const pr = aiDecision(fresh(), { intent: 'prices', reply: 'Sure, here are our plans.' }, T0, f);
  eq('"how much": a line, then the plan cards, and the cards work (plans step, no hand-over)', [pr.replies[0].type, pr.replies[1].type, pr.patch.intake_step, pr.patch.mode, pr.alert], ['text', 'carousel', 'plans', undefined, undefined]);
  const pw = aiDecision(fresh(), { intent: 'prices_web', reply: 'Here are our website packages.' }, T0, f);
  eq('website prices: the website package cards', [pw.replies[1].type, pw.patch.intake_step, pw.patch.interest], ['carousel', 'web_plans', 'website']);
  const afterCards = apply(fresh(), pr.patch);
  eq('…and tapping Pay with EcoCash on those cards starts the payment', decide(afterCards, { kind: 'button', text: 'Pay with EcoCash', buttonId: 'choose_sales' }, T0 + 1000).why, 'plan chosen: asking for the EcoCash number');
  const dm = aiDecision(fresh(), { intent: 'demo', reply: 'Here is a short demo of a shop bot.' }, T0, f);
  eq('demo: the demo video, then See plans & prices / Talk to a consultant', [dm.replies[0].type === 'video' && dm.replies[0].link, dm.replies[1].type === 'buttons' && dm.replies[1].buttons.map((b) => b.id), dm.patch.mode], ['https://hovina.co.zw/bot-plans/sales-bot-demo.mp4', ['see_prices', 'human'], undefined]);
}
{
  const st = decide(fresh(), text('bot'), T0);
  const b = st.replies[0].type === 'text' ? st.replies[0].body : '';
  eq('BOT: the friendly first question, no name, one question, an example each for selling, a service and a digital product', [b.startsWith("Hi 👋 I was hoping you'd drop by!"), !/\bwe\b/i.test(b), b.includes('\n• "I run a clothing shop in Harare"\n• "I offer catering in Mutare"\n• "I want a bot to help my kids learn Chinese"'), b.includes('Tanya'), b.includes('where are you based?'), b.includes('clothing shop'), b.includes('catering'), b.includes('learn Chinese'), st.patch.intake_step], [true, true, true, false, true, true, true, true, 'business']);
}
{
  const a1 = botNeeds('assistant').join(' | '), s1 = botNeeds('sales').join(' | '), a3 = botNeeds('ai').join(' | ');
  eq('Assistant ($100) needs no EcoCash papers: certificate, SIM or a number not on WhatsApp, products, hours', [/EcoCash/.test(a1), /registration certificate/.test(a1), /not already on WhatsApp/.test(a1), /prices and photos/.test(a1), /opening hours/.test(a1), /train the assistant/.test(a1)], [false, true, true, true, true, true]);
  eq('Sales Bot also needs EcoCash company details; AI Bot also its documents', [/EcoCash/.test(s1), /documents/.test(s1), /EcoCash/.test(a3), /documents \(price lists/.test(a3)], [true, false, true, true]);
  const paidA = paidDecision(apply(fresh(), { pay_plan: 'assistant', pay_amount: 100 }), T0).replies[1];
  const paidS = paidDecision(apply(fresh(), { pay_plan: 'sales', pay_amount: 200 }), T0).replies[1];
  eq('the after-payment message lists the needs for the plan paid for (and only Sales/AI mention paying in chat)', [paidA.type === 'text' && /EcoCash/.test(paidA.body), paidA.type === 'text' && /place orders/.test(paidA.body), paidS.type === 'text' && /EcoCash/.test(paidS.body), paidS.type === 'text' && /place orders and pay/.test(paidS.body)], [false, false, true, true]);
}
{
  const rows = catalogRows();
  eq('catalogue: all 8 plans, the two "let\'s talk" ones included', rows.map((r) => r[0]), ['assistant', 'sales', 'ai', 'enterprise', 'web_landing', 'web_business', 'web_shop', 'web_app']);
  eq('catalogue prices come from the plans (setup fee only, USD); the two quote plans have no price', rows.map((r) => r[5]), ['100.00 USD', '200.00 USD', '400.00 USD', '', '60.00 USD', '120.00 USD', '350.00 USD', '']);
  eq('the quote plans say to message us for a quote', [rows[3][2].includes('message us for a quote'), rows[7][2].includes('message us for a quote'), rows[7][2].includes('Portals & dashboards')], [true, true, true]);
  const csvText = catalogCsv();
  eq('catalogue feed: Meta header, one line per plan, square image links that exist', [csvText.split('\n')[0], csvText.trim().split('\n').length, rows.every((r) => r[7].startsWith('https://hovina.co.zw/bot-plans/catalog/') && r[7].endsWith('.jpg'))], ['id,title,description,availability,condition,price,link,image_link,brand', 9, true]);
  eq('catalogue: monthly fee is in the bot descriptions, not the price', [rows[1][2].includes('$30/month'), rows[6][2].includes('no monthly hosting fees')], [true, true]);
}
{
  // Monthly subscriptions: team commands, dates and reminders
  eq('team commands', [parseTeamCommand('live 0771234567'), parseTeamCommand('Live +263 77 123 4567 sales'), parseTeamCommand('live 0771234567 25'), parseTeamCommand('paid 0771234567'), parseTeamCommand('stop 263771234567'), parseTeamCommand('subs')],
    [{ cmd: 'live', phone: '263771234567' }, { cmd: 'live', phone: '263771234567', plan: 'sales' }, { cmd: 'live', phone: '263771234567', monthly: 25 }, { cmd: 'paid', phone: '263771234567' }, { cmd: 'stop', phone: '263771234567' }, { cmd: 'subs' }]);
  eq('normal chat is not a command', [parseTeamCommand('hello'), parseTeamCommand('paid'), parseTeamCommand('live is good'), parseTeamCommand('paid 12345'), parseTeamCommand('paid 0771234567 extra')], [null, null, null, null, null]);
  eq('a number typed with spaces', [parseTeamCommand('live 077 123 4567'), parseTeamCommand('live 077 123 4567 ai')], [{ cmd: 'live', phone: '263771234567' }, { cmd: 'live', phone: '263771234567', plan: 'ai' }]);
  eq('numbers', [zwNumber('0771234567'), zwNumber('+263 78 757 6767'), zwNumber('12345')], ['263771234567', '263787576767', null]);
  eq('monthly fee from the plans', [planMonthly('assistant'), planMonthly('sales'), planMonthly('ai'), planMonthly('enterprise'), planMonthly('web_shop')], [20, 30, 50, null, null]);
  const jan31 = Date.UTC(2027, 0, 31, 8, 0) - 2 * HOUR;          // 31 Jan 2027, 08:00 Harare
  const d = (ts: number) => new Date(ts + 2 * HOUR).toISOString().slice(0, 10);
  eq('a month later (31 Jan -> 28 Feb; 17 Dec -> 17 Jan)', [d(addMonth(jan31)), d(addMonth(Date.UTC(2026, 11, 17, 10) - 2 * HOUR))], ['2027-02-28', '2027-01-17']);
  const sub = { phone: '263771234567', plan: 'sales', monthly: 30, live_at: T0, paid_until: T0 + 10 * 24 * HOUR };
  eq('reminders: none 10 days before, "soon" within 3 days, "due" on the day, each once', [reminderDue(sub, T0), reminderDue(sub, sub.paid_until - SOON + 1000), reminderDue({ ...sub, reminded_soon: sub.paid_until }, sub.paid_until - 1000), reminderDue(sub, sub.paid_until + 1000), reminderDue({ ...sub, reminded_due: sub.paid_until }, sub.paid_until + 1000)], [null, 'soon', null, 'due', null]);
  eq('after a payment (new paid_until) the reminders start again', reminderDue({ ...sub, reminded_soon: sub.paid_until, reminded_due: sub.paid_until, paid_until: sub.paid_until + 30 * 24 * HOUR }, sub.paid_until + 28 * 24 * HOUR), 'soon');
  const txt = reminderText(sub, 'soon', 'Tanya Moyo', 'https://hovina.co.zw/Ctrl/inbox?c=263771234567');
  eq('the reminder names who, the plan, the price, the date and how to record the payment', [txt.includes('ending soon'), txt.includes('Tanya Moyo (+263771234567)'), txt.includes('Sales Bot, $30/month'), txt.includes('paid 0771234567'), txt.includes('/Ctrl/inbox?c=')], [true, true, true, true, true]);
  eq('the list', [subsList([], T0).includes('No live subscriptions'), subsList([{ ...sub, name: 'Tanya' }], T0).includes('Tanya: Sales Bot $30/mo')], [true, true]);
  eq('the PAID alert for a bot says how to mark it live', paidAlert(apply(fresh(), { pay_plan: 'sales', pay_amount: 200 }), 'x').includes('live 0771234567'), true);
}
{
  // Monthly fee paid in the chat ("Pay now" on the reminder template)
  const live = apply(fresh(), { mode: 'human', human_until: T0 + 48 * HOUR, handover_at: T0, last_human_at: T0 + 1000 });
  const st = startMonthlyPay(live, 'sales', 30, T0);
  eq('Pay now: asks for the EcoCash number for the monthly fee, even while the team handles the chat', [st.replies[0].type === 'text' && st.replies[0].body.includes('monthly fee is *$30*'), st.patch.intake_step, st.patch.pay_kind, st.patch.pay_amount, st.patch.mode], [true, 'pay_number', 'monthly', 30, 'bot']);
  const m1 = apply(live, st.patch);
  const ch = decide(m1, text('0771234567'), T0 + 60_000);
  eq('…then a number charges the monthly amount', [ch.charge, ch.patch.intake_step], [{ phone: '263771234567', planId: 'sales', amount: 30 }, 'pay_wait']);
  const cm = decide(apply(fresh(), { mode: 'bot', intake_step: 'pay_number', intake_at: T0, pay_plan: 'custom', pay_amount: 25, pay_kind: 'monthly' }), text('0781112222'), T0 + 1000);
  eq('a custom monthly plan (no plan card) is charged too', cm.charge, { phone: '263781112222', planId: 'custom', amount: 25 });
  const mp = monthlyPaidDecision(apply(m1, { pay_amount: 30 }), T0, 'Sat 17 Jan');
  eq('monthly paid: thanks with the new date, step cleared', [mp.replies[0].type === 'text' && mp.replies[0].body.includes('paid up until *Sat 17 Jan*'), mp.patch.intake_step, mp.patch.pay_kind], [true, null, null]);
  eq('"Talk to a consultant" (the template\'s second button) hands over', decide(fresh(), { kind: 'button', text: 'Talk to a consultant' }, T0).patch.mode, 'human');
  // Admin: client status chips and the CSV
  const base = { phone: '263771234567', name: 'T', mode: 'bot' };
  eq('client status', [clientStatus({ ...base, blocked: 1 } as never, T0).key, clientStatus({ ...base, sub_until: T0 - 1 } as never, T0).key, clientStatus({ ...base, sub_until: T0 + HOUR } as never, T0).key, clientStatus({ ...base, sub_until: T0 + 20 * 24 * HOUR } as never, T0).key, clientStatus({ ...base, paid_at: T0 } as never, T0).key, clientStatus({ ...base, lead: 1 } as never, T0).key], ['blocked', 'overdue', 'due', 'live', 'paid', 'lead']);
  const csv = paymentsCsv([{ id: 1, phone: '263771234567', plan: 'sales', amount: 200, ecocash: null, reference: 'R1', status: 'paid', created_at: T0, settled_at: T0, kind: 'setup', method: 'cash', note: 'paid, in person', recorded_by: 'Sunny', name: 'Tanya' }]);
  eq('payments CSV: header, quoted note, plan name, method label', [csv.split('\n')[0], csv.includes('"paid, in person"'), csv.includes('Sales Bot'), csv.includes('Cash')], ['date,client,number,for,plan,amount_usd,method,status,reference,note,recorded_by', true, true, true]);
}
{
  // A basket sent from the WhatsApp shop
  const one = decide(fresh(), { kind: 'order', text: '', order: { ids: ['sales'] } }, T0);
  eq('basket of one bot: total, pay and consultant buttons, team alerted at once', [one.why, one.replies[0].type === 'buttons' && one.replies[0].body.includes('$200') && one.replies[0].body.includes('$30/month'), one.replies[0].type === 'buttons' && one.replies[0].buttons.map((b) => b.id), one.alert, one.patch.intake_chosen], ['order: asking to pay', true, ['choose_sales', 'human_sales'], 'new lead', 'sales']);
  const mix = decide(fresh(), { kind: 'order', text: '', order: { ids: ['web_landing', 'assistant', 'assistant'], note: 'for my salon' } }, T0);
  eq('mixed basket: bots first, each item once, setup fees added ($100 + $60), monthly of the bot', [mix.patch.intake_chosen, mix.replies[0].type === 'buttons' && mix.replies[0].body.includes('*Pay now: $160*'), mix.replies[0].type === 'buttons' && mix.replies[0].body.includes('$20/month'), mix.summary?.includes('for my salon')], ['assistant+web_landing', true, true, true]);
  eq('a basket has a plan name and a price of its own', [planNameOf('assistant+web_landing'), setupFee({ price: '$160 setup + $20/month' })], ['WhatsApp Assistant + Landing Page', 160]);
  // tap Pay with EcoCash on the basket: asks for the number and charges the total
  const cb = apply(apply(fresh(), mix.patch), {});
  const pay = decide(cb, { kind: 'button', text: 'Pay with EcoCash', buttonId: 'choose_assistant+web_landing' }, T0 + 1000);
  eq('Pay with EcoCash on a basket asks for the number, for the total', [pay.why, pay.patch.pay_plan, pay.patch.pay_amount], ['plan chosen: asking for the EcoCash number', 'assistant+web_landing', 160]);
  const num = decide(apply(cb, pay.patch), text('0771234567'), T0 + 2000);
  eq('…and sends the EcoCash request for $160', num.charge, { phone: '263771234567', planId: 'assistant+web_landing', amount: 160 });
  const paidMix = paidDecision(apply(fresh(), { pay_plan: 'assistant+web_landing', pay_amount: 160 }), T0).replies[1];
  eq('paid basket with a bot and a website: both "what we need" lists', paidMix.type === 'text' && /registration certificate/.test(paidMix.body) && /business name, logo/.test(paidMix.body), true);
  eq('monthly fees of a basket add up', [planMonthly('sales+ai'), planMonthly('web_landing')], [80, null]);
  // a basket with something we cannot price goes to a person
  const odd = decide(fresh(), { kind: 'order', text: '', order: { ids: ['enterprise'] } }, T0);
  eq('a basket with a "let\'s talk" plan goes to a person', [odd.why, odd.patch.mode, odd.alert], ['order: for a person', 'human', 'new lead']);
  eq('an empty basket goes to a person too', decide(fresh(), { kind: 'order', text: '', order: { ids: [] } }, T0).why, 'order: for a person');
  eq('the team talking in the chat does not stop the customer getting their total', decide(apply(fresh(), { mode: 'human', handover_at: T0 - 1000, last_human_at: T0 - 500, human_until: T0 + HOUR }), { kind: 'order', text: '', order: { ids: ['ai'] } }, T0).why, 'order: asking to pay');
}
{
  // lost: one line about what we do and three buttons
  const lost = decide(fresh(), text('Iam umderstanding give a clue'), T0);
  eq('someone lost gets the three options', [lost.why, lost.replies[0].type === 'buttons' && lost.replies[0].buttons.map((b) => b.id)], ['confused: options', ['see_demo', 'see_prices', 'human']]);
  eq('"?" alone counts as lost', decide(fresh(), text('?'), T0).why, 'confused: options');
  eq('Shona: handisi kunzwisisa', decide(fresh(), text('handisi kunzwisisa'), T0).why, 'confused: options');
  eq('a real question is not "lost"', decide(fresh(), text('how much is a bot'), T0).why === 'confused: options', false);
  eq('Watch a demo sends the video', decide(fresh(), { kind: 'button', text: 'Watch a demo', buttonId: 'see_demo' }, T0).replies[0].type, 'video');
  eq('profile names that are not first names are not used', ['ndine mari', 'Reedz logistics🚛', 'מֹשֶׁה', 'Miri Beauty Box', 'Makanaka🥰', 'Tanya Moyo'].map((name) => first({ name })), ['', '', '', '', ' Makanaka', ' Tanya']);
  eq('See plans & prices shows the plans', decide(fresh(), { kind: 'button', text: 'See plans & prices', buttonId: 'see_prices' }, T0).patch.intake_step, 'plans');
  { const old = fresh({ intake_step: null, welcomed_at: T0 - 30 * HOUR, lead: 1, intake_business: 'clothing shop', intake_plan: 'sales' });
    const tap = (id: string, title: string, c0 = old) => decide(c0, { kind: 'button', text: title, buttonId: id }, T0);
    eq('old "Other plans": the plans, not a hello', tap('plans_list', '📋 Other plans').why, 'prices');
    eq('old "See an example": the video', tap('example_sales', '🎬 See an example').replies[0].type, 'video');
    eq('old "Sell & take payments" from the list: the plans', tap('want_sell', 'Sell & take payments').why, 'intake: plans');
    eq('old website need: the website plans', tap('need_shop', 'Sell or take bookings').why, 'web: plans');
    eq('old "Enterprise": a person, no "tell us about your business"', tap('choose_enterprise', 'Pay with EcoCash').why, 'new lead');
    eq('old "Landing Page $60" with the business known: no second "tell us about your business"', (tap('start_web_landing', 'Landing Page $60').replies[0] as { body: string }).body.includes('Tell us a little about your business'), false);
    const team = { ...old, ...teamReplied(T0 - HOUR) } as Contact;
    const t2 = tap('plans_list', '📋 Other plans', team);
    eq('team on the chat: "Other plans" still answers, and the chat stays with the team', [t2.why, t2.patch.mode, t2.alert], ['prices', undefined, 'waiting']); }
  { const old = decide(fresh({ brain_notes: JSON.stringify({ business: 'shop', plan: 'sales' }), welcomed_at: T0 - 30 * HOUR }), { kind: 'button', text: 'See plans & prices', buttonId: 'start_bot' }, T0);
    eq('an old "See plans & prices" (start_bot id) shows the plans, not the questions', old.patch.intake_step, 'plans');
    const card = old.replies[1] as { cards?: { body: string }[] };
    eq('…with the plan we suggested first', card.cards?.[0]?.body.startsWith('⭐ *Recommended for you*\n*Sales Bot*'), true); }
  // BOT after chatting in the last few hours: no fresh hello
  eq('BOT on a new chat: the full welcome', decide(fresh(), text('Bot'), T0).replies[0].type === 'text' && /hoping you'd drop by/.test((decide(fresh(), text('Bot'), T0).replies[0] as { body: string }).body), true);
  const chatted = decide(apply(fresh(), { welcomed_at: T0 - 60_000 }), text('Bot'), T0).replies[0] as { body: string };
  eq('BOT after chatting a minute ago: straight to the question', [/hoping you'd drop by/.test(chatted.body), /What kind of business/.test(chatted.body)], [false, true]);
  eq('BOT a day later: the full welcome again', /hoping you'd drop by/.test((decide(apply(fresh(), { welcomed_at: T0 - 24 * HOUR }), text('Bot'), T0).replies[0] as { body: string }).body), true);
}
{
  // schools and organisations always get the Enterprise Bot, whatever they tick
  eq('a school is spotted', [orgKind('I run a primary school in Harare'), orgKind('Hovina College, a boarding high school'), orgKind('chikoro chedu cheMutare')], ['school', 'school', 'school']);
  eq('organisations are spotted', [orgKind('We are a church in Chitungwiza'), orgKind('private clinic'), orgKind('an NGO working with farmers')], ['org', 'org', 'org']);
  eq('businesses and tutors are not', [orgKind('I sell bricks'), orgKind('I run a clothing shop in Harare'), orgKind('I am a maths tutor'), orgKind('Teaching'), orgKind(null)], [null, null, null, null, null]);
  const sch = apply(fresh(), { intake_step: 'wants', intake_at: T0, intake_business: 'Greenfield primary school, Harare', lead: 1, interest: 'bot' });
  const d = decide(sch, { kind: 'interactive', text: '', flow: { jobs: ['want_answer'] } }, T0 + 1000);
  eq('a school that ticks only "answer customers" is offered Enterprise, with the school line', [d.patch.intake_plan, d.replies[0].type === 'text' && /School Assistant/.test(d.replies[0].body)], ['enterprise', true]);
  eq('…and the team is told it is a school lead', /🏫 School lead · Enterprise/.test(d.summary || ''), true);
  const shop = apply(fresh(), { intake_step: 'wants', intake_at: T0, intake_business: 'I sell perfumes', lead: 1, interest: 'bot' });
  eq('a shop that ticks "answer customers" still gets the Assistant', decide(shop, { kind: 'interactive', text: '', flow: { jobs: ['want_answer'] } }, T0 + 1000).patch.intake_plan, 'assistant');
}
{
  // the model sometimes answers in plain text (it copies the plain replies in the chat history): small talk, never silence
  eq('a plain-text AI answer is small talk', parseAi('Ndiri bhoowo zvangu, maita basa! Ko imi muri sei? 😊'), { intent: 'smalltalk', reply: 'Ndiri bhoowo zvangu, maita basa! Ko imi muri sei? 😊' });
  eq('a JSON answer is still read as before', parseAi('{"intent":"bot","reply":"Yes, we do."}'), { intent: 'bot', reply: 'Yes, we do.' });
  eq('a broken JSON answer is not sent', parseAi('{"intent":"bot","reply":'), null);
  eq('a very long plain text is not sent', parseAi('x'.repeat(500)), null);
}
{
  eq('greeting name: an email is not a name', [first({ name: 'Luckymoredhera@email' }), first({ name: 'user_1234' }), first({ name: 'Sunny' })], ['', '', ' Sunny']);
  const asked = apply(fresh(), { welcomed_at: T0 - 60_000, interest: 'other' });
  const web = decide(asked, text('Website'), T0);
  eq('"Website" right after we chatted: the website packages, not the business question', [web.why, web.replies.length, web.patch.intake_step], ['web prices', 2, 'web_plans']);
  eq('"Website" from someone new: asked about their business first', decide(fresh(), text('Website'), T0).why, 'web: business?');
}
{
  const ad = { headline: 'Your 24/7 WhatsApp Shop Assistant' };
  const hi = decide(fresh(), { kind: 'text', text: 'Hey', referral: ad }, T0);
  eq('a hello from the bot advert: the bot asks about their business, no handover', [hi.why, hi.patch.intake_step, hi.patch.mode, hi.patch.source, hi.alert], ['intake: business?', 'business', 'bot', 'ad: Your 24/7 WhatsApp Shop Assistant', undefined]);
  eq('"Send" from the bot advert starts the questions too', decide(fresh(), { kind: 'text', text: 'Send', referral: ad }, T0).patch.intake_step, 'business');
  const answer = decide(apply(fresh(), hi.patch), text('My business is to make shoes'), T0 + 60_000);
  eq('…and their answer moves on to what the bot should do', [answer.patch.intake_step, answer.patch.intake_business], ['wants', 'My business is to make shoes']);
  {
    // a price question from the advert goes to the AI first (it says we sell no phones); if the AI is down, the bot plans are the fallback. Never treated as the business answer.
    const phone = decide(fresh(), { kind: 'text', text: 'how much is the phone', referral: ad }, T0);
    eq('a question from the advert is asked of the AI, not treated as the business', [phone.askAi, phone.patch.intake_business], [true, undefined]);
  }
  eq('an advert that is not about a bot keeps the old welcome', decide(fresh(), { kind: 'text', text: 'Hey', referral: { headline: 'Websites for your business' } }, T0).patch.intake_step, undefined);
}
{
  const talking = apply(fresh(), { mode: 'human', handover_at: T0 - 5 * HOUR, last_human_at: T0 - 2 * HOUR, human_until: T0 + 20 * HOUR, lead: 1, interest: 'website', welcomed_at: T0 - 2 * HOUR });
  eq('"Website" while you are talking with them: the bot stays out of it', decide(talking, text('Website'), T0).why, 'quiet: team handling');
  const status = (t: string) => decide(apply(fresh(), { welcomed_at: T0 - 60_000 }), text(t), T0);
  eq('"when will the website get done?" is not answered with prices', [status('when will the website get done?').why, status('when will the website get done?').askAi], ['new message', true]);
  eq('…nor "how long does the bot take" or "any update on my site?"', [status('how long does the bot take').why, status('any update on my site?').why], ['new message', 'new message']);
  eq('a plain "how much is a website?" still gets the prices', status('how much is a website?').why, 'info: website');
}
eq('greeting name: first name', first({ name: 'Tanya Moyo' }), ' Tanya');
eq('greeting name: an initial is skipped', first({ name: 'C M Maseko' }), '');
eq('greeting name: a company in capitals is skipped', first({ name: 'KAYDERN HOLDINGS' }), '');
eq('greeting name: none', first({ name: null }), '');

// --- What the real chats showed (20 Dec) ---
{
  // 1. "Pay with EcoCash" after "Talk to a consultant" got silence (the chat was with the team, nobody had replied yet)
  const talked = apply(fresh(), { mode: 'human', handover_at: T0 - 60_000, last_human_at: 0, human_until: T0 + 40 * HOUR, lead: 1, intake_step: null });
  const pay = decide(talked, { kind: 'button', text: 'Pay with EcoCash', buttonId: 'choose_sales' }, T0);
  eq('Pay with EcoCash after Talk to a consultant: asks for the number, and the bot answers again', [pay.why, pay.patch.mode, pay.patch.intake_step, pay.patch.pay_plan], ['plan chosen: asking for the EcoCash number', 'bot', 'pay_number', 'sales']);
  const teamActive = apply(fresh(), { mode: 'human', handover_at: T0 - 2 * HOUR, last_human_at: T0 - 3 * 60_000, human_until: T0 + 40 * HOUR, lead: 1 });
  eq('…also while a person is chatting with them', decide(teamActive, { kind: 'button', text: 'Pay with EcoCash', buttonId: 'choose_assistant' }, T0).patch.intake_step, 'pay_number');
  eq('a pay tap while a payment is already waiting is not restarted', decide(apply(fresh(), { intake_step: 'pay_wait', intake_at: T0, pay_plan: 'sales', pay_amount: 200 }), { kind: 'button', text: 'Pay with EcoCash', buttonId: 'choose_sales' }, T0).why, 'pay: ignored button');

  // 2. People ask which EcoCash number to send money to
  for (const t of ['Bot number of eco cash', 'what is your ecocash number?', 'where do i pay', 'send me your account details']) {
    eq(`"${t}": no money goes to a number, we send a request to their phone`, decide(fresh(), text(t), T0).why.startsWith('how to pay'), true);
  }
  const knows = decide(apply(fresh(), { intake_plan: 'sales', intake_step: 'plans', intake_at: T0 }), text('ecocash number?'), T0);
  eq('…with the Pay button of the plan they looked at', [knows.why, knows.replies[0].type === 'buttons' && knows.replies[0].buttons.map((b) => b.id)], ['how to pay', ['choose_sales', 'human_sales']]);

  // 3. The business question was answered with "I don't have one, I want to see what is sold here"
  const asking = apply(fresh(), { intake_step: 'business', intake_at: T0, lead: 1 });
  for (const t of ["I don't have I want to see things that are being sold here", 'just looking', 'what do you sell']) {
    const r = decide(asking, text(t), T0);
    eq(`"${t}" is not a business: the AI answers and the question stays open`, [r.why, r.askAi, r.patch.intake_step], ['intake: not a business', true, undefined]);
  }
  eq('"I sell shoes in Harare" still moves on to the tick-box form', decide(asking, text('I sell shoes in Harare'), T0).patch.intake_step, 'wants');

  // 4. Escaping the EcoCash number prompt
  const paying = apply(fresh(), { intake_step: 'pay_number', intake_at: T0, pay_plan: 'assistant', pay_amount: 100 });
  for (const t of ['Home', 'cancel', 'no', 'never mind']) eq(`"${t}" at the EcoCash number prompt leaves it politely`, [decide(paying, text(t), T0).why, decide(paying, text(t), T0).patch.intake_step], ['pay: cancelled', 'plans']);
  eq('a number there still charges', decide(paying, text('0771234567'), T0).why, 'pay: charge');

  // 5. Typed instead of ticked
  const typed = decide(apply(fresh(), { intake_step: 'wants', intake_at: T0, intake_business: 'a plumbing company' }), text('A bot for a plumbing company'), T0);
  eq('typed answer: "From what you told us", not "ticked"', typed.replies[0].type === 'text' && typed.replies[0].body.includes('From what you told us'), true);
}

// --- 21 Dec: "How much is a website?" from the ad got "tell us about your business", and a later "Hello" restarted the BOT questions ---
{
  const ad = { headline: 'Your 24/7 WhatsApp Shop Assistant' };
  const first = (txt: string) => decide(fresh(), { kind: 'text', text: txt, referral: ad }, T0);
  eq('an ad click asking "How much is a website?": the website prices with the packages to tap, source kept', [first('How much is a website?').why, first('How much is a website?').replies[0].type, first('How much is a website?').patch.source], ['info: website', 'buttons', 'ad: Your 24/7 WhatsApp Shop Assistant']);
  eq('…"how much is the project" / "how much": the bot plans', [first('How much is the project').why, first('how much').why], ['prices', 'prices']);
  const greeted = apply(fresh(), { ...first('How much is a website?').patch, welcomed_at: T0 });
  eq('the ad\'s referral on a LATER message does not restart the bot questions or repeat the welcome', decide(greeted, { kind: 'text', text: 'Hello', referral: ad }, T0 + 3 * 60_000).why, 'quiet: waiting for team');
  const plans = apply(fresh(), { intake_step: 'plans', intake_at: T0, intake_plan: 'assistant', lead: 1 });
  eq('typing a plan name at the plans step shows that plan', ['Sales bot', 'sales', 'the AI one', 'enterprise'].map((x) => decide(plans, text(x), T0).why), ['plans: typed sales', 'plans: typed sales', 'plans: typed ai', 'plans: typed enterprise']);
  eq('…and the card has its Pay button', decide(plans, text('Sales bot'), T0).replies[0].type === 'card' && (decide(plans, text('Sales bot'), T0).replies[0] as any).buttons.map((b: any) => b.id).includes('choose_sales'), true);
}

// --- 21 Dec: the AI reads the whole chat; mid-flow it says whether a message answers what we asked ---
{
  const asking = apply(fresh(), { intake_step: 'business', intake_at: T0, lead: 1, interest: 'bot' });
  const hello = decide(asking, text('Hello'), T0);
  eq('"Hello" at the business question is not taken as the business: asked again, AI may answer', [hello.why, hello.patch.intake_business, hello.askAi, !!hello.step?.advance], ['intake: not a business', undefined, true, true]);
  const how = decide(asking, text('How'), T0);
  eq('"How" is a question, not a business', [how.patch.intake_business, how.askAi], [undefined, true]);
  const greet = aiDecision(asking, { intent: 'smalltalk', reply: 'Hi there! 😊 What kind of business is the bot for?', answer: false }, T0, hello);
  eq('…the AI greets back and stays on the question', [greet.why, greet.patch.intake_step, greet.replies[0].type === 'text' && greet.replies[0].body.startsWith('Hi there')], ['ai: question mid-flow', undefined, true]);
  const one = decide(asking, text('Teaching'), T0);
  eq('"Teaching" (one word): the AI decides; without it, taken as the business', [one.why, one.askAi, aiDecision(asking, null, T0, one).patch.intake_business], ['intake: wants?', true, 'Teaching']);
  eq('…and when the AI says it is the answer, the flow moves on', aiDecision(asking, { intent: 'smalltalk', reply: '', answer: true }, T0, one).patch.intake_step, 'wants');
  eq('"I sell shoes in Harare": clearly the business, no AI needed', [decide(asking, text('I sell shoes in Harare'), T0).askAi, decide(asking, text('I sell shoes in Harare'), T0).patch.intake_step], [undefined, 'wants']);
  // plans: "this one" picks the suggested plan
  const plans = apply(fresh(), { intake_step: 'plans', intake_at: T0, intake_plan: 'assistant', lead: 1 });
  const thisOne = decide(plans, text('This one'), T0);
  const picked = aiDecision(plans, { intent: 'bot', reply: 'Great choice! 🙌', plan: 'assistant' }, T0, thisOne);
  eq('"This one" at the plans: the AI points at the suggested plan, and its card (with Pay) is sent', [picked.why, picked.replies.map((r) => r.type), picked.patch.mode], ['ai: picked assistant', ['text', 'card'], undefined]);
  // pay: a hello at the EcoCash prompt
  const paying = apply(fresh(), { intake_step: 'pay_number', intake_at: T0, pay_plan: 'sales', pay_amount: 200 });
  eq('"Hi" at the EcoCash number prompt: the AI may greet back (still waiting for the number)', [decide(paying, text('Hi'), T0).askAi, decide(paying, text('Hi'), T0).patch.intake_step], [true, undefined]);
  // parseAi
  eq('parseAi: answer with an empty reply', parseAi('{"intent":"smalltalk","reply":"","answer":true,"plan":"none"}'), { intent: 'smalltalk', reply: '', answer: true });
  eq('parseAi: a plan id', parseAi('{"intent":"bot","reply":"Nice","answer":false,"plan":"sales"}'), { intent: 'bot', reply: 'Nice', plan: 'sales' });
}

// --- 21 Dec: a smart-watch seller ticked everything and got "Enterprise: Let's talk" (no price), then tapped Pay on the cheapest card ---
{
  const asked = apply(fresh(), { intake_step: 'wants', intake_at: T0, intake_business: 'Sell smart watch', lead: 1 });
  const all = decide(asked, { kind: 'button', text: '📝 Form sent', flow: { jobs: ['answer', 'sell', 'ai', 'connect'] } }, T0);
  eq('a small business ticking every box: the AI Bot is suggested (with a price), Enterprise mentioned', [all.patch.intake_plan, all.replies[0].type === 'text' && all.replies[0].body.includes('Enterprise Bot')], ['ai', true]);
  const branches = decide(asked, { kind: 'button', text: '📝 Form sent', flow: { jobs: ['connect'] } }, T0);
  eq('…only "Branches & my systems" ticked: still Enterprise', branches.patch.intake_plan, 'enterprise');
  const school = decide(apply(asked, { intake_business: 'Primary school in Gweru' }), { kind: 'button', text: '📝 Form sent', flow: { jobs: ['answer', 'sell', 'ai', 'connect'] } }, T0);
  eq('…a school: Enterprise', school.patch.intake_plan, 'enterprise');
  eq('Shona greetings are greetings', ['Boe', 'Maresewo', 'mangwanani', 'Bhoo'].map((g) => decide(apply(fresh(), { intake_step: 'business', intake_at: T0, lead: 1 }), text(g), T0).patch.intake_business), [undefined, undefined, undefined, undefined]);
}

// --- The "Still there?" reminder for people who sent BOT and went quiet at the first question ---
{
  const noon = Date.UTC(2026, 11, 21, 10, 0);   // 12:00 Harare
  const quiet = apply(fresh(), { intake_step: 'business', intake_at: noon - 4 * HOUR, last_in_at: noon - 4 * HOUR, last_dir: 'out', lead: 1 });
  eq('asked 4 hours ago, no answer, daytime: remind', intakeNudgeDue(quiet, noon), true);
  eq('…only once', intakeNudgeDue(apply(quiet, { intake_nudged: noon - HOUR }), noon), false);
  eq('…not before 3 hours', intakeNudgeDue(apply(quiet, { intake_at: noon - 2 * HOUR }), noon), false);
  eq('…not at night in Harare (11pm)', intakeNudgeDue(quiet, Date.UTC(2026, 11, 21, 21, 0)), false);
  eq('…not when their last message is over 22 hours old (the 24-hour window)', intakeNudgeDue(apply(quiet, { last_in_at: noon - 23 * HOUR, intake_at: noon - 23 * HOUR }), noon), false);
  eq('…not when they wrote last', intakeNudgeDue(apply(quiet, { last_dir: 'in' }), noon), false);
  eq('…not when someone from the team stepped in', intakeNudgeDue(apply(quiet, { last_human_at: noon - HOUR }), noon), false);
  eq('…not past the business question', intakeNudgeDue(apply(quiet, { intake_step: 'wants' }), noon), false);
  eq('the reminder text', INTAKE_NUDGE, 'Still there? 👋 Just tell me what your business is, even one word like "salon" or "shop" 🙂');
}
if (fails) { console.log(`\n${fails} failed`); process.exit(1); } else console.log('\nall passed');
