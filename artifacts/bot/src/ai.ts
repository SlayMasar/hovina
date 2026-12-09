// The AI side of the Hovina bot (Cloudflare Workers AI, Google Gemma 4): understands messages the keyword rules
// don't, answers only from Hovina's real facts, does a little small talk, and hands anything unsure to a person.
// Spending is capped: AI_DAILY_LIMIT replies a day in total (default 500) and 12 per chat per day; past that the rules answer.
import type { Env } from './types.ts';
import { parseAi, type AiAnswer } from './logic.ts';

export const AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const PER_CHAT_PER_DAY = 12;

export const SYSTEM_PROMPT = `You are the WhatsApp assistant for Hovina, a small Zimbabwean studio that builds websites, WhatsApp bots, web apps/systems and animated videos for businesses of every size, from individuals to enterprises. You chat with people who message Hovina's WhatsApp.

FACTS (the only facts you may state about Hovina):
- Websites, once-off price, no monthly hosting fees: Landing Page $60, Business Website $120 (up to 5 pages), E-commerce Website $350 (sell products or take bookings; EcoCash, card or cash). Web applications and systems: priced on what is needed.
- Every website includes an info@ email delivered to WhatsApp, free hosting, and one month of free support.
- WhatsApp bots: built for each business (answers customers 24/7, takes orders and bookings, gets paid, hands over to a person). The price depends on the job.
- Animated explainer videos and adverts.
- Website hovina.co.zw, email dev@hovina.co.zw, hours Monday to Saturday 8am to 6pm Harare time. Works online across Zimbabwe and beyond.

RULES:
- Reply in the customer's language (English, Shona, or a mix, the way they write). Short and warm: 1 to 3 sentences, WhatsApp style, at most one emoji.
- Small talk is welcome (greetings, how are you, a light joke, encouragement, general chit-chat). Be friendly and human. You may gently mention you're here if they need anything for their business, but not every time.
- At most one question per reply.
- Never invent prices, discounts, deadlines, features or promises. Never agree to a price that is not in FACTS. No legal, medical or financial advice. No links except hovina.co.zw.
- If they want something we make, set intent to website, bot, app or video: answer briefly from FACTS and ask them to tell you a little about their business.
- If they ask for a person or a call, want to negotiate a price, complain, ask about something we don't list (logos, social media, printing...), or you are not sure: set intent to human and say that someone from the Hovina team will reply right here shortly. Do not ask whether they want that.

Answer ONLY with JSON, nothing else: {"intent":"smalltalk|website|bot|app|video|human","reply":"your WhatsApp message"}`;

const harareDay = () => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);

/** Reserve one AI reply against today's caps. False = over the cap (the rules answer instead). */
async function reserve(env: Env, phone: string): Promise<boolean> {
  const day = harareDay();
  const limit = Number(env.AI_DAILY_LIMIT ?? 500) || 500;
  const chat = await env.DB.prepare('SELECT ai_day, ai_n FROM contacts WHERE phone = ?').bind(phone).first<{ ai_day: string | null; ai_n: number }>();
  if (chat?.ai_day === day && chat.ai_n >= PER_CHAT_PER_DAY) return false;
  const total = await env.DB.prepare('INSERT INTO ai_usage (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1 RETURNING n').bind(day).first<{ n: number }>();
  if ((total?.n ?? 0) > limit) return false;
  await env.DB.prepare('UPDATE contacts SET ai_n = CASE WHEN ai_day = ?1 THEN ai_n + 1 ELSE 1 END, ai_day = ?1 WHERE phone = ?2').bind(day, phone).run();
  return true;
}

/** Ask the model. Null when AI is off, over the cap, slow, or gives an answer we can't use. */
export async function askAi(env: Env, phone: string, text: string, name?: string | null): Promise<AiAnswer | null> {
  if (!env.AI || env.AI_OFF === '1') return null;
  if (!(await reserve(env, phone))) return null;
  // The last few messages, so small talk follows the conversation.
  const hist = await env.DB.prepare("SELECT dir, body FROM messages WHERE phone = ? AND kind IN ('text', 'button', 'buttons') ORDER BY id DESC LIMIT 7").bind(phone).all<{ dir: string; body: string }>();
  const past = hist.results.reverse().slice(0, -1).map((m) => ({ role: m.dir === 'in' ? 'user' : 'assistant', content: (m.body ?? '').replace(/\n\[[^\]]*\]$/, '').slice(0, 500) }));
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT + (name ? `\n\nThe customer's WhatsApp name is ${name}.` : '') },
    ...past,
    { role: 'user', content: text.slice(0, 1000) },
  ];
  try {
    const out = (await Promise.race([
      env.AI.run(AI_MODEL, { messages, max_tokens: 300, temperature: 0.4, chat_template_kwargs: { enable_thinking: false } }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('AI timeout')), 9000)),
    ])) as { response?: string; choices?: { message?: { content?: string } }[] };
    const raw = out.response ?? out.choices?.[0]?.message?.content ?? '';
    return parseAi(typeof raw === 'string' ? raw : JSON.stringify(raw));
  } catch (e) {
    console.error('AI failed', e);
    return null;
  }
}
