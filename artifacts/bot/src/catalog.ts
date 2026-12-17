// The Meta (WhatsApp) product catalogue of Hovina's plans, as a data feed built from the same plan data the bot sells from.
// Commerce Manager reads this URL on a schedule, so a price changed in logic.ts reaches the catalogue by itself.
// Plans with no price ("Let's talk": Enterprise Bot, Web Application) are listed with the price column left empty and
// a "message us for a quote" description. Meta's WhatsApp catalogue lists services as an item type, but its docs do not
// say whether an item may have no price; if Meta rejects those two rows, only they fail (the other six still load).
import { PLANS, WEB_PLANS, setupFee } from './logic.ts';

const SITE = 'https://hovina.co.zw';
const csv = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const usd = (n: number) => `${n.toFixed(2)} USD`;

export function catalogRows(): string[][] {
  const rows: string[][] = [];
  const quote = 'Priced on what you need, so message us for a quote.';
  for (const p of PLANS) {
    const fee = setupFee(p);
    const month = /\+\s*\$(\d+(?:\.\d+)?)\s*\/\s*month/.exec(p.price)?.[1];
    const desc = fee == null ? `${p.body} ${quote}` : `${p.body} Setup fee, then $${month}/month once your bot is live. We do the whole setup.`;
    rows.push([p.id, fee == null ? p.name : `${p.name} (setup)`, desc, 'in stock', 'new', fee == null ? '' : usd(fee), SITE, `${SITE}/bot-plans/catalog/${p.id}.jpg`, 'Hovina']);
  }
  for (const p of WEB_PLANS) {
    const fee = setupFee(p);
    const inc = `Includes: ${(p.all ?? p.points).join(', ')}.`;
    const desc = fee == null ? `${inc} ${quote}` : `Once-off price, no monthly hosting fees. ${inc} Free hosting and one month of free support.`;
    rows.push([p.id, p.name, desc, 'in stock', 'new', fee == null ? '' : usd(fee), SITE, `${SITE}/bot-plans/catalog/${p.id}.jpg`, 'Hovina']);
  }
  return rows;
}

export function catalogCsv(): string {
  const head = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand'];
  return [head, ...catalogRows()].map((r) => r.map(csv).join(',')).join('\n') + '\n';
}
