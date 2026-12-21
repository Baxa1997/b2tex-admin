"use client";
/**
 * Admin → StockPlace (the prototype's last V.astock): KPIs, tabs Merchants
 * (CMS "merch" list) / Embedded StockPlace (iframe preview) / How it works.
 * Like every admin page that shows a list, the subtitle is hidden on the
 * Merchants tab (prototype render rule).
 */
import { useCms } from "@/core/store/cms";
import { useChildRows } from "@/core/store/records";
import { useTab } from "@/core/store/ui";
import { useRoute } from "@/core/route";
import { Page, Pill, Tabs } from "@/ui";
import { usd } from "@/lib/format";
import { CmsList, CmsNewButton } from "./CmsList";
import { CmsDetail } from "./CmsRecordPage";
import { StatTiles } from "./StatTiles";
import { storefrontDoc } from "./storefront";
import { num } from "./helpers";

const STEPS: [string, string, string][] = [
  ["1", "Sign up", "The factory opens StockPlace from its B2Tex cabinet; the account is created with the same phone number."],
  ["2", "Connect the store", "The merchant links its catalogue or warehouse system with an API key, or adds products by hand."],
  ["3", "Sync", "Products, categories, stock and orders load into StockPlace and appear here automatically."],
  ["4", "Sell with escrow", "Buyers pay into escrow; the 1% fee is charged when the buyer confirms delivery."],
];

export default function AdminStockPlace() {
  const { rest } = useRoute();
  if (rest[0]) return <CmsDetail keys={["merch"]} id={rest[0]} />;
  return <StockPlaceOverview />;
}

function StockPlaceOverview() {
  const [t, setT] = useTab("astock", "list", ["list", "frame", "how"]);
  const sp = useCms((s) => s.items.merch);
  return (
    <Page
      title="StockPlace"
      sub={
        t === "list"
          ? undefined
          : "StockPlace runs as a connected service shown inside B2Tex through an iframe. Merchants connect their store once; products, categories and orders sync automatically."
      }
      actions={<CmsNewButton cmsKey="merch" label="Connect merchant" />}
    >
      <StatTiles
        items={[
          ["Connected merchants", sp.filter((m) => m.st === "Connected").length],
          ["Products", sp.reduce((a, m) => a + num(m.prod), 0)],
          ["Orders, 30 days", sp.reduce((a, m) => a + num(m.ord), 0)],
          ["GMV, 30 days", usd(sp.reduce((a, m) => a + num(m.gmv), 0))],
        ]}
      />
      <Tabs
        value={t}
        onChange={setT}
        tabs={[
          { id: "list", label: `Merchants (${sp.length})` },
          { id: "frame", label: "Embedded StockPlace" },
          { id: "how", label: "How it works" },
        ]}
      />
      {t === "list" ? <CmsList cmsKey="merch" /> : t === "frame" ? <EmbeddedStockPlace /> : <HowItWorks />}
    </Page>
  );
}

/** The whole StockPlace marketplace inside B2Tex (preview shows the first merchant's products). */
function EmbeddedStockPlace() {
  const products = useChildRows("MR-101", "mprod");
  return (
    <>
      <div className="card">
        <div className="ch">
          <h3>StockPlace inside B2Tex</h3>
          <Pill tone="ok">Connected</Pill>
        </div>
        <pre className="code" data-noi18n>
          {`<iframe src="https://stock.b2tex.uz/embed/marketplace?lang=en&theme=b2tex" width="100%" height="720"></iframe>`}
        </pre>
      </div>
      <div className="card p0" style={{ marginTop: 16 }}>
        <iframe className="spframe" title="StockPlace preview" srcDoc={storefrontDoc("All merchants", products)} />
      </div>
    </>
  );
}

function HowItWorks() {
  return (
    <div className="g g4">
      {STEPS.map((s) => (
        <div key={s[0]} className="card">
          <span className="ieca">{s[0]}</span>
          <h3 style={{ margin: "10px 0 6px" }}>{s[1]}</h3>
          <p className="sm mut">{s[2]}</p>
        </div>
      ))}
    </div>
  );
}
