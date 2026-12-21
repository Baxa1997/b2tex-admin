"use client";
/**
 * Buyer · Stock Place showroom (/buyer/stock): shelf by category, offers from
 * verified factories, purchase requests through escrow and "My Stock Place
 * orders". Ported from the prototype's V.showroom with the L.border list config.
 */
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Role } from "@/data/types";
import { DetailPage, DocsCard, Icon, Kv, ListView, ModalFrame, Page, TierBadge, type ListConfig } from "@/ui";
import { DIRECTION_ICON_PATHS } from "@/ui/icons";
import { sameId, useRoute } from "@/core/route";
import { navLabel } from "@/core/nav";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { FACTORIES, REG } from "@/data/reference";
import type { Factory } from "@/data/types";
import { cx, fmt, usd } from "@/lib/format";
import { ESC, SHOW, escTone, useStock } from "./store";
import type { EscrowDeal } from "./types";
import { DealChat, EscrowCard, StagePill } from "./parts";

const CATS = Object.keys(SHOW);
/** Factories that may sell on Stock Place (verified or audited). */
const SELLERS = FACTORIES.filter((f) => f.tier !== "gr");

/** Sample offer terms of the i-th factory on the shelf (as in the prototype). */
const offerPrice = (i: number) => 3.1 + i * 0.35;

function PurchaseDialog({ f, product, price }: { f: Factory; product: string; price: number }) {
  const requestPurchase = useStock((s) => s.requestPurchase);
  const [qty, setQty] = useState("500");
  const [addr, setAddr] = useState("");
  const qtyRef = useRef<HTMLInputElement>(null);

  const send = () => {
    const q = Math.round(Number(qty));
    if (!(q > 0)) {
      qtyRef.current?.focus();
      return;
    }
    requestPurchase({ item: `${product}, ${fmt(q)} units`, f: f.name, amt: Math.round(q * price), qty: q, addr: addr.trim() });
    closeModal();
    toast("Purchase request sent · chat opens when the factory accepts");
  };

  return (
    <ModalFrame
      title="Purchase request"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={send}>
            Send request
          </button>
        </>
      }
    >
      <p className="mut">{f.name}</p>
      <div className="form" style={{ marginTop: 12 }}>
        <div className="fld">
          <label htmlFor="pq">Quantity</label>
          <input ref={qtyRef} className="in" id="pq" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="pa">Delivery address</label>
          <input className="in" id="pa" placeholder="City, warehouse" value={addr} onChange={(e) => setAddr(e.target.value)} />
        </div>
      </div>
      <div className="note i" style={{ marginTop: 14 }}>
        You pay into escrow, not to the factory. The money is released, minus the 1% fee, after you upload the signed acceptance act and photos and a moderator checks them. If you agree to work directly, B2Tex does not protect the payment.
      </div>
    </ModalFrame>
  );
}

function AcceptDialog({ id }: { id: string }) {
  const confirmReceipt = useStock((s) => s.confirmReceipt);
  const send = () => {
    confirmReceipt(id);
    closeModal();
    toast("Documents sent · a moderator will release the payment");
  };
  return (
    <ModalFrame
      title="Confirm receipt"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={send}>
            Send to moderator
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="aact">
            Signed acceptance act <em>*</em>
          </label>
          <input className="in" id="aact" type="file" />
        </div>
        <div className="fld w">
          <label htmlFor="aph">
            Photos of the received goods <em>*</em>
          </label>
          <input className="in" id="aph" type="file" multiple />
        </div>
      </div>
    </ModalFrame>
  );
}

function ordersConfig(items: EscrowDeal[], role: Role): ListConfig<EscrowDeal> {
  return {
    key: "border",
    head: "My Stock Place orders",
    dateLabel: "Delivery due",
    items,
    title: (x) => x.item,
    sub: (x) => `${x.id} · ${x.f}`,
    status: (x) => <StagePill x={x} />,
    tone: (x) => escTone(x.st),
    group: (x) => ESC[x.st],
    groups: ESC,
    cols: [
      { label: "Order", render: (x) => <b>{x.id}</b> },
      { label: "Item", render: (x) => x.item, hideInDetail: true },
      { label: "Factory", render: (x) => x.f },
      { label: "Amount", render: (x) => usd(x.amt), className: "r num" },
      { label: "Fee 1%", render: (x) => usd(x.amt * 0.01), className: "r num" },
      { label: "Escrow stage", render: (x) => <StagePill x={x} /> },
    ],
    detail: {
      top: (x) => (
        <EscrowCard x={x}>
          Your money is held by the escrow agent, not the factory. If you agree to work directly, B2Tex does not protect the payment.
        </EscrowCard>
      ),
      extra: (x) => (
        <DocsCard
          title="Documents"
          rows={[
            ["Shipping documents", "Factory", x.st >= 2 ? "Uploaded" : "Waiting", x.st >= 2 ? "ok" : "nt"],
            ["Signed acceptance act and photos", "You", x.st >= 3 ? "Uploaded" : "Needed", x.st >= 3 ? "ok" : "wa"],
          ]}
        />
      ),
      side: (x) => <DealChat x={x} role={role} />,
      actions: (x) =>
        x.st === 2 ? (
          <button className="btn m" type="button" onClick={() => openModal(<AcceptDialog id={x.id} />)}>
            Upload acceptance act
          </button>
        ) : null,
    },
  };
}

function Showroom() {
  const [cat, setCatTab] = useTab("show-cat", CATS[0], CATS);
  const [prodTab, setProdTab] = useTab("show-prod", "0");
  const snap = useRef<HTMLDivElement>(null);
  const c = SHOW[cat];
  const prod = Math.min(Math.max(0, Number(prodTab) || 0), c[1].length - 1);
  const p = c[1][prod];
  const off = SELLERS.slice((prod * 2) % 6, ((prod * 2) % 6) + 4);

  const pickCat = (k: string) => {
    setCatTab(k);
    setProdTab("0");
  };
  const pickProd = (i: number) => setProdTab(String(i));
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pickProd(i);
    }
  };
  const scroll = (d: number) => {
    const s = snap.current;
    s?.scrollBy({ left: d * s.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <>
      <div className="chips" style={{ marginBottom: 14 }}>
        {CATS.map((k) => (
          <button key={k} type="button" className={cx("chip", cat === k && "on")} onClick={() => pickCat(k)}>
            {SHOW[k][0]}
          </button>
        ))}
      </div>
      <div className="card show">
        <svg viewBox="0 0 800 300" role="group" aria-label="Showroom shelf">
          <defs>
            <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0b3a39" />
              <stop offset="1" stopColor="#05302E" />
            </linearGradient>
          </defs>
          <rect width="800" height="300" rx="14" fill="url(#wall)" />
          <rect y="236" width="800" height="64" fill="#012624" />
          <path d="M0 236h800" stroke="#86DFCC" strokeOpacity=".3" />
          {c[1].map((x, i) => (
            <g
              key={i}
              className={cx("prod", i === prod && "on")}
              transform={`translate(${40 + i * 190} 40)`}
              tabIndex={0}
              role="button"
              aria-label={x[1]}
              onClick={() => pickProd(i)}
              onKeyDown={(e) => onKey(e, i)}
            >
              <ellipse cx="80" cy="200" rx="70" ry="10" fill="#000" opacity=".3" />
              <rect className="plate" x="10" y="0" width="140" height="190" rx="14" fill="#0e4744" stroke="#86DFCC" strokeOpacity=".35" strokeWidth="1.5" />
              <g
                transform="translate(40 34) scale(3.3)"
                fill="none"
                stroke={i === prod ? "#CBFFFC" : "#86DFCC"}
                strokeWidth="1.1"
                strokeLinejoin="round"
                strokeLinecap="round"
                dangerouslySetInnerHTML={{ __html: DIRECTION_ICON_PATHS[x[0]] }}
              />
              <text x="80" y="172" textAnchor="middle" fill="#EDF7F5" fontWeight="700" fontSize="15" style={{ fontFamily: "var(--font-inter)" }}>
                {x[1]}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div className="ch" style={{ marginTop: 18 }}>
        <h3>{`${p[1]} · ${off.length} offers`}</h3>
        <div className="acts">
          <button className="btn s" type="button" aria-label="Previous" onClick={() => scroll(-1)}>
            ←
          </button>
          <button className="btn s" type="button" aria-label="Next" onClick={() => scroll(1)}>
            →
          </button>
        </div>
      </div>
      <div className="snap" ref={snap}>
        {off.map((f, i) => (
          <div key={f.id} className="card fc">
            <div className="photo">
              <Icon name="image" className="" />
            </div>
            <div className="hd">
              <b>{f.name}</b>
              <TierBadge tier={f.tier} />
            </div>
            <Kv
              rows={[
                ["Price", `$${offerPrice(i).toFixed(2)} / unit`],
                ["Min. order", `${fmt(300 + i * 200)} units`],
                ["In stock", `${fmt(2000 + i * 900)} units`],
                ["Region", REG[f.reg][0]],
              ]}
            />
            <button className="btn m s" type="button" onClick={() => openModal(<PurchaseDialog f={f} product={p[1]} price={offerPrice(i)} />)}>
              Request purchase
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

export default function BuyerStock() {
  const { role, view, rest } = useRoute();
  const deals = useStock((s) => s.deals);
  const mine = useMemo(() => deals.filter((x) => x.own), [deals]);
  const cfg = useMemo(() => ordersConfig(mine, role), [mine, role]);

  const id = rest[0];
  if (id) {
    const found = mine.some((x) => sameId(id, x.id));
    return <DetailPage config={cfg} id={id} backLabel={found ? undefined : navLabel(role, view)} />;
  }

  return (
    <Page
      title="Stock Place showroom"
      sub="Overstock and seconds from verified factories at special prices. Pick a product on the shelf, then swipe through the factories offering it. Payment goes through escrow."
    >
      <Showroom />
      <div style={{ height: 22 }}></div>
      <ListView config={cfg} />
    </Page>
  );
}
