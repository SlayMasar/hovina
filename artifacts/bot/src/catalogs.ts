// /Ctrl/catalog: manage WhatsApp product catalogues (Hovina's own, and each connected client's) through the
// Meta Graph API: list catalogues, create one and link it to the WhatsApp account, add and remove products.
// Uses WHATSAPP_TOKEN for Hovina's business and the client's own token (wa_connections) for theirs.
import type { Env } from './types.ts';
import { openToken } from './connect.ts';
import { esc } from './layout.ts';

const G = 'https://graph.facebook.com/v21.0';
export const HOVINA_BUSINESS = '2556357591426402';
export const HOVINA_WABA = '3219270711605110';

export interface CatSource { key: string; label: string; business: string; waba: string; token: string }
export interface Product { id: string; name: string; price?: string; image_url?: string; retailer_id?: string; availability?: string; description?: string }

export async function gapi(token: string, path: string, method = 'GET', body?: Record<string, unknown>): Promise<{ ok: boolean; data: any; error?: string }> {
  try {
    const r = await fetch(`${G}/${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data: any = await r.json().catch(() => ({}));
    return r.ok && !data?.error ? { ok: true, data } : { ok: false, data, error: String(data?.error?.error_user_msg || data?.error?.message || `HTTP ${r.status}`) };
  } catch (e) {
    return { ok: false, data: {}, error: String(e) };
  }
}

/** Hovina itself plus every connected client that has a business id. */
export async function catSources(env: Env): Promise<CatSource[]> {
  const out: CatSource[] = env.WHATSAPP_TOKEN ? [{ key: 'hovina', label: 'Hovina', business: HOVINA_BUSINESS, waba: HOVINA_WABA, token: env.WHATSAPP_TOKEN }] : [];
  const rows = (await env.DB.prepare("SELECT waba_id, business_id, verified_name, display_number, token FROM wa_connections WHERE business_id IS NOT NULL AND status = 'connected' ORDER BY created_at DESC")
    .all<{ waba_id: string; business_id: string; verified_name: string | null; display_number: string | null; token: string }>()).results ?? [];
  for (const r of rows) {
    try { out.push({ key: r.waba_id, label: r.verified_name || r.display_number || r.waba_id, business: r.business_id, waba: r.waba_id, token: await openToken(env, r.token) }); } catch { /* an unreadable token is skipped */ }
  }
  return out;
}

/** "12.50" → 1250 (cents); null when it is not a price. */
export function cents(s: string): number | null {
  const m = /^\s*\$?\s*(\d{1,7})(?:[.,](\d{1,2}))?\s*$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0')) : null;
}

export function productBody(f: { name: string; price: number; image_url: string; description: string; link: string }, now = Date.now()): Record<string, unknown> {
  const slug = f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
  return {
    retailer_id: `${slug}-${now.toString(36)}`, name: f.name.slice(0, 150), description: (f.description || f.name).slice(0, 5000),
    price: f.price, currency: 'USD', image_url: f.image_url, url: f.link || 'https://hovina.co.zw', availability: 'in stock', condition: 'new', brand: 'Hovina client',
  };
}

export function catalogBody(o: { sources: CatSource[]; src: CatSource | undefined; catalogs: { id: string; name: string; product_count?: number }[]; cat?: string; products: Product[]; error?: string }): string {
  const pick = o.sources.map((s) => `<option value="${esc(s.key)}"${s.key === o.src?.key ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
  const cats = o.catalogs.map((c) => `<a class="btn ${c.id === o.cat ? '' : 'ghost'}" style="margin:0 8px 8px 0" href="/Ctrl/catalog?src=${esc(o.src?.key)}&cat=${esc(c.id)}">${esc(c.name)}${c.product_count != null ? ` · ${c.product_count}` : ''}</a>`).join('');
  const hid = `<input type="hidden" name="src" value="${esc(o.src?.key)}"><input type="hidden" name="cat" value="${esc(o.cat)}">`;
  const items = o.products.map((p) => `<tr><td style="width:64px">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:10px">` : ''}</td>
<td><b>${esc(p.name)}</b><br><small style="color:var(--mute)">${esc(p.retailer_id ?? '')}</small></td><td>${esc(p.price ?? '')}</td>
<td><form method="post" action="/Ctrl/catalog/delete" data-confirm="Remove ${esc(p.name)} from the catalogue?">${hid}<input type="hidden" name="id" value="${esc(p.id)}"><button class="btn ghost" type="submit">Remove</button></form></td></tr>`).join('');
  return `${o.error ? `<div class="card" style="margin-bottom:16px;border-color:var(--red)"><b style="color:var(--red)">Meta said:</b> ${esc(o.error)}</div>` : ''}
<div class="card" style="margin-bottom:16px"><h2>Whose catalogue</h2><p class="sub">Hovina's own, or a client who connected their WhatsApp.</p>
<form method="get" action="/Ctrl/catalog"><label class="f"><select name="src" onchange="this.form.submit()" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)">${pick}</select></label></form>
${cats || '<p class="empty">No catalogue yet.</p>'}
<form method="post" action="/Ctrl/catalog/create" style="margin-top:10px">${hid}<label class="f"><span>New catalogue</span><input name="name" required placeholder="e.g. Shop products" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)"><small>Created in their Meta business. It shows on WhatsApp if their number has no catalogue yet (one per number).</small></label><button class="btn ghost" type="submit">Create catalogue</button></form></div>
${o.cat ? `<div class="card" style="margin-bottom:16px"><h2>Add a product</h2><form method="post" action="/Ctrl/catalog/add">${hid}
<label class="f"><span>Name</span><input name="name" required maxlength="150" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)"></label>
<label class="f"><span>Price (USD)</span><input name="price" required inputmode="decimal" placeholder="15.00" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)"></label>
<label class="f"><span>Photo link</span><input name="image_url" required type="url" placeholder="https://…jpg" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)"><small>A public link to the photo (JPG or PNG).</small></label>
<label class="f"><span>Description</span><textarea name="description" rows="3" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)"></textarea></label>
<label class="f"><span>Link (optional)</span><input name="link" type="url" placeholder="https://…" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line)"></label>
<button class="btn" type="submit">Add to catalogue</button></form></div>
<div class="card"><h2>Products</h2>${items ? `<div class="tscroll"><table class="tbl"><tbody>${items}</tbody></table></div>` : '<p class="empty">No products yet.</p>'}</div>` : ''}`;
}
