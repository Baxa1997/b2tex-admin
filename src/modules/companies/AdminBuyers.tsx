"use client";
/**
 * Admin → Buyers (/admin/buyers, /admin/buyers/{code}): every buyer company,
 * and its card: the company and its application, the factory passports it
 * opened, its requests, its tenders, its tokens and its users. Staff can
 * correct the balance, decide top-ups, and block the company or let it back in.
 *
 * Data: /api/admin/buyers. A buyer's figures are counted from what it did
 * (ucode tables `factory_unlock`, `buyer_request`, `tender`, `token_entry`),
 * so nothing here can drift from the other screens.
 *
 * Not here, because those parts still run on sample data: Stock Place orders
 * and messaging a company.
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { BUYER_STATUSES, BUYER_STATUS_TONE, type Buyer, type BuyerDetails, type BuyerList, type BuyerUser, type OpenedPassport } from "@/data/buyers";
import { STATUS_FOR, type TradeRequest } from "@/data/requests";
import type { Tender } from "@/data/tenders";
import { api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { useRoute } from "@/core/route";
import { initials } from "@/core/store/auth";
import { openModal, toast } from "@/core/store/ui";
import { Icon, Kv, KvCard, ListView, LoadError, Loading, Page, Pill, RecordPage, SimpleTable, TableCard, type ListConfig } from "@/ui";
import { fmt } from "@/lib/format";
import { AdjustDialog, TopUps, Transactions, type Act } from "@/modules/tokens/AdminTokens";
import { Amount } from "@/modules/tokens/TokensPage";
import { deadlineText, stagePill } from "@/modules/tenders/Brief";
import { StaffLinkButton } from "@/modules/team/links";
import { BuyingList, CompanyChanges } from "./CompanyChanges";
import { CommentDialog, ExternalLink, day, typed } from "./real";

const statusPill = (x: Pick<Buyer, "status">) => <Pill tone={BUYER_STATUS_TONE[x.status]}>{x.status}</Pill>;
const placeOf = (x: Pick<Buyer, "city" | "country">) => [x.city, x.country].filter(Boolean).join(", ");

export default function AdminBuyers() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<BuyerList>("/api/admin/buyers");
  const items = data?.buyers;
  const config = useMemo<ListConfig<Buyer>>(
    () => ({
      key: "abuyers",
      items: items ?? [],
      id: (x) => x.code || x.id,
      title: (x) => <bdi data-noi18n>{x.name}</bdi>,
      titleText: (x) => x.name,
      titleTyped: true,
      sub: (x) => (placeOf(x) ? <bdi data-noi18n>{placeOf(x)}</bdi> : null),
      status: statusPill,
      tone: (x) => BUYER_STATUS_TONE[x.status],
      group: (x) => x.status,
      groups: [...BUYER_STATUSES],
      date: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Joined",
      empty: "No buyer companies yet. One appears here when an application from the website is approved.",
      cardKv: (x) => [
        ["Contact", typed(x.contact)],
        ["Tokens", fmt(x.tokens)],
      ],
      cols: [
        {
          label: "Buyer",
          typed: true,
          hideInDetail: true,
          text: (x) => x.name,
          render: (x) => (
            <>
              <b data-noi18n>{x.name}</b>
              <div className="sm mut" data-noi18n>
                {x.code}
              </div>
            </>
          ),
        },
        { label: "Country", typed: true, text: (x) => x.country, render: (x) => typed(x.country) },
        { label: "Contact", typed: true, text: (x) => x.contact, render: (x) => typed(x.contact) },
        { label: "Opened passports", render: (x) => x.opened, className: "r num" },
        { label: "Requests", render: (x) => x.requests, className: "r num" },
        { label: "Tenders", render: (x) => x.tenders, className: "r num" },
        { label: "Tokens", render: (x) => fmt(x.tokens), className: "r num" },
        { label: "Joined", render: (x) => day(x.createdAt) },
        { label: "Status", render: statusPill, text: (x) => x.status },
      ],
    }),
    [items]
  );

  if (rest[0]) return <BuyerPage key={rest[0]} code={rest[0]} list={items ?? []} onChanged={reload} />;
  return (
    <Page live title="Buyers" sub="Buyer companies on B2Tex. Open a card for the company's application, the passports it opened, its requests, tokens and users.">
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}

function BuyerPage({ code, list, onChanged }: { code: string; list: Buyer[]; onChanged: () => void }) {
  const { role, view, link } = useRoute();
  const path = `/api/admin/buyers/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<BuyerDetails>(path);
  const [busy, setBusy] = useState(false);
  const back = link("buyers");
  const backLabel = navLabel(role, view);

  if (!data)
    return (
      <Page
        live
        eyebrow={
          <Link className="back" href={back}>
            {`← ${backLabel}`}
          </Link>
        }
        title={error?.status === 404 ? "Item not found" : "Buyer"}
        sub={error?.status === 404 ? "It may have been removed or renamed." : undefined}
      >
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { buyer: b, profile, changes, block, application: a, users, opened, requests, tenders, wallet } = data;
  const i = list.findIndex((x) => x.id === b.id);
  const pager = i > -1 ? { prev: list[i - 1] ? link("buyers", list[i - 1].code) : undefined, next: list[i + 1] ? link("buyers", list[i + 1].code) : undefined, index: i, total: list.length } : undefined;

  /** Runs a staff action; the answer is the card's new state. Resolves to "" or the text of what went wrong. */
  const post: Act = async (body) => {
    try {
      setData(await api<BuyerDetails>(path, { body }));
      onChanged();
      return "";
    } catch (e) {
      // Someone else may have changed it meanwhile: show what is true now.
      void reload();
      return messageOf(e);
    }
  };
  const run = async (body: Record<string, unknown>, done: string) => {
    if (busy) return;
    setBusy(true);
    toast((await post(body)) || done);
    setBusy(false);
  };

  const place = placeOf(b);
  const invited = users.some((u) => u.state === "invited");
  return (
    <RecordPage
      live
      tabKey="abuyer"
      back={back}
      backLabel={backLabel}
      pager={pager}
      avatar={<bdi data-noi18n>{initials(b.name)}</bdi>}
      eyebrow={b.code ? `Buyer card · ${b.code}` : "Buyer card"}
      title={<bdi data-noi18n>{b.name}</bdi>}
      badges={statusPill(b)}
      meta={[
        ...(place ? ([["globe", <bdi key="p" data-noi18n>{place}</bdi>]] as [string, ReactNode][]) : []),
        ...(b.contact ? ([["user", <bdi key="c" data-noi18n>{b.contact}</bdi>]] as [string, ReactNode][]) : []),
        ["cal", `Joined ${day(b.createdAt)}`],
      ]}
      stats={[
        ["Opened passports", opened.length],
        ["Requests", requests.length],
        ["Tenders", tenders.length],
        ["Tokens", fmt(wallet.balance)],
        ["Users", users.length],
      ]}
      actions={
        <>
          <button type="button" className="btn gd" onClick={() => openModal(<AdjustDialog org={b} act={post} />)}>
            <Icon name="token" /> Adjust balance
          </button>
          {block ? (
            <button type="button" className="btn" disabled={busy} onClick={() => run({ action: "unblock" }, "Buyer unblocked")}>
              Unblock buyer
            </button>
          ) : (
            <button
              type="button"
              className="btn r"
              disabled={busy}
              onClick={() => openModal(<CommentDialog title="Block buyer" label="Reason (only B2Tex staff see it)" action="Block buyer" onSubmit={(reason) => run({ action: "block", reason }, "Buyer blocked")} />)}
            >
              Block buyer
            </button>
          )}
        </>
      }
      afterHead={
        block ? (
          <div className="note" style={{ marginTop: 14 }}>
            <Icon name="x" />
            <div>
              <b>This company is blocked</b>
              <div>
                {day(block.at)}
                {block.by ? " · " : null}
                {block.by ? <bdi data-noi18n>{block.by}</bdi> : null}
                {block.reason ? " · " : null}
                {block.reason ? <bdi data-noi18n>{block.reason}</bdi> : null}
              </div>
              <div className="sm mut" style={{ marginTop: 4 }}>
                Its people cannot sign in, factories cannot write to its requests, and its tenders take no proposals.
              </div>
            </div>
          </div>
        ) : null
      }
      tabs={[
        {
          id: "profile",
          label: "Profile",
          content: (
            <>
              <KvCard
                title="Company"
                rows={[
                  ["Company name", typed(b.name)],
                  ["Code", typed(b.code)],
                  ["Company type", profile.buyerType || "—"],
                  ["Country", typed(b.country)],
                  ["City", typed(b.city)],
                  ["Website", profile.website ? <ExternalLink url={profile.website} /> : "—"],
                  ["Phone", typed(profile.phone)],
                  ["Telegram", typed(profile.telegram)],
                  ["WhatsApp", typed(profile.whatsapp)],
                  ["What the company buys", <BuyingList key="buying" keys={profile.buying} />],
                  ["About the company", typed(profile.about)],
                  ["Joined", day(b.createdAt)],
                ]}
              />
              {a ? (
                <div className="card" style={{ marginTop: 16 }}>
                  <div className="ch">
                    <h3>Application from the website</h3>
                    <Link className="btn s" href={link("waitlist", a.id)}>
                      Open the application
                    </Link>
                  </div>
                  <Kv
                    cols={3}
                    rows={[
                      ["Contact person", typed(a.name)],
                      ["Email", typed(a.email)],
                      ["Category", typed(a.category)],
                      ["Typical order size", typed(a.volume)],
                      ["Phone or Telegram", typed(a.phone)],
                      ["Application date", day(a.createdAt)],
                      [
                        "Approved",
                        <>
                          {day(a.decidedAt)}
                          {a.decidedBy ? " · " : null}
                          {a.decidedBy ? <bdi data-noi18n>{a.decidedBy}</bdi> : null}
                        </>,
                      ],
                    ]}
                  />
                </div>
              ) : (
                <p className="sm mut" style={{ marginTop: 12 }}>
                  This company did not come through the form on the website, so it has no application.
                </p>
              )}
              <div style={{ marginTop: 16 }}>
                <CompanyChanges changes={changes} empty="The company has not changed its profile." />
              </div>
            </>
          ),
        },
        {
          id: "opened",
          label: "Opened passports",
          count: opened.length || undefined,
          content: (
            <TableCard>
              <SimpleTable<OpenedPassport>
                rows={opened}
                empty="This company has not opened a factory's passport yet."
                cols={[
                  {
                    label: "Factory",
                    render: (o) => (
                      <>
                        <Link href={link("manufacturers", o.factory.code)}>
                          <b data-noi18n>{o.factory.name || o.factory.code}</b>
                        </Link>
                        <div className="sm mut" data-noi18n>
                          {o.factory.code}
                        </div>
                      </>
                    ),
                  },
                  { label: "Opened", render: (o) => day(o.at) },
                  { label: "By", render: (o) => typed(o.by) },
                  { label: "Tokens", render: (o) => <Amount n={-o.tokens} />, className: "r num" },
                ]}
              />
            </TableCard>
          ),
        },
        {
          id: "requests",
          label: "Requests",
          count: requests.length || undefined,
          content: (
            <TableCard title="Requests to factories">
              <SimpleTable<TradeRequest>
                rows={requests}
                empty="No requests yet."
                cols={[
                  {
                    label: "Request",
                    render: (r) => (
                      <Link href={link("requests", r.code)}>
                        <b data-noi18n>{r.code}</b>
                      </Link>
                    ),
                  },
                  { label: "Factory", render: (r) => <bdi data-noi18n>{r.factory.name}</bdi> },
                  { label: "Product", render: (r) => <bdi data-noi18n>{r.product}</bdi> },
                  { label: "Sent", render: (r) => day(r.createdAt) },
                  { label: "Status", render: (r) => <Pill tone={STATUS_FOR.maker[r.status][1]}>{STATUS_FOR.maker[r.status][0]}</Pill> },
                ]}
              />
            </TableCard>
          ),
        },
        {
          id: "tenders",
          label: "Tenders",
          count: tenders.length || undefined,
          content: (
            <TableCard>
              <SimpleTable<Tender>
                rows={tenders}
                empty="No tenders yet."
                cols={[
                  {
                    label: "Tender",
                    render: (t) => (
                      <Link href={link("tenders", t.code)}>
                        <b data-noi18n>{t.code}</b>
                      </Link>
                    ),
                  },
                  { label: "Product", render: (t) => <bdi data-noi18n>{t.title}</bdi> },
                  { label: "Proposals", render: (t) => t.proposals, className: "r num" },
                  { label: "Deadline", render: (t) => deadlineText(t.deadlineAt) },
                  { label: "Stage", render: stagePill },
                ]}
              />
            </TableCard>
          ),
        },
        {
          id: "tokens",
          label: "Tokens",
          content: (
            <>
              <div className="card">
                <Kv
                  cols={3}
                  rows={[
                    ["Balance", fmt(wallet.balance)],
                    ["Earned", fmt(wallet.credited)],
                    ["Spent", fmt(wallet.debited)],
                  ]}
                />
              </div>
              <div style={{ marginTop: 16 }}>
                <Transactions entries={wallet.entries} />
              </div>
              {wallet.topUps.length ? (
                <div style={{ marginTop: 16 }}>
                  <h3 style={{ marginBottom: 10 }}>Top-up requests</h3>
                  <TopUps rows={wallet.topUps} act={post} />
                </div>
              ) : null}
            </>
          ),
        },
        {
          id: "users",
          label: "Users",
          count: users.length || undefined,
          content: (
            <TableCard>
              <SimpleTable<BuyerUser>
                rows={users}
                empty="No users yet"
                cols={[
                  {
                    label: "User",
                    render: (u) => (
                      <>
                        <b data-noi18n>{u.name || "—"}</b>
                        <div className="sm mut" data-noi18n>
                          {u.email}
                        </div>
                      </>
                    ),
                  },
                  { label: "Position", render: (u) => typed(u.position) },
                  { label: "Role", render: (u) => (u.manager ? <Pill tone="tq">Administrator</Pill> : <Pill>Member</Pill>) },
                  { label: "Status", render: (u) => (u.state === "invited" ? <Pill tone="wa">Invited</Pill> : <Pill tone="ok">Active</Pill>) },
                  { label: "", className: "r", render: (u) => <StaffLinkButton userId={u.id} /> },
                ]}
              />
              {invited ? (
                <p className="sm mut" style={{ marginTop: 12 }}>
                  An invited person has not set a password yet. A new invite link is made on the application&apos;s page.
                </p>
              ) : null}
            </TableCard>
          ),
        },
      ]}
    />
  );
}
