"use client";
/**
 * An order: who it is between and on what terms, its lots with their
 * trackers, the documents the two sides share and the confirmed stage
 * reports, the production schedule, and the change history. A completed
 * order shows the buyer's rating, or asks the buyer for it.
 * URL: /{role}/{view}/OR-0003.
 *
 * Data: /api/orders/{code}.
 */
import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ORDER_RULES, ORDER_STATUS, RATING_TEXT, SIDE_NAME, STAGES, STAGE_COUNT, STAGE_DOCS, daysBetween, lotProgress, lotStatus, today, type Lot, type Order, type OrderDetails, type OrderFile } from "@/data/orders";
import { FILE_RULES } from "@/data/passport";
import { TIER_OF_STATUS } from "@/data/reference";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { toast, useTab } from "@/core/store/ui";
import { fd } from "@/lib/format";
import { Icon, LoadError, Loading, Page, Pill, Tabs, TierBadge } from "@/ui";
import { deadlineText } from "@/modules/tenders/Brief";
import { Stars, openCancelOrder, openRate, type Act } from "./dialogs";
import { wording } from "./History";
import { FileRow } from "./StagePanel";
import { Cover, LotImg, LvlBadge, OtTrack, Ring, hueOf, lotHref, money, pcs, shortDay, trackView } from "./visuals";

/** Clicks on links and buttons inside a clickable row should not open the row. */
const inner = (t: EventTarget) => !!(t as Element).closest?.("a,button,input,select,textarea,label");

export function OrderPage({ code }: { code: string }) {
  const { role, link } = useRoute();
  const path = `/api/orders/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<OrderDetails>(path);
  const [tab, setTab] = useTab("order", "lots", ["lots", "docs", "plan", "hist"]);
  const view = trackView(role);
  const back = (
    <Link className="back" href={link(view)}>
      {`← ${navLabel(role, view)}`}
    </Link>
  );

  if (!data)
    return (
      <Page live eyebrow={back} title={error?.status === 404 ? "Item not found" : "Order tracking"} sub={error?.status === 404 ? "It may have been removed or renamed." : undefined}>
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { order: o, files, events } = data;
  const st = ORDER_STATUS[o.status];
  const changed = (d: OrderDetails) => {
    setData(d);
    refreshCounts();
  };
  const act: Act = async (body) => {
    try {
      changed(await api<OrderDetails>(path, { body }));
      return "";
    } catch (e) {
      void reload();
      return messageOf(e);
    }
  };

  return (
    <Page
      live
      eyebrow={
        <>
          {back}
          {" · "}
          <bdi data-noi18n>{o.code}</bdi>
        </>
      }
      title={<bdi data-noi18n>{o.title}</bdi>}
      actions={
        role === "admin" && (o.status === "contract" || o.status === "production") ? (
          <button type="button" className="btn r" onClick={() => openCancelOrder(act)}>
            Cancel order
          </button>
        ) : undefined
      }
    >
      {o.status === "cancelled" ? (
        <div className="note" style={{ marginBottom: 16 }}>
          <b>B2Tex cancelled this order</b>
          <div>
            {fd(o.cancelledAt.slice(0, 10))}
            {" · "}
            <bdi data-noi18n>{o.cancelReason}</bdi>
          </div>
        </div>
      ) : null}
      {o.status === "completed" ? <Rating o={o} act={act} /> : null}
      <div className="card colh">
        <span className="colimg big" style={{ ["--h" as string]: String(hueOf(o)) }}>
          <Cover hue={hueOf(o)} />
        </span>
        <div className="colhm">
          <div className="ch" style={{ margin: 0 }}>
            <div>
              <div className="eb" data-noi18n>
                {o.code}
              </div>
              <h2 data-noi18n>{o.title}</h2>
              {o.source.code ? (
                <p className="mut sm">
                  {o.source.kind === "request" ? "Started from request " : "Started from tender "}
                  <Link href={link(o.source.kind === "request" ? "requests" : "tenders", o.source.code)} data-noi18n>
                    {o.source.code}
                  </Link>
                  {" · "}
                  {fd(o.createdAt.slice(0, 10))}
                </p>
              ) : null}
            </div>
            <Pill tone={st[1]}>{st[0]}</Pill>
          </div>
          <div className="colf">
            <div>
              <span>Buyer</span>
              <b data-noi18n>{o.buyer.name}</b>
              <small data-noi18n>{[o.buyer.code, o.buyer.country].filter(Boolean).join(" · ")}</small>
            </div>
            <div>
              <span>Factory</span>
              <b data-noi18n>{o.factory.name}</b>
              <small>
                <TierBadge tier={TIER_OF_STATUS[o.factory.makerStatus]} />
              </small>
            </div>
            <div>
              <span>Delivery and payment</span>
              <b>{o.incoterms || "—"}</b>
              <small>{o.payment || "—"}</small>
            </div>
          </div>
        </div>
        <div className="colk">
          <div>
            <span>Lots</span>
            <b>{o.lots.length}</b>
          </div>
          <div>
            <span>Total quantity</span>
            <b>{pcs(o.quantity)}</b>
          </div>
          <div>
            <span>Order value</span>
            <b>{money(o.value)}</b>
          </div>
          <div>
            <span>Plan end</span>
            <b>{fd(o.planEnd)}</b>
          </div>
          <div className="rk">
            <span>Completion</span>
            <Ring p={o.progress} size={64} />
          </div>
        </div>
      </div>
      <Tabs
        style={{ marginTop: 18 }}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "lots", label: "Lots", count: o.lots.length },
          { id: "docs", label: "Documents" },
          { id: "plan", label: "Production schedule" },
          { id: "hist", label: "Change history" },
        ]}
      />
      {tab === "lots" ? <Lots o={o} /> : tab === "docs" ? <Documents o={o} files={files} onChanged={changed} /> : tab === "plan" ? <Schedule o={o} /> : <HistoryTable data={data} />}
      {tab === "hist" && !events.length ? <div className="card empty">Nothing has changed yet.</div> : null}
    </Page>
  );
}

/* ---------- the buyer's rating ---------- */

/** The buyer's rating of a completed order; the buyer is asked for it while there is none. */
function Rating({ o, act }: { o: Order; act: Act }) {
  const { role } = useRoute();
  const r = o.rating;
  if (!r)
    return role === "buyer" ? (
      <div className="note i ratebar" style={{ marginBottom: 16 }}>
        <div>
          <b>The order is completed. Are you satisfied with the result?</b>
          <div>Rate the order: it takes a minute and helps other buyers choose a factory.</div>
        </div>
        <button type="button" className="btn m s" onClick={() => openRate(act)}>
          <Icon name="star" /> Rate the order
        </button>
      </div>
    ) : (
      <div className="note i" style={{ marginBottom: 16 }}>
        The order is completed. The buyer has not rated it yet.
      </div>
    );
  return (
    <div className="card ratecard" style={{ marginBottom: 16 }}>
      <div className="ch" style={{ margin: 0 }}>
        <div>
          <div className="eb">Buyer’s rating</div>
          <div className="ratepick" style={{ marginTop: 6 }}>
            <Stars value={r.stars} />
            <b>{RATING_TEXT[r.stars]}</b>
          </div>
        </div>
        <span className="sm mut">
          <bdi data-noi18n>{r.by}</bdi>
          {" · "}
          {fd(r.at.slice(0, 10))}
        </span>
      </div>
      {r.comment ? (
        <p style={{ marginTop: 10, whiteSpace: "pre-wrap" }}>
          <bdi data-noi18n>{r.comment}</bdi>
        </p>
      ) : null}
    </div>
  );
}

/* ---------- lots ---------- */

function Lots({ o }: { o: Order }) {
  const { role, link } = useRoute();
  const router = useRouter();
  const rowNav = (url: string) => ({
    onClick: (e: MouseEvent) => !inner(e.target) && router.push(url),
    onKeyDown: (e: KeyboardEvent) => e.key === "Enter" && e.target === e.currentTarget && router.push(url),
  });
  return (
    <div className="lots">
      {o.lots.map((l) => {
        const s = lotStatus(l);
        const pc = lotProgress(l);
        const url = lotHref(link, role, o, l);
        return (
          <div key={l.code} className="lot" tabIndex={0} {...rowNav(url)}>
            <div className="lid">
              <LotImg l={l} />
              <div>
                <b data-noi18n>{l.code}</b>
                <span data-noi18n>{l.name}</span>
                <small data-noi18n>{[l.article, l.colours].filter(Boolean).join(" · ")}</small>
              </div>
            </div>
            <div className="lq">
              <b className="num">{l.quantity.toLocaleString("en-US")}</b>
              <span>pcs</span>
            </div>
            <OtTrack l={l} hrefOf={(i) => lotHref(link, role, o, l, i)} />
            <div className="lpf">
              <div>
                <span>Plan end</span>
                <b>{shortDay(l.plan[STAGE_COUNT - 1])}</b>
              </div>
              <div>
                <span>Fact end</span>
                <b>{l.fact[STAGE_COUNT - 1] ? shortDay(l.fact[STAGE_COUNT - 1]) : "—"}</b>
              </div>
            </div>
            <div className="lst">
              <Pill tone={s[1]}>{s[0]}</Pill>
              <div className="pbar">
                <i style={{ width: `${pc}%` }}></i>
              </div>
              <small className="num">{`${pc}%`}</small>
            </div>
            <Link className="ib" href={url} aria-label="Open lot">
              <Icon name="arrow" />
            </Link>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- documents ---------- */

function Documents({ o, files, onChanged }: { o: Order; files: OrderFile[]; onChanged: (d: OrderDetails) => void }) {
  const { role, link } = useRoute();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/orders/${encodeURIComponent(o.code)}/files`;
  const side = role === "buyer" ? "buyer" : role === "maker" ? "maker" : null;
  const shared = files.filter((f) => !f.lot);
  const canAttach = Boolean(side) && o.status !== "cancelled" && shared.filter((f) => f.side === side).length < ORDER_RULES.maxOrderFiles;

  const attach = async (file: File | undefined) => {
    if (!file || busy) return;
    if (file.size > FILE_RULES.maxBytes) return toast(messageOf(new ApiError(413, "file_too_large")));
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    try {
      onChanged(await api<OrderDetails>(base, { form }));
      toast("File attached");
    } catch (e) {
      toast(messageOf(e));
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  const remove = async (f: OrderFile) => {
    try {
      onChanged(await api<OrderDetails>(`${base}/${f.id}`, { method: "DELETE" }));
      toast("Deleted");
    } catch (e) {
      toast(messageOf(e));
    }
  };

  // Every stage the factory has confirmed, lot by lot.
  const reports = o.lots.flatMap((l) => STAGES.map((_, i) => ({ l, i })).filter((x) => x.i < x.l.stage));

  return (
    <div className="g">
      <div className="card">
        <div className="ch">
          <div>
            <h3>Shared documents</h3>
            <p className="sm mut">The contract, tech packs and anything else both sides need. The buyer and the factory both see them.</p>
          </div>
          {canAttach ? (
            <label className="btn s" style={{ cursor: "pointer" }}>
              <Icon name="upload" /> {busy ? "Uploading…" : "Attach file"}
              <input ref={input} type="file" hidden accept={FILE_RULES.documentAccept} disabled={busy} onChange={(e) => attach(e.target.files?.[0])} />
            </label>
          ) : null}
        </div>
        {shared.length ? (
          <div className="list">
            {shared.map((f) => (
              <FileRow
                key={f.id}
                code={o.code}
                f={f}
                about={
                  <>
                    {SIDE_NAME[f.side]}
                    {" · "}
                    <bdi data-noi18n>{f.uploadedBy}</bdi>
                  </>
                }
                onRemove={f.side === side && o.status !== "cancelled" ? () => remove(f) : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="sm mut">No shared documents yet.</p>
        )}
      </div>
      <div className="card p0">
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>
                <th>Stage report</th>
                <th>Lot</th>
                <th>Confirmation</th>
                <th>Closed</th>
                <th className="r">Files</th>
              </tr>
            </thead>
            <tbody>
              {reports.map(({ l, i }) => (
                <tr key={`${l.code}|${i}`}>
                  <td data-l="Stage report">
                    <Link href={lotHref(link, role, o, l, i)}>
                      <b>{STAGE_DOCS[i][1]}</b>
                    </Link>
                    {l.disputed.includes(i) ? (
                      <>
                        {" "}
                        <Pill tone="no">Discrepancy raised</Pill>
                      </>
                    ) : null}
                  </td>
                  <td data-l="Lot" data-noi18n>
                    {l.code}
                  </td>
                  <td data-l="Confirmation">
                    <LvlBadge n={l.levels[i]} />
                  </td>
                  <td className="num" data-l="Closed">
                    {fd(l.fact[i])}
                  </td>
                  <td className="r num" data-l="Files">
                    {files.filter((f) => f.lot === l.code && f.stage === i).length}
                  </td>
                </tr>
              ))}
              {reports.length ? null : (
                <tr>
                  <td colSpan={5} className="mut">
                    No stage is confirmed yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------- schedule ---------- */

/** Where each stage of a lot starts: the day the stage before it should end; the first on the day the order started. */
const startOf = (l: Lot, i: number, first: string) => (i === 0 ? first : l.plan[i - 1]);

function Schedule({ o }: { o: Order }) {
  const first = o.createdAt.slice(0, 10) || today();
  const ends = o.lots.map((l) => l.plan[STAGE_COUNT - 1]).filter(Boolean);
  if (!o.lots.length || !ends.length) return <div className="card empty">No plan yet.</div>;
  const now = today();
  const lo = [first, now].sort()[0];
  const hi = [...ends, now].sort().pop() as string;
  const span = Math.max(1, daysBetween(lo, hi) + 2);
  const x = (day: string) => ((daysBetween(lo, day) / span) * 100).toFixed(2);
  return (
    <div className="card">
      <div className="gantt">
        {o.lots.map((l) => (
          <div key={l.code} className="gr">
            <b>
              <bdi data-noi18n>{l.code}</bdi>
              <span data-noi18n>{l.name}</span>
            </b>
            <div className="gt">
              {STAGES.map((n, i) => {
                const from = startOf(l, i, first);
                const to = l.plan[i];
                if (!from || !to) return null;
                return <i key={i} className={i < l.stage ? "d" : i === l.stage ? "c" : undefined} style={{ left: `${x(from)}%`, width: `${((Math.max(1, daysBetween(from, to)) / span) * 100).toFixed(2)}%` }} title={`${n}: ${fd(from)} – ${fd(to)}`}></i>;
              })}
              <u style={{ left: `${x(now)}%` }}></u>
            </div>
          </div>
        ))}
      </div>
      <div className="legend" style={{ marginTop: 12 }}>
        <span>
          <i className="lg d"></i>Done
        </span>
        <span>
          <i className="lg c"></i>Current stage
        </span>
        <span>
          <i className="lg"></i>Planned
        </span>
        <span>
          <i className="lg t"></i>Today
        </span>
      </div>
    </div>
  );
}

/* ---------- history ---------- */

function HistoryTable({ data }: { data: OrderDetails }) {
  if (!data.events.length) return null;
  return (
    <div className="card p0">
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              <th>When</th>
              <th>Lot</th>
              <th>What happened</th>
              <th>Old value</th>
              <th>New value</th>
              <th>Author</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {data.events.map((e) => {
              const w = wording(e);
              return (
                <tr key={e.id}>
                  <td className="num" data-l="When">
                    {deadlineText(e.at)}
                  </td>
                  <td data-l="Lot" data-noi18n>
                    {e.lot || "—"}
                  </td>
                  <td data-l="What happened">{w.what}</td>
                  <td className="mut" data-l="Old value">
                    {w.from || "—"}
                  </td>
                  <td data-l="New value">{w.to ? <b>{w.to}</b> : "—"}</td>
                  <td data-l="Author">
                    <bdi data-noi18n>{e.author}</bdi>
                    <div className="sm mut">{SIDE_NAME[e.side]}</div>
                  </td>
                  <td data-l="Reason">{e.reason ? <bdi data-noi18n>{e.reason}</bdi> : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
