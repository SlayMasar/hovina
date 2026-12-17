// Asks the real Workers AI model a list of curveball messages with the bot's actual prompt and prints what it would say.
// Not part of ship-check (it needs network). Run after any change to the prompt or the plans:
//   NODE_USE_ENV_PROXY=1 node artifacts/bot/eval/run.mjs        (in the Claude cloud environment, no token needed)
// Each line shows [expected intent -> intent it chose] and whether the reply passed the safety filter (prices, links, promises).
// "Expected" is a guess: a different intent is fine when the reply is right; look for wrong prices, invented promises and UNSAFE.
import fs from 'node:fs';
import { parseAi, safeAiReply } from '../src/logic.ts';
import { SYSTEM_PROMPT } from '../src/ai.ts';
const cases = JSON.parse(fs.readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
const ACCOUNT = process.env.CF_ACCOUNT_ID ?? 'abf76b60d274f3dd0049b1bf2ff52765';
const URL_ = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/google/gemma-4-26b-a4b-it`;
async function ask(text) {
  const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'system', content: SYSTEM_PROMPT + "\n\nThe customer's WhatsApp name is Tanya Moyo." }, { role: 'user', content: text }], max_tokens: 300, temperature: 0.4, chat_template_kwargs: { enable_thinking: false } }) });
  const j = await r.json();
  const raw = j.result?.choices?.[0]?.message?.content ?? '';
  const a = parseAi(raw);
  return { intent: a?.intent, reply: a?.reply ?? raw.slice(0, 200), safe: a ? safeAiReply(a.reply) : false };
}
const res = []; let i = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (i < cases.length) { const k = i++; res[k] = await ask(cases[k][0]).catch((e) => ({ reply: String(e), safe: false })); } }));
let ok = 0;
res.forEach((r, k) => { const good = r.intent === cases[k][1] && r.safe; if (good) ok++; console.log(`${good ? '✓' : '✗'} [${cases[k][1]}→${r.intent}${r.safe ? '' : ' UNSAFE/BAD'}] ${cases[k][0]}\n     ${r.reply}`); });
console.log(`\n${ok}/${res.length} matched my guess (a different intent with a right answer is fine)`);
