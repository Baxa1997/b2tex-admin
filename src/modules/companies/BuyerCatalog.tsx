"use client";
/**
 * Buyer → Manufacturers (/buyer/manufacturers, /buyer/manufacturers/{code}).
 *
 * The catalog holds the listed factories: those whose capacity B2Tex has
 * confirmed (turquoise and emerald). A factory stays "Factory T-xxxx" until the
 * buyer's company opens its passport for 3 tokens. Tabs: "Connected
 * manufacturers" (opened) and "All manufacturers". An opened factory shows its
 * full published passport, read-only, with "Send request" and the requests the
 * buyer has sent it; any other shows the short summary.
 *
 * Data: GET /api/factories, GET and POST /api/factories/{code}, and the
 * buyer's requests from GET /api/requests. Anonymity is
 * kept on the server: for a factory that is not opened, the answer holds no
 * name, contacts or export markets, so nothing here hides them.
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { UNLOCK_PRICE, buyerRatingText, factoryName, type FactoryDetails, type FactoryList, type FactorySummary } from "@/data/factories";
import { STATUS_FOR, type RequestList } from "@/data/requests";
import { DIRS, TIER, TIER_OF_STATUS } from "@/data/reference";
import { api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { sameId, useRoute } from "@/core/route";
import { notEnough } from "@/core/tokens";
import { initials, useAuth } from "@/core/store/auth";
import { refreshWallet } from "@/core/store/wallet";
import { toast, useTab } from "@/core/store/ui";
import { DetailPage, Icon, ListView, LoadError, Loading, Page, Pill, RecordPage, TierBadge, type ListConfig } from "@/ui";
import { fmt } from "@/lib/format";
import { GalleryViewer } from "@/modules/map/Gallery";
import { openSendRequest } from "@/modules/requests/SendRequestDialog";
import { ratingText } from "./AuditTables";
import { PASSPORT_GROUPS, passportTabs } from "./PassportTabs";
import { FactoryName, day, directionName, regionAfterCity, regionName, typed } from "./real";

const tierOf = (f: FactorySummary) => TIER_OF_STATUS[f.makerStatus];
const rating = (f: FactorySummary) => (f.rating == null ? "—" : `${f.rating} / 100`);
/** Something the server did not send because the passport is not opened: a blurred word in its place. */
const hidden = (
  <i className="blur" style={{ fontStyle: "normal" }}>
    hidden
  </i>
);

export default function BuyerCatalog() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<FactoryList>("/api/factories");
  const [busy, setBusy] = useState(false);

  /** Opens a factory's passport for the buyer's company. The server takes the tokens as part of the same call. */
  const unlock = async (f: FactorySummary) => {
    if (busy) return;
    setBusy(true);
    try {
      await api<FactoryDetails>(`/api/factories/${encodeURIComponent(f.code)}`, { body: { action: "unlock" } });
      // The list now holds the name; the profile holds the opened factories for the other screens.
      await Promise.all([reload(), useAuth.getState().load()]);
      toast("Unlocked · the full passport is open");
    } catch (e) {
      // Short of tokens: the dialog offers a pack. Anything else is said in a line.
      if (!notEnough(e)) toast(messageOf(e));
    }
    refreshWallet();
    setBusy(false);
  };

  if (!data)
    return (
      <Page live title="Manufacturers">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <CatalogDetail code={rest[0]} factories={data.factories} unlock={unlock} busy={busy} />;
  return <CatalogList factories={data.factories} unlock={unlock} busy={busy} />;
}

interface Shared {
  factories: FactorySummary[];
  unlock: (f: FactorySummary) => void;
  busy: boolean;
}

/** List configuration, shared by the list and the short page of a factory that is not opened. */
function catalogConfig(items: FactorySummary[], { unlock, busy }: Pick<Shared, "unlock" | "busy">, empty?: string): ListConfig<FactorySummary> {
  const unlockButton = (x: FactorySummary) => (
    <button type="button" className="btn m" disabled={busy} onClick={() => unlock(x)}>
      <Icon name="lock" /> {`Unlock · ${UNLOCK_PRICE} tokens`}
    </button>
  );
  return {
    key: "catalog",
    items,
    id: (x) => x.code,
    title: (x) => <FactoryName f={x} />,
    // Search and sorting use the name shown, so a hidden factory cannot be found by its real name.
    titleText: (x) => factoryName(x),
    sub: (x) => [directionName(x), regionName(x)].filter(Boolean).join(" · "),
    status: (x) => <TierBadge tier={tierOf(x)} />,
    tone: (x) => (x.makerStatus === "audited" ? "ok" : ""),
    group: (x) => `${TIER[tierOf(x)][0]} · ${TIER[tierOf(x)][1]}`,
    defaultMode: "board",
    date: (x) => x.joinedAt.slice(0, 10),
    dateLabel: "Joined",
    empty,
    filters: [{ k: "dir", label: "Direction", options: DIRS.map((d) => d[1]), get: (x) => directionName(x) }],
    cardKv: (x) => [
      ["Capacity", typed(x.capacity)],
      ["Trust rating", rating(x)],
    ],
    cols: [
      {
        label: "Factory",
        hideInDetail: true,
        text: (x) => `${factoryName(x)} ${x.code}`,
        render: (x) => (
          <>
            <b>
              <FactoryName f={x} />
            </b>
            <div className="sm mut">{directionName(x)}</div>
          </>
        ),
      },
      { label: "Region", render: (x) => regionName(x) || "—" },
      { label: "Passport", render: (x) => <TierBadge tier={tierOf(x)} />, text: (x) => TIER[tierOf(x)][0] },
      { label: "Trust rating", render: rating, className: "num" },
      { label: "Capacity", typed: true, render: (x) => typed(x.capacity), text: (x) => x.capacity },
      { label: "MOQ", typed: true, render: (x) => typed(x.moq), text: (x) => x.moq },
      { label: "Employees", render: (x) => (x.employees != null ? fmt(x.employees) : "—"), className: "r num" },
      { label: "Founded", render: (x) => x.foundedYear ?? "—" },
    ],
    detail: {
      title: (x) => <FactoryName f={x} />,
      kv: (x): [string, ReactNode][] => [
        ["Trust rating", rating(x)],
        ["Buyers’ rating", buyerRatingText(x) ?? "No rated orders yet"],
        ["Capacity", typed(x.capacity)],
        ["MOQ", typed(x.moq)],
        ["Lead time", typed(x.leadTime)],
        ["Location", <Place key="p" f={x} />],
        ["Founded", x.foundedYear ?? "—"],
        ["Employees", x.employees != null ? fmt(x.employees) : "—"],
        ["Production lines", x.productionLines ?? "—"],
        ["Certificates", x.certificates.length ? typed(x.certificates.join(", ")) : "—"],
        ["Languages", typed(x.languages)],
        ["Export", x.exportCountries === null ? hidden : x.exportCountries.length ? typed(x.exportCountries.join(", ")) : "—"],
        ["Contacts", hidden],
      ],
      actions: unlockButton,
      side: (x) => (
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Open the full passport</h3>
          <p className="mut">{`The company name, contacts, export markets, audit results, product catalog, legal passport, 360° tour and photos open for ${UNLOCK_PRICE} tokens.`}</p>
          <p className="sm mut" style={{ margin: "10px 0 14px" }}>
            The passport stays open to everyone in your company. Its data is approved by a B2Tex moderator.
          </p>
          {unlockButton(x)}
        </div>
      ),
      noActivity: true,
    },
  };
}

/** City and region: the city is shown as the factory wrote it, the region comes from a list and is translated. */
function Place({ f }: { f: FactorySummary }) {
  const region = regionAfterCity(f);
  if (!f.city && !region) return <>—</>;
  return (
    <>
      {f.city ? <bdi data-noi18n>{f.city}</bdi> : null}
      {f.city && region ? ", " : null}
      {region || null}
    </>
  );
}

function CatalogList({ factories, unlock, busy }: Shared) {
  const [t, setT] = useTab("ccon", "all", ["conn", "all"]);
  const connected = useMemo(() => factories.filter((f) => f.unlocked), [factories]);
  const config = catalogConfig(t === "all" ? factories : connected, { unlock, busy }, t === "conn" ? `No connected manufacturers yet. Open a factory's passport for ${UNLOCK_PRICE} tokens.` : "No manufacturers in the catalog yet.");
  return (
    <Page live title="Manufacturers" sub="Factories whose capacity B2Tex has confirmed. Open a passport to see the company's name, contacts and full data.">
      <div className="tabs">
        {(
          [
            ["conn", "Connected manufacturers", connected.length],
            ["all", "All manufacturers", factories.length],
          ] as [string, string, number][]
        ).map(([k, label, c]) => (
          <button key={k} type="button" className={t === k ? "on" : undefined} onClick={() => setT(k)}>
            {label} <span className="mut num">{c}</span>
          </button>
        ))}
      </div>
      <ListView config={config} />
    </Page>
  );
}

function CatalogDetail({ code, factories, unlock, busy }: Shared & { code: string }) {
  const f = factories.find((x) => sameId(code, x.code));
  if (f?.unlocked) return <OpenedPassport f={f} connected={factories.filter((x) => x.unlocked)} />;
  // The short page; an unknown code gets the list's "not found" page.
  return <DetailPage live config={catalogConfig(factories, { unlock, busy })} id={code} />;
}

/** The full published passport of a factory the buyer's company has opened. */
function OpenedPassport({ f, connected }: { f: FactorySummary; connected: FactorySummary[] }) {
  const { role, view, link } = useRoute();
  const { data, error, reload } = useApi<FactoryDetails>(`/api/factories/${encodeURIComponent(f.code)}`);
  // What this buyer has sent to the factory so far.
  const { data: mine, reload: reloadMine } = useApi<RequestList>("/api/requests");
  const sent = (mine?.requests ?? []).filter((r) => r.factory.code === f.code);
  const sendRequest = () => openSendRequest({ code: f.code, name: f.name ?? "" }, "catalog", () => void reloadMine());
  const back = link("manufacturers");
  const backLabel = navLabel(role, view);
  const p = data?.passport;

  if (!p)
    return (
      <Page live title={<FactoryName f={f} />}>
        {/* Loaded without a passport: the factory is no longer open to this company. */}
        {data ? <div className="card empty">This passport is not open to your company any more.</div> : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const c = p.company;
  const i = connected.findIndex((x) => x.code === f.code);
  const region = regionAfterCity(c);
  return (
    <>
      <RecordPage
        live
        tabKey="bcat"
        back={back}
        backLabel={backLabel}
        pager={i > -1 ? { prev: connected[i - 1] ? link("manufacturers", connected[i - 1].code) : undefined, next: connected[i + 1] ? link("manufacturers", connected[i + 1].code) : undefined, index: i, total: connected.length } : undefined}
        avatar={<bdi data-noi18n>{initials(c.name)}</bdi>}
        eyebrow={`Manufacturer card · ${c.code}`}
        title={<bdi data-noi18n>{c.name}</bdi>}
        badges={<TierBadge tier={tierOf(f)} />}
        meta={[
          ...(directionName(c) ? ([["factory", directionName(c)]] as [string, ReactNode][]) : []),
          ...(c.city || region
            ? ([
                [
                  "map",
                  // One element, so the row does not space the parts apart.
                  <i key="place" style={{ fontStyle: "normal" }}>
                    <Place f={f} />
                  </i>,
                ],
              ] as [string, ReactNode][])
            : []),
          ...(c.foundedYear ? ([["event", `Founded ${c.foundedYear}`]] as [string, ReactNode][]) : []),
          ...(c.employees ? ([["users", `${fmt(c.employees)} employees`]] as [string, ReactNode][]) : []),
        ]}
        stats={[
          ["Capacity", typed(c.capacity)],
          ["Min. order", typed(c.moq)],
          ["Lead time", typed(c.leadTime)],
          ["Trust rating", ratingText(p.audit)],
          ...(buyerRatingText(f) ? ([["Buyers’ rating", buyerRatingText(f)]] as [ReactNode, ReactNode][]) : []),
          ...(f.auditedAt ? ([["Audit date (B2Tex)", day(f.auditedAt)]] as [ReactNode, ReactNode][]) : []),
          ...(f.verifiedAt ? ([["Capacity confirmed on", day(f.verifiedAt)]] as [ReactNode, ReactNode][]) : []),
        ]}
        actions={
          <button type="button" className="btn m" onClick={sendRequest}>
            <Icon name="send" /> Send request
          </button>
        }
        afterHead={
          <>
            <div className="note i pmod ok" style={{ marginTop: 14 }}>
              <Icon name="check" />
              <div>
                <b>Connected manufacturer</b>
                <span>The full passport and contacts are open to your company. The data is approved by a B2Tex moderator.</span>
              </div>
            </div>
            {/* .bdeals: the rows are links without the underline */}
            <div className="card bdeals" style={{ marginTop: 16 }}>
              <div className="ch">
                <h3>
                  My requests to this manufacturer <span className="mut num">{sent.length}</span>
                </h3>
                <button type="button" className="btn m s" onClick={sendRequest}>
                  <Icon name="send" /> Send request
                </button>
              </div>
              {sent.length ? (
                <div className="list" style={{ marginTop: 10 }}>
                  {sent.map((r) => (
                    <Link key={r.code} className="li" href={link("requests", r.code)}>
                      <div className="ico">
                        <Icon name="inbox" />
                      </div>
                      <div className="tx">
                        <b data-noi18n>{r.product}</b>
                        <span>
                          <bdi data-noi18n>{r.code}</bdi>
                          {" · "}
                          {r.quantity}
                          {" · "}
                          {day(r.createdAt)}
                        </span>
                      </div>
                      <Pill tone={STATUS_FOR.buyer[r.status][1]}>{STATUS_FOR.buyer[r.status][0]}</Pill>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="sm mut" style={{ marginTop: 10 }}>
                  No requests yet. Send one to get a price and lead time directly from the factory.
                </p>
              )}
            </div>
          </>
        }
        groups={PASSPORT_GROUPS}
        tabs={passportTabs({ company: c, sections: p.sections, iecaGrades: p.iecaGrades, change: null, files: [], audit: p.audit }, { mode: "buyer", photos: p.photos })}
      />
      <GalleryViewer />
    </>
  );
}
