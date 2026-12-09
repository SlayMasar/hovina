// Run: pnpm --filter @workspace/bot test   (or: node artifacts/bot/test/logic.test.ts)
// The Hovina bot's rules: when it speaks, when it stays quiet, when it hands over to a person.
declare const process: { exit(code: number): never };
import { decide, teamReplied, HOUR, type Contact } from '../src/logic.ts';

let fails = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); } else console.log(`ok   ${name}`);
}

const T0 = Date.UTC(2026, 11, 9, 9, 0); // a Wednesday, 11:00 in Harare (open)
const fresh = (over: Partial<Contact> = {}): Contact => ({ phone: '263771234567', name: 'Tanya Moyo', mode: 'bot', human_until: 0, handover_at: 0, last_human_at: 0, ack_sent: 0, welcomed_at: 0, unknown_at: 0, unknown_count: 0, lead: 0, created_at: T0, ...over });
const apply = (c: Contact, p: Partial<Contact>) => ({ ...c, ...p });
const text = (t: string) => ({ kind: 'text', text: t });

// First contact
let c = fresh();
let d = decide(c, text('Hi'), T0);
eq('first hi gets the welcome with 3 buttons', [d.why, d.replies.length, d.replies[0].type === 'buttons' && d.replies[0].buttons.length], ['welcome', 1, 3]);
c = apply(c, d.patch);
d = decide(c, text('hello'), T0 + 60_000);
eq('a second hi soon after gets the short menu, not the full welcome again', d.replies[0].type === 'buttons' && d.replies[0].body, 'How can we help? 👇');

// Pleasantries never get a reply
for (const t of ['thanks', 'Thank you so much!', 'ok', 'Okay', '👍', '🙏', 'ndatenda', 'Noted.']) {
  eq(`"${t}" gets no reply`, decide(c, text(t), T0).replies.length, 0);
}

// Keywords
eq('"how much is a website" gets the prices', decide(c, text('How much is a website?'), T0).why, 'info: website');
eq('"marii" gets the prices', decide(c, text('marii'), T0).why, 'info: website');
eq('"I need a chatbot" gets the bot info', decide(c, text('I need a chatbot for my shop'), T0).why, 'info: bot');
eq('"site" inside another word does not count', decide(c, text('I want to visit'), T0).why === 'info: website', false);

// Asking for a person
d = decide(c, text('Can I talk to a person please'), T0);
eq('asking for a person hands over, with one note and an alert', [d.patch.mode, d.replies.length, d.alert], ['human', 1, 'asked for a person']);
eq('button "Talk to a person" hands over', decide(c, { kind: 'button', text: '🙋 Talk to a person', buttonId: 'human' }, T0).patch.mode, 'human');

// Once a person is on it: silence (no auto reply on every message)
c = apply(c, d.patch);
for (const t of ['hello?', 'how much for a website', 'are you there', 'Hi']) {
  const x = decide(c, text(t), T0 + 5 * 60_000);
  eq(`while handed over, "${t}" gets no bot reply`, [x.replies.length, x.alert], [0, 'waiting']);
}
// A team reply keeps the bot quiet for 24 more hours
c = apply(c, teamReplied(T0 + 10 * 60_000));
eq('after the team replies, the customer\'s next message gets no bot reply', decide(c, text('Ok so what do you need from me'), T0 + 20 * 60_000).replies.length, 0);
eq('…still quiet 23 hours later', decide(c, text('hello'), T0 + 10 * 60_000 + 23 * HOUR).replies.length, 0);
eq('25 hours after the last team reply the bot answers again', decide(c, text('how much is a website'), T0 + 10 * 60_000 + 25 * HOUR).why, 'info: website');
eq('typing "menu" brings the bot back at once', decide(c, text('menu'), T0 + HOUR).patch.mode, 'bot');

// Taken over from the inbox without a message: one note, then silence
let h = fresh({ mode: 'human', handover_at: T0, human_until: T0 + 24 * HOUR, ack_sent: 0 });
d = decide(h, text('hi'), T0 + 60_000);
eq('taken over without a team message: one "someone will reply" note', [d.why, d.replies.length], ['ack once', 1]);
h = apply(h, d.patch);
eq('…and nothing on the next message', decide(h, text('hi?'), T0 + 120_000).replies.length, 0);

// Leads from ad links and Click-to-WhatsApp ads
d = decide(fresh(), text("Hi Hovina, I'd like a website"), T0);
eq('ad link: lead, interest website, handed over', [d.patch.lead, d.patch.interest, d.patch.mode, d.alert, d.replies.length], [1, 'website', 'human', 'new lead', 1]);
d = decide(fresh(), text("Hi Hovina, I’d like a WhatsApp bot"), T0);
eq('ad link with a curly apostrophe: interest bot', d.patch.interest, 'bot');
d = decide(fresh(), { kind: 'text', text: 'Hello! Can I get more info on this?', referral: { headline: 'Get your WhatsApp bot', source_type: 'ad' } }, T0);
eq('Facebook ad: lead, source is the ad headline', [d.patch.lead, d.patch.source, d.patch.interest], [1, 'ad: Get your WhatsApp bot', 'bot']);

// Not understood: once a menu, twice a person (no loop)
c = fresh({ welcomed_at: T0 });
d = decide(c, text('asdf qwerty'), T0 + 1000);
eq('first message the bot does not get: a short menu', [d.why, d.replies.length], ['not understood', 1]);
c = apply(c, d.patch);
d = decide(c, text('zxcv blah'), T0 + 2000);
eq('second one: handed to a person instead of the menu again', [d.why, d.patch.mode], ['bot did not understand', 'human']);

// Photos and voice notes go to a person
eq('a photo is handed to a person', decide(fresh({ welcomed_at: T0 }), { kind: 'image', text: '' }, T0).patch.mode, 'human');

// After hours the note says so
const night = Date.UTC(2026, 11, 9, 20, 0); // 22:00 Harare
d = decide(fresh(), text('talk to a person'), night);
eq('after hours: "first thing in the morning"', d.replies[0].type === 'text' && d.replies[0].body.includes('first thing in the morning'), true);

if (fails) { console.log(`\n${fails} failed`); process.exit(1); } else console.log('\nall passed');
