"use client";
/**
 * Admin → Tokens (/admin/tokens, /admin/tokens/{company code}).
 *
 * Tabs: Wallets (every company with its balance), Ledger (every change of a
 * balance) and Top-ups (the packs companies asked for). A wallet's page shows
 * its transactions and has "Adjust balance". Confirming a top-up's payment
 * adds its tokens to the company's wallet.
 *
 * Data: GET and POST /api/admin/tokens (the ucode tables `token_entry` and
 * `token_topup`). A balance is the sum of the company's ledger rows.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { ENTRY_LABEL, TOPUP_STATUS, signed, type AdminEntry, type AdminTokens as Data, type AdminTopUp, type AdminWallet, type WalletOwner } from "@/data/tokens";
import { api, messageOf, useApi } from "@/core/api";
import { sameId, useRoute } from "@/core/route";
import { closeModal, openModal, toast, useTab } from "@/core/store/ui";
import { Icon, ListView, LoadError, Loading, ModalFrame, Page, Pill, Select, SimpleTable, TableCard, Tabs, type ListConfig, type SimpleColumn } from "@/ui";
import { fmt } from "@/lib/format";
import { FormError, day } from "@/modules/companies/real";
import { StatTiles } from "@/modules/cms/StatTiles";
import { Amount, entryDetail } from "./TokensPage";

const ROLE: Record<WalletOwner["kind"], string> = { maker: "Manufacturer", buyer: "Buyer" };

/** Runs a write call; the answer is the screen's new data. Resolves to "" or the text of what went wrong. */
export type Act = (body: Record<string, unknown>) => Promise<string>;

export default function AdminTokens() {
  const { rest } = useRoute();
  const { data, error, reload, setData } = useApi<Data>("/api/admin/tokens");

  if (!data)
    return (
      <Page live title="Tokens">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const act: Act = async (body) => {
    try {
      setData(await api<Data>("/api/admin/tokens", { body }));
      return "";
    } catch (e) {
      // Someone else may have decided it meanwhile: show what is true now.
      void reload();
      return messageOf(e);
    }
  };
  return rest[0] ? <WalletPage code={rest[0]} data={data} act={act} /> : <Overview data={data} act={act} />;
}

const Company = ({ org }: { org: WalletOwner }) => (
  <>
    <b data-noi18n>{org.name}</b>
    <div className="sm mut" data-noi18n>
      {org.code}
    </div>
  </>
);

function Overview({ data, act }: { data: Data; act: Act }) {
  const { link } = useRoute();
  const [t, setT] = useTab("atok", "wal", ["wal", "led", "top"]);
  const credited = data.wallets.reduce((a, w) => a + w.credited, 0);
  const debited = data.wallets.reduce((a, w) => a + w.debited, 0);
  const waiting = data.topUps.filter((x) => x.status === "pending").length;

  const wallets = useMemo<ListConfig<AdminWallet>>(
    () => ({
      key: "awal",
      items: data.wallets,
      id: (x) => x.org.code,
      title: (x) => <bdi data-noi18n>{x.org.name}</bdi>,
      titleText: (x) => x.org.name,
      titleTyped: true,
      modes: ["table"],
      empty: "No companies yet.",
      cols: [
        { label: "Company", typed: true, text: (x) => x.org.name, render: (x) => <Company org={x.org} /> },
        { label: "Role", render: (x) => ROLE[x.org.kind] },
        { label: "Balance", render: (x) => <b>{fmt(x.balance)}</b>, text: (x) => String(x.balance), className: "r num" },
        { label: "Earned", render: (x) => fmt(x.credited), className: "r num" },
        { label: "Spent", render: (x) => fmt(x.debited), className: "r num" },
        { label: "Last activity", render: (x) => day(x.lastAt) },
      ],
    }),
    [data.wallets]
  );

  const ledger = useMemo<ListConfig<AdminEntry>>(
    () => ({
      key: "aled",
      items: data.entries,
      id: (x) => x.id,
      // A row opens the wallet it belongs to.
      href: (x) => link("tokens", x.org.code),
      title: (x) => ENTRY_LABEL[x.kind],
      modes: ["table"],
      date: (x) => x.at.slice(0, 10),
      empty: "No transactions yet.",
      cols: [
        { label: "Date", render: (x) => day(x.at) },
        { label: "Company", typed: true, text: (x) => x.org.name, render: (x) => <Company org={x.org} /> },
        {
          label: "What for",
          text: (x) => ENTRY_LABEL[x.kind],
          render: (x) => (
            <>
              {ENTRY_LABEL[x.kind]}
              {entryDetail(x)}
            </>
          ),
        },
        { label: "Tokens", render: (x) => <Amount n={x.amount} />, text: (x) => signed(x.amount), className: "r num" },
        { label: "By", typed: true, text: (x) => x.by, render: (x) => (x.by ? <bdi data-noi18n>{x.by}</bdi> : "—") },
      ],
    }),
    [data.entries, link]
  );

  return (
    <Page live title="Tokens" sub="Every company's wallet. A balance is the sum of the company's ledger rows; tokens are added by the welcome bonus, paid top-ups and your corrections.">
      <StatTiles
        items={[
          ["Credited (earned)", fmt(credited)],
          ["Debited (spent)", fmt(debited)],
          ["In circulation", fmt(credited - debited)],
          ["Wallets", data.wallets.length],
        ]}
      />
      <Tabs
        value={t}
        onChange={setT}
        tabs={[
          { id: "wal", label: "Wallets" },
          { id: "led", label: `Ledger (${data.entries.length})` },
          { id: "top", label: "Top-ups", count: waiting || undefined },
        ]}
      />
      {t === "wal" ? <ListView key="wal" config={wallets} /> : t === "led" ? <ListView key="led" config={ledger} /> : <TopUps rows={data.topUps} act={act} withCompany />}
    </Page>
  );
}

/* ---------- top-up requests ---------- */

/** Top-up requests with "Confirm payment" and "Cancel request". Also used on a buyer's card (Admin → Buyers). */
export function TopUps({ rows, act, withCompany }: { rows: AdminTopUp[]; act: Act; withCompany?: boolean }) {
  const { link } = useRoute();
  const [busy, setBusy] = useState("");

  const decide = async (t: AdminTopUp, action: "confirm" | "cancel") => {
    if (busy) return;
    setBusy(t.code);
    const problem = await act({ action, code: t.code });
    setBusy("");
    toast(problem || (action === "confirm" ? `+${t.tokens} tokens posted` : "Top-up request cancelled"));
  };
  const confirm = (t: AdminTopUp) =>
    openModal(
      <ModalFrame
        title="Confirm payment"
        footer={
          <>
            <button className="btn" type="button" onClick={closeModal}>
              Cancel
            </button>
            <button
              className="btn m"
              type="button"
              onClick={() => {
                closeModal();
                void decide(t, "confirm");
              }}
            >
              Confirm payment
            </button>
          </>
        }
      >
        {/* The name and the price end their lines: a name such as "Novatex Sp. z o.o." brings its own full stop. */}
        <p className="mut">
          {`This adds ${t.tokens} tokens to the wallet of `}
          <b data-noi18n>{t.org.name}</b>
        </p>
        <p className="mut" style={{ marginTop: 8 }}>
          {"Confirm only when the payment has arrived: "}
          <b data-noi18n>{t.price}</b>
        </p>
      </ModalFrame>
    );

  const cols: SimpleColumn<AdminTopUp>[] = [
    {
      label: "Request",
      render: (t) => (
        <>
          <b data-noi18n>{t.code}</b>
          <div className="sm mut">{day(t.createdAt)}</div>
        </>
      ),
    },
    ...(withCompany
      ? [
          {
            label: "Company",
            render: (t: AdminTopUp) => (
              <Link href={link("tokens", t.org.code)} style={{ textDecoration: "none", color: "inherit" }}>
                <Company org={t.org} />
              </Link>
            ),
          },
        ]
      : []),
    {
      label: "Pack",
      render: (t) => (
        <>
          {`${t.tokens} tokens`}
          {" · "}
          <bdi data-noi18n>{t.price}</bdi>
        </>
      ),
    },
    { label: "Requested by", render: (t) => (t.requestedBy ? <bdi data-noi18n>{t.requestedBy}</bdi> : "—") },
    {
      label: "Status",
      render: (t) => (
        <>
          <Pill tone={TOPUP_STATUS[t.status][1]}>{TOPUP_STATUS[t.status][0]}</Pill>
          {t.status !== "pending" && t.decidedAt ? (
            <div className="sm mut">
              {day(t.decidedAt)}
              {t.decidedBy ? " · " : null}
              {t.decidedBy ? <bdi data-noi18n>{t.decidedBy}</bdi> : null}
            </div>
          ) : null}
        </>
      ),
    },
    {
      label: "",
      className: "r",
      render: (t) =>
        t.status === "pending" ? (
          <>
            <button type="button" className="btn m s" disabled={Boolean(busy)} onClick={() => confirm(t)}>
              Confirm payment
            </button>{" "}
            <button type="button" className="btn s" disabled={Boolean(busy)} onClick={() => decide(t, "cancel")}>
              Cancel request
            </button>
          </>
        ) : null,
    },
  ];

  return (
    <div className="card">
      <SimpleTable cols={cols} rows={rows} empty="No top-up requests yet. Buyers ask for a pack on their Tokens page." />
    </div>
  );
}

/* ---------- one company's wallet ---------- */

function WalletPage({ code, data, act }: { code: string; data: Data; act: Act }) {
  const { link } = useRoute();
  const back = (
    <Link className="back" href={link("tokens")}>
      ← Tokens
    </Link>
  );
  const w = data.wallets.find((x) => sameId(code, x.org.code));
  if (!w)
    return (
      <Page live eyebrow={back} title="Item not found" sub="It may have been removed or renamed." />
    );

  const entries = data.entries.filter((e) => e.org.code === w.org.code);
  const topUps = data.topUps.filter((t) => t.org.code === w.org.code);

  return (
    <Page
      live
      eyebrow={
        <>
          {back}
          {" · "}
          <bdi data-noi18n>{w.org.code}</bdi>
        </>
      }
      title={<bdi data-noi18n>{w.org.name}</bdi>}
      sub={ROLE[w.org.kind]}
      actions={
        <button className="btn gd" type="button" onClick={() => openModal(<AdjustDialog org={w.org} act={act} />)}>
          <Icon name="token" /> Adjust balance
        </button>
      }
    >
      <StatTiles
        items={[
          ["Balance", fmt(w.balance)],
          ["Earned", fmt(w.credited)],
          ["Spent", fmt(w.debited)],
          ["Last activity", day(w.lastAt)],
        ]}
      />
      <Transactions entries={entries} />
      {topUps.length ? (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ marginBottom: 10 }}>Top-up requests</h3>
          <TopUps rows={topUps} act={act} />
        </div>
      ) : null}
    </Page>
  );
}

/** One wallet's ledger rows, newest first. Also used on a buyer's card (Admin → Buyers). */
export function Transactions({ entries }: { entries: AdminEntry[] }) {
  const cols: SimpleColumn<AdminEntry>[] = [
    { label: "Date", render: (e) => day(e.at) },
    {
      label: "What for",
      render: (e) => (
        <>
          {ENTRY_LABEL[e.kind]}
          {entryDetail(e)}
        </>
      ),
    },
    { label: "Tokens", render: (e) => <Amount n={e.amount} />, className: "r num" },
    { label: "By", render: (e) => (e.by ? <bdi data-noi18n>{e.by}</bdi> : "—") },
  ];
  return (
    <TableCard title="Transactions">
      <SimpleTable cols={cols} rows={entries} empty="No transactions yet." />
    </TableCard>
  );
}

/** B2Tex adds tokens to a wallet or takes some back. The company reads the reason in its history. Also used on a buyer's card. */
export function AdjustDialog({ org, act }: { org: Pick<WalletOwner, "code" | "name">; act: Act }) {
  const [type, setType] = useState("credit");
  const [tokens, setTokens] = useState("10");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const post = async () => {
    if (busy) return;
    const n = Number(tokens);
    if (!Number.isInteger(n) || n < 1) return setError("Enter the number of tokens as a whole number.");
    if (!reason.trim()) return setError("Give the reason.");
    setBusy(true);
    const problem = await act({ action: "adjust", org: org.code, type, tokens: n, reason: reason.trim() });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast(`${type === "credit" ? "+" : "−"}${n} tokens posted`);
  };

  return (
    <ModalFrame
      title={
        <>
          {"Adjust balance · "}
          <bdi data-noi18n>{org.name}</bdi>
        </>
      }
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={post}>
            Post transaction
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="ta-t">Type</label>
          <Select
            id="ta-t"
            value={type}
            onChange={setType}
            options={[
              ["credit", "Add tokens"],
              ["debit", "Take tokens back"],
            ]}
          />
        </div>
        <div className="fld">
          <label htmlFor="ta-a">
            Tokens <em>*</em>
          </label>
          <input className="in" id="ta-a" type="number" min={1} step={1} value={tokens} onChange={(e) => setTokens(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ta-r">
            Reason <em>*</em>
          </label>
          <input className="in" id="ta-r" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Paid by bank transfer" />
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        The company sees this reason in its token history.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}
