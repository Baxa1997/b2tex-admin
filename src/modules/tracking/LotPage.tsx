"use client";
/**
 * A lot: its 11-stage tracker, the stage picked with its report, plan and
 * fact by stage, the change history and what the confirmation levels mean.
 * URL: /{role}/{view}/OR-0003/LOT-0007, or .../LOT-0007/s4 for stage 4.
 *
 * Data: /api/orders/{code}/lots/{lot}.
 */
import Link from "next/link";
import { LEVEL_TEXT, STAGES, STAGE_COUNT, lotProgress, lotStatus, today, type LotDetails } from "@/data/orders";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { fd } from "@/lib/format";
import { Icon, LoadError, Loading, Page, Pill } from "@/ui";
import { openEditLot, openPlan, openSplitLot, type Act } from "./dialogs";
import { EventLine } from "./History";
import { StagePanel } from "./StagePanel";
import { LotImg, LvlBadge, OtTrack, Ring, lotHref, orderHref, pcs, shortDay } from "./visuals";

export function LotPage({ code, lotCode, stage }: { code: string; lotCode: string; stage: number | null }) {
  const { role, link, push } = useRoute();
  const path = `/api/orders/${encodeURIComponent(code)}/lots/${encodeURIComponent(lotCode)}`;
  const { data, error, reload, setData } = useApi<LotDetails>(path);
  const back = (
    <Link className="back" href={orderHref(link, role, { code })}>
      {"← "}
      <bdi data-noi18n>{code}</bdi>
    </Link>
  );

  if (!data)
    return (
      <Page live eyebrow={back} title={error?.status === 404 ? "Item not found" : "Lot"} sub={error?.status === 404 ? "It may have been removed or renamed." : undefined}>
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { order: o, lot: l, reports, events } = data;
  const changed = (d: LotDetails) => {
    setData(d);
    refreshCounts();
  };
  const act: Act = async (body) => {
    try {
      const d = await api<LotDetails>(path, { body });
      changed(d);
      // Closing a stage opens the next one: show it.
      if (body.action === "close" && d.lot.stage < STAGE_COUNT) push(lotHref(link, role, o, l, d.lot.stage));
      return "";
    } catch (e) {
      // Something changed meanwhile: show what is true now.
      void reload();
      return messageOf(e);
    }
  };
  const i = stage != null ? stage : Math.min(l.stage, STAGE_COUNT - 1);
  const st = lotStatus(l);
  const hrefOf = (j?: number) => lotHref(link, role, o, l, j);
  const maker = role === "maker" && o.status !== "cancelled";
  const now = today();

  return (
    <Page
      live
      eyebrow={back}
      title={
        <>
          <bdi data-noi18n>{l.code}</bdi>
          {" · "}
          <bdi data-noi18n>{l.name}</bdi>
        </>
      }
      actions={
        maker && l.stage === 0 ? (
          <>
            <button type="button" className="btn s" onClick={() => openEditLot(l, act)}>
              <Icon name="edit" /> Edit lot
            </button>
            {l.quantity > 1 ? (
              <button type="button" className="btn s" onClick={() => openSplitLot(l, act)}>
                Split lot
              </button>
            ) : null}
          </>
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
      <div className="card lth">
        <div className="lid">
          <LotImg l={l} size={64} />
          <div>
            <b data-noi18n>{l.name}</b>
            <span data-noi18n>{[l.article, l.colours].filter(Boolean).join(" · ") || l.code}</span>
            <small>
              {pcs(l.quantity)}
              {" · "}
              <bdi data-noi18n>{`${o.buyer.name} → ${o.factory.name}`}</bdi>
            </small>
          </div>
        </div>
        <div className="colk" style={{ border: 0, padding: 0, margin: 0 }}>
          <div>
            <span>Status</span>
            <Pill tone={st[1]}>{st[0]}</Pill>
          </div>
          <div>
            <span>Plan end</span>
            <b>{fd(l.plan[STAGE_COUNT - 1])}</b>
          </div>
          <div>
            <span>Fact end</span>
            <b>{l.fact[STAGE_COUNT - 1] ? fd(l.fact[STAGE_COUNT - 1]) : "—"}</b>
          </div>
          <div className="rk">
            <span>Progress</span>
            <Ring p={lotProgress(l)} size={58} />
          </div>
        </div>
        <div className="otwrap">
          <OtTrack l={l} big sel={i} hrefOf={hrefOf} />
        </div>
      </div>
      <div className="g g-73" style={{ marginTop: 16, alignItems: "start" }}>
        <div>
          <StagePanel key={`${l.code}|${i}`} role={role} order={o} lot={l} report={reports[i]} act={act} onChanged={changed} />
        </div>
        <aside className="g">
          <div className="card">
            <div className="ch" style={{ marginBottom: 8 }}>
              <h3>Plan and fact</h3>
              {(maker || (role === "admin" && o.status !== "cancelled")) && l.stage < STAGE_COUNT ? (
                <button type="button" className="btn s" onClick={() => openPlan(l, Math.max(i, l.stage), act, role === "admin")}>
                  Change the plan
                </button>
              ) : null}
            </div>
            <div className="pft">
              {STAGES.map((n, j) => (
                <Link key={j} href={hrefOf(j)} className={j === i ? "on" : undefined}>
                  <span>
                    {`${j + 1}. `}
                    {n}
                  </span>
                  <b>{shortDay(l.plan[j])}</b>
                  <b className={(l.fact[j] && l.fact[j] > l.plan[j]) || (j === l.stage && l.plan[j] < now) ? "late" : undefined}>{l.fact[j] ? shortDay(l.fact[j]) : "—"}</b>
                </Link>
              ))}
            </div>
            <p className="sm mut" style={{ marginTop: 8 }}>
              The planned end of each stage, and the day it was closed.
            </p>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Change history</h3>
            <div className="list">
              {events.slice(0, 8).map((e) => (
                <div key={e.id} className="li" style={{ alignItems: "flex-start" }}>
                  <div className="tx">
                    <EventLine e={e} />
                  </div>
                </div>
              ))}
              {events.length ? null : <p className="sm mut">Nothing has changed yet.</p>}
            </div>
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Confirmation levels</h3>
            <div className="g" style={{ gap: 8 }}>
              {[1, 2, 3].map((n) => (
                <div key={n}>
                  <LvlBadge n={n} />
                  <p className="sm mut" style={{ marginTop: 4 }}>
                    {LEVEL_TEXT[n]}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </Page>
  );
}
