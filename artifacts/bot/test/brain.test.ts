// Run: node artifacts/bot/test/brain.test.ts
// The brain's code side: which messages it takes, how its JSON becomes a reply, and the guards around it.
declare const process: { exit(code: number): never };
import { brainDecision, brainTurn, buildBrainMessages, parseBrain, readNotes, seenCards, type BrainAnswer } from '../src/brain.ts';
import { HOUR, teamReplied, type Contact } from '../src/logic.ts';

let fails = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); } else console.log(`ok   ${name}`);
}
const T0 = Date.UTC(2026, 11, 21, 10, 0);
const fresh = (over: Partial<Contact> = {}): Contact => ({ phone: '263771234567', name: 'Trasy', mode: 'bot', human_until: 0, handover_at: 0, last_human_at: 0, ack_sent: 0, welcomed_at: 0, unknown_at: 0, unknown_count: 0, lead: 0, created_at: T0, ...over });
const text = (t: string) => ({ kind: 'text', text: t });
const ans = (o: Partial<BrainAnswer>): BrainAnswer => ({ understood: 'x', reply: 'Hi', action: 'none', plan: '', team_note: '', notes: { business: '', need: '', plan: '', worries: '' }, ...o });
const none = { web: false, bots: false };

// Which messages go to the brain
eq('plain text: brain', brainTurn(fresh(), text('How much is a website?'), T0), true);
eq('universal code BOT: the fixed flow', brainTurn(fresh(), text('Bot'), T0), false);
eq('a button tap: the fixed flow', brainTurn(fresh(), { kind: 'button', text: 'Pay with EcoCash', buttonId: 'choose_sales' }, T0), false);
eq('a photo: the fixed flow', brainTurn(fresh(), { kind: 'image', text: '' }, T0), false);
eq('team on the chat: the brain stays out', brainTurn({ ...fresh({ handover_at: T0 - HOUR }), ...teamReplied(T0 - 30 * 60_000) } as Contact, text('hello?'), T0), false);
eq('typing the EcoCash number: the fixed flow', brainTurn(fresh({ intake_step: 'pay_number' }), text('0771234567'), T0), false);
eq('BRAIN_OFF=1: off', brainTurn(fresh(), text('hi'), T0, { BRAIN_OFF: '1' }), false);

// Parsing
eq('parse JSON in a code fence', parseBrain('```json\n{"understood":"u","reply":"Hi","action":"show_web","plan":"web_landing","team_note":"","notes":{"business":"shop"}}\n```')?.action, 'show_web');
eq('unknown action: unusable', parseBrain('{"reply":"Hi","action":"dance"}'), null);
eq('unknown plan id dropped', parseBrain('{"reply":"Hi","action":"show_plan","plan":"gold"}')?.plan, '');
eq('notes read safely from junk', readNotes('not json'), { business: '', need: '', plan: '', worries: '' });

// Actions become replies
let d = brainDecision(fresh(), ans({ reply: 'Our websites start at $60.', action: 'show_web' }), T0, none)!;
eq('show_web: text + website cards, waits at web_plans, new lead', [d.replies.map((r) => r.type), d.patch.intake_step, d.alert], [['text', 'carousel'], 'web_plans', 'new lead']);
{ const q = brainDecision(fresh(), ans({ reply: 'It shows your clothes and takes orders 👗 Would you like to see a video of how it works?', action: 'show_demo', plan: 'sales' }), T0, none)!;
  eq('demo: no "would you like to see a video?" when the video comes with it', [(q.replies[0] as { body: string }).body, q.replies[1].type], ['It shows your clothes and takes orders 👗', 'video']);
  const twice = brainDecision(fresh(), ans({ reply: "Sure, here's a video.", action: 'show_demo', plan: 'sales' }), T0, { ...none, demos: '🎬 A Sales Bot in action' })!;
  eq('demo already sent: no second copy of the same video', twice.replies.map((r) => r.type), ['text']); }
{ const sb = brainDecision(fresh(), ans({ reply: 'Nice 🛍️ For a shop, the *Sales Bot* ($200 setup + $30/month) is perfect. Here are the plans.', action: 'show_bots' }), T0, none)!;
  const cards = sb.replies.find((r) => r.type === 'carousel') as { cards: { body: string }[] };
  eq('the plan its words recommend goes first, even without "plan" set', cards.cards[0].body.startsWith('⭐ *Recommended for you*\n*Sales Bot*'), true); }
{ const dm = brainDecision(fresh({ intake_plan: 'sales' }), ans({ reply: "Sure, here's a video.", action: 'show_demo' }), T0, none)!;
  eq('sample asked: the demo video of the suggested plan', dm.replies.map((r) => r.type === 'video' ? r.link.split('/').pop() : r.type), ['text', 'sales-bot-demo.mp4']);
  const d2 = brainDecision(fresh(), ans({ reply: 'Here you go.', action: 'show_demo', plan: 'assistant' }), T0, none)!;
  eq('sample for a named plan', d2.replies.map((r) => r.type === 'video' ? r.link.split('/').pop() : r.type), ['text', 'assistant-demo.mp4']);
  const d3 = brainDecision(fresh(), ans({ reply: 'Here you go.', action: 'show_demo', plan: 'web_landing' }), T0, none)!;
  eq('sample with no bot plan: the Sales Bot video', d3.replies.map((r) => r.type === 'video' ? r.link.split('/').pop() : r.type), ['text', 'sales-bot-demo.mp4']); }
d = brainDecision(fresh(), ans({ reply: 'Here they are again', action: 'show_web' }), T0, { web: true, bots: false })!;
eq('the same cards are never sent twice', d.replies.map((r) => r.type), ['text']);
d = brainDecision(fresh(), ans({ reply: 'Here are both', action: 'show_both' }), T0, none)!;
eq('show_both: bot cards then website cards', d.replies.map((r) => r.type === 'carousel' ? (/website/.test(r.body) ? 'web cards' : 'bot cards') : r.type), ['text', 'bot cards', 'web cards']);
eq('show_both after the bot cards: only the website cards', brainDecision(fresh(), ans({ reply: 'And websites', action: 'show_both' }), T0, { web: false, bots: true })!.replies.map((r) => r.type === 'carousel' ? (/website/.test(r.body) ? 'web cards' : 'bot cards') : r.type), ['text', 'web cards']);
d = brainDecision(fresh(), ans({ reply: 'Great choice', action: 'show_plan', plan: 'sales' }), T0, none)!;
eq('show_plan: text + the plan card with Pay', [d.replies.map((r) => r.type), d.patch.intake_chosen, JSON.stringify(d.replies[1]).includes('choose_sales')], [['text', 'card'], 'sales', true]);
const dn = brainDecision(fresh(), ans({ reply: 'Hi again! 👋 Whenever you are ready with the Assistant, just send us your EcoCash number.', action: 'none' }), T0, none);
eq('a reply that asks for the EcoCash number without start_pay: that sentence is dropped', [dn?.replies.length, dn?.replies[0]?.type === 'text' && /EcoCash/.test(dn.replies[0].body)], [1, false]);
eq('…and a reply that was only that: no reply from the brain', brainDecision(fresh(), ans({ reply: 'Just send your EcoCash number.', action: 'none' }), T0, none), null);
d = brainDecision(fresh({ intake_chosen: 'assistant' }), ans({ reply: '', action: 'start_pay', plan: '' }), T0, none)!;
eq('start_pay: the fee and the EcoCash number question for the plan they chose', [d.patch.intake_step, d.patch.pay_plan, d.patch.pay_amount, d.replies[0].type === 'text' && /EcoCash number/.test(d.replies[0].body)], ['pay_number', 'assistant', 100, true]);
d = brainDecision(fresh(), ans({ reply: '', action: 'start_pay', plan: 'sales' }), T0, none)!;
eq('start_pay: the plan they named', [d.patch.pay_plan, d.patch.pay_amount], ['sales', 200]);
d = brainDecision(fresh(), ans({ reply: 'Which plan would you like?', action: 'start_pay', plan: '' }), T0, none)!;
eq('start_pay with no plan known: the plan cards, no payment', [d.patch.intake_step, d.patch.pay_plan, d.replies.length], ['plans', undefined, 2]);
d = brainDecision(fresh(), ans({ reply: 'Our team will call you', action: 'call_team', team_note: 'wants a call' }), T0, none)!;
eq('call_team: handover, alert with the note', [d.replies.length, d.patch.mode, d.alert, d.summary?.includes('wants a call')], [1, 'human', 'new lead', true]);
const waiting = fresh({ lead: 1, mode: 'human', handover_at: T0 - 60_000, human_until: T0 + 24 * HOUR });
eq('call_team again while waiting: only a spaced-out "waiting" alert', brainDecision(waiting, ans({ reply: 'Our team will call you', action: 'call_team' }), T0, none)!.alert, 'waiting');
eq('a made-up price: refused (the rules answer)', brainDecision(fresh(), ans({ reply: 'For you, $45 only' }), T0, none), null);
eq('a made-up timeline: refused', brainDecision(fresh(), ans({ reply: 'It takes 3 days' }), T0, none), null);
eq('the free Chinese course link is allowed', !!brainDecision(fresh(), ans({ reply: 'Free course: mejesi.com/brand/College%20of%20Chinese.' }), T0, none), true);
eq('other links refused', brainDecision(fresh(), ans({ reply: 'See example.com' }), T0, none), null);
eq('silence on "thanks" is fine', brainDecision(fresh(), ans({ reply: '' }), T0, none, null, 'thanks')?.why, 'brain: quiet');
eq('silence on "This one" is not: the rules answer', brainDecision(fresh(), ans({ reply: '' }), T0, none, null, 'This one'), null);
eq('notes saved, business filled in for the inbox', (() => { const x = brainDecision(fresh({ intake_step: 'business' }), ans({ reply: 'Nice', notes: { business: 'salon', need: '', plan: '', worries: '' } }), T0, none)!; return [x.patch.intake_business, x.patch.intake_step, JSON.parse(x.patch.brain_notes!).business]; })(), ['salon', null, 'salon']);

// What the model reads
const hist = [
  { dir: 'in', by: 'customer', kind: 'text', body: 'How much is a website?', created_at: T0 },
  { dir: 'out', by: 'bot', kind: 'buttons', body: 'Swipe to see all our website packages 👉\n🖼️ *Landing Page* · $60', created_at: T0 },
  { dir: 'out', by: 'team', kind: 'text', body: 'Hi, Sunny here', created_at: T0 + 60_000 },
];
const msgs = buildBrainMessages(fresh(), hist, 'Hello', T0 + 3 * 60_000, 'Shop Assistant');
eq('the model sees cards as one line, the team as a person, the new message last', [/showed the website package cards/.test(msgs[1].content), /Our team \(a person\): Hi, Sunny here/.test(msgs[1].content), /Customer: Hello\n\nWrite the JSON/.test(msgs[1].content)], [true, true, true]);
eq('seenCards finds the website cards', seenCards(hist), { web: true, bots: false });

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
