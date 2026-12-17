// The Meta (WhatsApp) product catalogue of Hovina's plans, as a data feed built from the same plan data the bot sells from.
// Commerce Manager reads this URL on a schedule, so a price changed in logic.ts reaches the catalogue by itself.
// Plans with no price ("Let's talk": Enterprise Bot, Web Application) are left out: a catalogue item needs a price.
import { PLANS, WEB_PLANS, setupFee } from './logic.ts';

const SITE = 'https://hovina.co.zw';
const csv = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const usd = (n: number) => `${n.toFixed(2)} USD`;

export function catalogRows(): string[][] {
  const rows: string[][] = [];
  for (const p of PLANS) {
    const fee = setupFee(p);
    if (fee == null) continue;
    const month = /\+\s*\$(\d+(?:\.\d+)?)\s*\/\s*month/.exec(p.price)?.[1];
    rows.push([p.id, `${p.name} (setup)`, `${p.body} Setup fee, then $${month}/month once your bot is live. We do the whole setup.`, 'in stock', 'new', usd(fee), SITE, `${SITE}/bot-plans/catalog/${p.id}.jpg`, 'Hovina']);
  }
  for (const p of WEB_PLANS) {
    const fee = setupFee(p);
    if (fee == null) continue;
    rows.push([p.id, p.name, `Once-off price, no monthly hosting fees. Includes: ${(p.all ?? p.points).join(', ')}. Free hosting and one month of free support.`, 'in stock', 'new', usd(fee), SITE, `${SITE}/bot-plans/catalog/${p.id}.jpg`, 'Hovina']);
  }
  return rows;
}

export function catalogCsv(): string {
  const head = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand'];
  return [head, ...catalogRows()].map((r) => r.map(csv).join(',')).join('\n') + '\n';
}
