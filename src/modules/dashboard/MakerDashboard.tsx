"use client";
/**
 * Manufacturer dashboard (/maker/dashboard).
 *
 * Everything on it is the factory's own data: its open tenders, buyer
 * requests and orders (the same lists their screens show), and a summary
 * counted on the server: how many buyer companies opened its passport, its
 * trust rating, certificates and what is on moderation.
 *
 * Data: GET /api/tenders, /api/requests, /api/orders, /api/dashboard, and
 * /api/exhibitions for the next exhibitions of the calendar. A
 * factory on basic registration gets no tenders, requests or orders: those
 * sections are closed, and the answer says so.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, Kpi, Loading, Page, Pill, SimpleTable, TierBadge, type SimpleColumn } from "@/ui";
import { useRoute } from "@/core/route";
import { useOrg, useSession } from "@/core/store/session";
import { STAGE_LABEL } from "@/data/backend";
import { CERTIFICATE_STATE } from "@/data/certificates";
import type { MakerSummary } from "@/data/dashboard";
import type { ExhibitionList } from "@/data/exhibitions";
import type { OrderList } from "@/data/orders";
import { TIER_OF_STATUS } from "@/data/reference";
import type { MakerStatus } from "@/data/types";
import { fd } from "@/lib/format";
import { OrderMini } from "@/modules/tracking/OrderMini";
import { STATUS_FOR, type RequestList, type TradeRequest } from "@/data/requests";
import type { TenderList } from "@/data/tenders";
import { messageOf, useApi } from "@/core/api";
import { useBalance } from "@/core/tokens";
import { ExhibitionLine, Line, nextExhibitions, totalValue } from "./parts";

const PASSPORT: Record<MakerStatus, string> = { basic: "grey", verified: "turquoise", audited: "emerald" };

const REQ_COLS: SimpleColumn<TradeRequest>[] = [
  { label: "Buyer", render: (x) => <bdi data-noi18n>{[x.buyer.name, x.buyer.country].filter(Boolean).join(", ")}</bdi> },
  { label: "Product", render: (x) => <bdi data-noi18n>{x.product}</bdi> },
  { label: "Quantity", render: (x) => x.quantity, className: "num" },
  { label: "Incoterms", render: (x) => x.incoterms || "—" },
  { label: "Received", render: (x) => fd(x.createdAt.slice(0, 10)), className: "num" },
  { label: "Status", render: (x) => <Pill tone={STATUS_FOR.maker[x.status][1]}>{STATUS_FOR.maker[x.status][0]}</Pill> },
];

/** What is on moderation, what to apply for, the certificates and the tokens. */
function PassportLines({ s, tokens }: { s?: MakerSummary; tokens: number | null }) {
  const { link } = useRoute();
  if (!s) return <Loading kind="block" />;
  const c = s.certificates;
  return (
    <div className="list">
      <Line icon="shield" href={link("audit")} title="Trust rating" sub={s.rating == null ? "Not counted yet. Fill in your audit values." : `${s.rating} / 100`} />
      {s.request ? (
        <Line icon="doc" href={link("audit")} title={s.request.ask === "audit" ? "Audit request" : "Verification request"} sub={STAGE_LABEL[s.request.stage]} />
      ) : s.canApplyFor.includes("verification") ? (
        <Line icon="doc" href={link("profile")} title="Apply for verification" sub="Verified factories are listed for buyers and can answer tenders." />
      ) : s.canApplyFor.includes("audit") ? (
        <Line icon="doc" href={link("profile")} title="Apply for the audit" sub="Audited factories come first in the catalog." />
      ) : null}
      {s.change === "sent" ? (
        <Line icon="edit" href={link("profile")} title="Passport changes are on moderation" sub="They are published once a moderator approves them." />
      ) : s.change === "returned" ? (
        <Line icon="edit" href={link("profile")} title="Passport changes were returned" sub="Correct them and send them again." />
      ) : s.change === "draft" ? (
        <Line icon="edit" href={link("profile")} title="Passport changes are not sent yet" sub="Send them to moderation to publish them." />
      ) : null}
      {c.attention === 1 && c.first ? (
        <Line
          icon="cert"
          href={link("certificates")}
          title={
            <>
              <bdi data-noi18n>{c.first.name}</bdi>
              {" · "}
              {CERTIFICATE_STATE[c.first.state][0]}
            </>
          }
          sub="Open My certificates"
        />
      ) : c.attention ? (
        <Line icon="cert" href={link("certificates")} title={`${c.attention} certificates need your attention`} sub="Returned, expired or expiring soon" />
      ) : c.valid ? (
        <Line icon="cert" href={link("certificates")} title={c.valid === 1 ? "1 valid certificate" : `${c.valid} valid certificates`} sub="Confirmed by B2Tex and shown on your passport" />
      ) : (
        <Line icon="cert" href={link("certificates")} title="No certificates yet" sub="Add them under My certificates" />
      )}
      <Line icon="token" href={link("tokens")} title={tokens == null ? "Tokens" : `${tokens} tokens`} sub="Your company's balance" />
    </div>
  );
}

export default function MakerDashboard() {
  const { link } = useRoute();
  const router = useRouter();
  const mst = useSession((s) => s.mst);
  const tokens = useBalance();
  const o = useOrg("maker");
  const { data: inbox, error: inboxError } = useApi<RequestList>("/api/requests");
  const unanswered = inbox?.requests.filter((r) => r.status === "new").length ?? 0;
  // The tenders that still take proposals and that this factory has not answered.
  const { data: tenders, error: tendersError } = useApi<TenderList>("/api/tenders");
  const open = (tenders?.tenders ?? []).filter((t) => t.stage === "collecting" && !t.mine);
  const soon = open.filter((t) => Date.parse(t.deadlineAt) - Date.now() < 7 * 86_400_000).length;
  const orders = useApi<OrderList>("/api/orders");
  const running = (orders.data?.orders ?? []).filter((x) => x.status === "contract" || x.status === "production");
  const { data: summary, error: summaryError } = useApi<MakerSummary>("/api/dashboard");
  const opened = summary?.opened;
  const calendar = useApi<ExhibitionList>("/api/exhibitions");
  const exhibitions = nextExhibitions(calendar.data?.exhibitions, 3);

  return (
    <Page
      live
      title={`Good morning, ${o.n}`}
      sub={`Your passport is ${PASSPORT[mst]}.`}
      actions={
        <>
          <Link className="btn" href={link("certificates")}>
            <Icon name="cert" /> My certificates
          </Link>
          <Link className="btn m" href={link("tenders")}>
            Browse tenders <Icon name="arrow" />
          </Link>
        </>
      }
    >
      <div className="g g4">
        <Kpi
          label="Open tenders for you"
          value={tenders ? String(open.length) : "—"}
          delta={tenders ? (soon ? `${soon} close this week` : open.length ? "None closes this week" : "No open tenders") : tendersError ? messageOf(tendersError) : ""}
        />
        <Kpi
          label="Buyer requests"
          value={inbox ? String(inbox.requests.length) : "—"}
          delta={inbox ? (unanswered ? `${unanswered} unanswered` : inbox.requests.length ? "All answered" : "No requests yet") : inboxError ? messageOf(inboxError) : ""}
          tone={unanswered ? "dn" : ""}
        />
        <Kpi
          label="Buyers who opened your passport"
          value={opened ? String(opened.total) : "—"}
          delta={opened ? (opened.recent ? `+${opened.recent} in the last 30 days` : opened.total ? "None in the last 30 days" : "No buyer has opened it yet") : summaryError ? messageOf(summaryError) : ""}
          tone={opened?.recent ? "up" : ""}
        />
        <Kpi
          label="Orders in work"
          value={orders.data ? String(running.length) : "—"}
          delta={orders.data ? (running.length ? totalValue(running.reduce((a, x) => a + x.value, 0)) : "No orders in work") : orders.error ? messageOf(orders.error) : ""}
        />
      </div>
      <div className="g g-73" style={{ marginTop: 16 }}>
        <OrderMini list={orders} />
        <div className="card">
          <div className="ch">
            <h3>Passport status</h3>
            <TierBadge tier={TIER_OF_STATUS[mst]} />
          </div>
          {summaryError && !summary ? <p className="mut">{messageOf(summaryError)}</p> : <PassportLines s={summary} tokens={tokens} />}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="ch">
          <h3>Latest buyer requests</h3>
          <Link className="btn s" href={link("requests")}>
            All requests
          </Link>
        </div>
        <SimpleTable cols={REQ_COLS} rows={(inbox?.requests ?? []).slice(0, 5)} empty={inboxError ? messageOf(inboxError) : inbox ? "No requests yet. Buyers write to you from your passport." : <Loading kind="block" />} onRowClick={(x) => router.push(link("requests", x.code))} />
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="ch">
          <h3>Upcoming exhibitions</h3>
          <Link className="btn s" href={link("events")}>
            All exhibitions
          </Link>
        </div>
        {!calendar.data ? (
          calendar.error ? <p className="mut">{messageOf(calendar.error)}</p> : <Loading kind="block" />
        ) : exhibitions.length ? (
          <div className="list">
            {exhibitions.map((x) => (
              <ExhibitionLine key={x.code} x={x} href={link("events", x.code)} />
            ))}
          </div>
        ) : (
          <p className="mut">No exhibitions ahead in the calendar.</p>
        )}
      </div>
    </Page>
  );
}
