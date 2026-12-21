/**
 * StockPlace storefront preview shown in an iframe (the prototype's spDoc):
 * a small standalone HTML document with the merchant's products.
 */
import type { Row } from "@/core/store/records";
import { fmt } from "@/lib/format";
import { esc, num } from "./helpers";

const CSS =
  "body{margin:0;font:14px/1.4 Inter,system-ui,sans-serif;background:#f4faf8;color:#012624}header{display:flex;align-items:center;gap:10px;padding:14px 18px;background:#012624;color:#CBFFFC}header b{font-size:16px}header span{margin-left:auto;font-size:12px;opacity:.8}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;padding:16px}.p{background:#fff;border:1px solid #d6ebe5;border-radius:12px;overflow:hidden}.ph{height:96px;background:linear-gradient(135deg,#86DFCC,#33C6CF)}.t{padding:10px}.t b{display:block}.pr{margin-top:6px;font-weight:700}.so{color:#b33}";

/** Storefront HTML for an iframe srcdoc: merchant name + product cards. */
export function storefrontDoc(name: string, products: Row[]) {
  const cards = products
    .map(
      (p) =>
        `<div class="p"><div class="ph"></div><div class="t"><b>${esc(p.n)}</b><span>${esc(p.cat)}</span><div class="pr">$${esc(p.price)}${
          num(p.stock) ? ` · ${fmt(num(p.stock))} in stock` : " · <span class=so>out of stock</span>"
        }</div></div></div>`
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body><header><b>${esc(
    name
  )}</b> · StockPlace<span>Escrow protected · 1% fee</span></header><div class="g">${cards}</div></body></html>`;
}
