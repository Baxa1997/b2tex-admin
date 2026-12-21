"use client";
/**
 * Per-collection behaviour of the content engine that was code in the
 * prototype (CMS.<key>.sub / bkv / av / badges / meta / stats / acts / tabs).
 * Static metadata (labels, fields, statuses, child table schemas) comes from
 * CMS_MODELS in core/store/cms; status tones are in ./helpers (CMS_TONE).
 */
import type { CmsItem, CmsKey } from "@/core/store/cms";
import { useChildRows, type Row } from "@/core/store/records";
import { toast, useTab } from "@/core/store/ui";
import { Icon, type RecordTab } from "@/ui";
import { cx, fd, sl, usd } from "@/lib/format";
import { ChildTable, REL_SCHEMAS } from "./ChildTable";
import { storefrontDoc } from "./storefront";
import { initials, initials2, num, str } from "./helpers";
import type {
  CmsCtx,
  CvItem,
  LogisticsItem,
  MerchantItem,
  ModelExtras,
  VacancyItem,
} from "./types";

/** Narrows a typed model to the registry type (one cast per collection). */
const define = <T extends CmsItem>(m: ModelExtras<T>) => m as unknown as ModelExtras;

/** A child table as a record tab with its row count (the prototype's relTab). */
const relTab = (x: CmsItem, ctx: CmsCtx, k: string, label?: string): RecordTab => ({
  id: k,
  label: label || REL_SCHEMAS[k]?.t || k,
  content: <ChildTable recordId={x.id} table={k} noHead={!label || label === REL_SCHEMAS[k]?.t} />,
  count: ctx.rows(x.id, k).length,
});

/* ---------- tab contents with their own state ---------- */

/** Merchant → Products & Categories: category chips filter the products table. */
function MerchantProducts({ id }: { id: string }) {
  const [f, setF] = useTab("mcf", "");
  const cats = useChildRows(id, "mcat");
  const pr = useChildRows(id, "mprod");
  return (
    <>
      <div className="card">
        <div className="ch">
          <h3>Filter by category</h3>
        </div>
        <div className="chips">
          {["", ...cats.map((c) => str(c.n))].map((c, i) => (
            <button key={i} type="button" className={cx("chip", f === c && "on")} onClick={() => setF(c)}>
              {c || "All"} <span className="mut">{c ? pr.filter((p) => p.cat === c).length : pr.length}</span>
            </button>
          ))}
        </div>
      </div>
      <ChildTable recordId={id} table="mcat" />
      <ChildTable recordId={id} table="mprod" filter={f ? (r: Row) => r.cat === f : undefined} />
    </>
  );
}

/** Merchant → Storefront iframe: embed code + live preview. */
function MerchantEmbed({ x, products }: { x: MerchantItem; products: Row[] }) {
  return (
    <>
      <div className="card">
        <div className="ch">
          <h3>Embed code</h3>
          <button className="btn s" type="button" onClick={() => toast("Embed code copied")}>
            Copy
          </button>
        </div>
        <pre className="code" data-noi18n>
          {`<iframe src="https://stock.b2tex.uz/embed/${sl(x.id)}?lang=en" width="100%" height="720" loading="lazy" title="${x.n} on StockPlace"></iframe>`}
        </pre>
        <p className="sm mut" style={{ marginTop: 8 }}>
          The merchant’s StockPlace storefront is shown inside B2Tex through this iframe. Products, stock and orders sync from the merchant’s dashboard.
        </p>
      </div>
      <div className="card p0">
        <iframe className="spframe" title="Storefront preview" srcDoc={storefrontDoc(x.n, products)} />
      </div>
    </>
  );
}

/* ---------- collections ---------- */

export const CMS_EXTRAS: Record<CmsKey, ModelExtras> = {
  merch: define<MerchantItem>({
    sub: (x) => x.fac + " · " + x.plan,
    bkv: (x) => [
      ["Products", x.prod],
      ["Orders, 30 d", x.ord],
    ],
    av: (x) => initials2(x.n),
    meta: (x) => [
      ["factory", x.fac],
      ["event", `Connected ${fd(x.d0)}`],
      ["route", `Last sync ${fd(x.d)}`],
    ],
    stats: (x, ctx) => [
      ["Products", ctx.rows(x.id, "mprod").length],
      ["Categories", ctx.rows(x.id, "mcat").length],
      ["Orders", ctx.rows(x.id, "mord").length],
      ["GMV, 30 days", usd(num(x.gmv))],
      ["Plan", x.plan],
      ["Escrow fee", "1%"],
    ],
    acts: (x) => (
      <button className="btn" type="button" onClick={() => toast(`Catalog sync started for ${x.n}`)}>
        <Icon name="route" /> Sync now
      </button>
    ),
    tabs: (x, ctx) => [
      { id: "prod", label: "Products & Categories", content: <MerchantProducts id={x.id} />, count: ctx.rows(x.id, "mprod").length },
      relTab(x, ctx, "mord"),
      { id: "embed", label: "Storefront iframe", content: <MerchantEmbed x={x} products={ctx.rows(x.id, "mprod")} /> },
    ],
  }),

  logi: define<LogisticsItem>({
    sub: (x) => x.type + " · " + x.routes,
    bkv: (x) => [
      ["Transport", x.modes],
      ["Phone", x.phone],
    ],
    meta: (x) => [
      ["truck", x.modes],
      ["route", x.routes],
      ["phone", x.phone],
    ],
    stats: (x, ctx) => [
      ["Type", x.type],
      ["Office", x.city],
      ["Contacts", ctx.rows(x.id, "lcont").length],
      ["Routes", ctx.rows(x.id, "lroute").length],
    ],
    acts: (x) => (
      <a className="btn" href={"tel:" + str(x.phone).replace(/\s/g, "")}>
        <Icon name="phone" /> Call
      </a>
    ),
    tabs: (x, ctx) => [relTab(x, ctx, "lcont"), relTab(x, ctx, "lroute")],
  }),

  hunt: define<VacancyItem>({
    sub: (x) => x.co + " · " + x.city,
    bkv: (x, ctx) => [
      ["Salary", x.sal],
      ["Applicants", ctx.rows(x.id, "japp").length || 0],
    ],
    meta: (x) => [
      ["factory", x.co],
      ["map", x.city],
      ["event", `Closes ${fd(x.until)}`],
    ],
    stats: (x, ctx) => [
      ["Employment", x.type],
      ["Salary", x.sal],
      ["Experience", x.exp],
      ["Applicants", ctx.rows(x.id, "japp").length],
    ],
    tabs: (x, ctx) => [relTab(x, ctx, "japp"), relTab(x, ctx, "jreq")],
  }),

  cvs: define<CvItem>({
    sub: (x) => x.pos + " · " + x.city,
    bkv: (x) => [
      ["Experience", `${x.yrs} years`],
      ["Salary", x.sal],
    ],
    av: (x) => initials(x.n),
    meta: (x) => [
      ["user", x.pos],
      ["map", x.city],
      ["event", `Updated ${fd(x.d)}`],
    ],
    stats: (x, ctx) => [
      ["Experience", `${x.yrs} years`],
      ["Expected salary", x.sal],
      ["Applications", ctx.items.hunt.filter((v) => ctx.rows(v.id, "japp").some((a) => a.n === x.n)).length],
    ],
    tabs: (x, ctx) => [relTab(x, ctx, "cexp"), relTab(x, ctx, "cedu")],
  }),
};
