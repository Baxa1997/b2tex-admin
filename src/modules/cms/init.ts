/**
 * Initial child-table rows of a new record (the prototype's rel[k].init).
 * Seed records already have their rows in data/seed/MR.json; these run when a
 * record is created (or first opened) and has no rows yet.
 */
import { CMS_MODELS, type CmsItem, type CmsKey } from "@/core/store/cms";
import type { Row } from "@/core/store/records";
import { dt } from "@/lib/format";
import { num, str } from "./helpers";

type Init = (x: CmsItem, items: Record<CmsKey, CmsItem[]>) => unknown[][];

/** Keyed by child table (rel) key; rel keys are unique across collections. */
const INIT: Record<string, Init> = {
  mcat: () => [
    ["T-shirts", "Clothing", 3],
    ["Hoodies", "Clothing", 1],
    ["Overstock fabric", "Fabrics", 2],
  ],
  mprod: () => [
    ["Basic T-shirt 180 gsm", "SBW-TS-180", "T-shirts", 2.8, 12000, "Active"],
    ["Polo piqué", "SBW-PL-220", "T-shirts", 5.1, 3400, "Active"],
    ["Long sleeve tee", "SBW-LS-190", "T-shirts", 3.6, 0, "Out of stock"],
    ["Hoodie 320 gsm", "SBW-HD-320", "Hoodies", 7.6, 1800, "Active"],
    ["Single jersey, 2,400 m", "SBW-FB-SJ", "Overstock fabric", 2.1, 2400, "Active"],
    ["Rib 1x1, 600 m", "SBW-FB-RB", "Overstock fabric", 2.6, 600, "Draft"],
  ],
  mord: () => [
    ["SO-8812", "Novatex Sp. z o.o.", "Basic T-shirt × 2,000", 5600, "Paid to escrow", dt(-2)],
    ["SO-8807", "Moda Line", "Hoodie 320 gsm × 400", 3040, "Shipped", dt(-5)],
    ["SO-8790", "Anka Home", "Single jersey × 1,200 m", 2520, "Delivered", dt(-12)],
    ["SO-8815", "Nordic Basics AB", "Polo piqué × 600", 3060, "New", dt(0)],
  ],
  lcont: (x) => [
    ["Head of sales", "Sales", x.phone, x.email, "Telegram"],
    ["Dispatcher", "Operations", str(x.phone).replace(/\d\d$/, "47"), "ops@" + str(x.email).split("@")[1], "WhatsApp"],
  ],
  lroute: () => [
    ["Tashkent → Warsaw", "Truck", "9–11 days", "4,800"],
    ["Tashkent → Istanbul", "Truck", "8–10 days", "4,100"],
  ],
  japp: (x, items) =>
    items.cvs.filter((c) => str(c.pos).split(" ")[0] === str(x.t).split(" ")[0]).map((c) => [c.n, "Applied", dt(-2)]),
  jreq: () => [
    ["Experience on industrial machines", "Yes"],
    ["Readiness for shift work", "No"],
  ],
  cexp: (x) => [["Fergana Valley Garments", x.pos, 2026 - num(x.yrs), "now"]],
  cedu: (x) => [["Tashkent Institute of Textile and Light Industry", "Garment technology", 2026 - num(x.yrs) - 1]],
};

/** Initial rows of each child table of a record, as objects keyed by the table's fields. */
export function initialChildRows(key: CmsKey, x: CmsItem, items: Record<CmsKey, CmsItem[]>): [string, Row[]][] {
  const rel = CMS_MODELS[key].rel || {};
  return Object.entries(rel).map(([t, sch]) => [
    t,
    (INIT[t] ? INIT[t](x, items) : []).map((r) => Object.fromEntries(sch.f.map((F, j) => [F[0], r[j]]))),
  ]);
}
