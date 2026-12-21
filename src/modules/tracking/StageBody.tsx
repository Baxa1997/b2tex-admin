"use client";
/**
 * What a stage's report says: the fields the factory filled in, its notes,
 * and on the cutting stage the lays with their bundles. A factory enters a
 * lay, splits it into bundles and confirms it; the buyer sees confirmed lays.
 */
import { useState } from "react";
import { CUTTING, STAGE_FIELDS, type Lay, type Lot, type StageReport } from "@/data/orders";
import { toast } from "@/core/store/ui";
import { fd, fmt } from "@/lib/format";
import { Icon, Pill } from "@/ui";
import { deadlineText } from "@/modules/tenders/Brief";
import { openAddLay, openBundles, type Act } from "./dialogs";
import { Kv3, Tb, pcs } from "./visuals";

const typed = (v: string) => (v ? <bdi data-noi18n>{v}</bdi> : "—");

/** The fields of a report that hold something, and the factory's notes. */
export function ReportFields({ report }: { report: StageReport }) {
  const rows = STAGE_FIELDS[report.stage]
    .filter((f) => report.data[f.key])
    .map((f): [string, React.ReactNode] => {
      const v = report.data[f.key];
      return [f.label, f.kind === "select" ? v : f.kind === "date" ? fd(v) : f.kind === "number" ? fmt(v) : typed(v)];
    });
  if (!rows.length && !report.note) return report.stage === CUTTING ? null : <p className="sm mut">Nothing is entered yet.</p>;
  return (
    <>
      {rows.length ? <Kv3 rows={rows} /> : null}
      {report.note ? (
        <p className="sm" style={{ marginTop: rows.length ? 12 : 0, whiteSpace: "pre-wrap" }}>
          <bdi data-noi18n>{report.note}</bdi>
        </p>
      ) : null}
    </>
  );
}

/** The cutting stage: lays and bundles. `act` is given to a factory while cutting is open. */
export function Cutting({ lot, report, act, buyer }: { lot: Lot; report: StageReport; act?: Act; buyer: boolean }) {
  const lays = report.lays;
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cut = lays.reduce((a, y) => a + y.pieces, 0);
  const bundles = lays.reduce((a, y) => a + y.bundles.length, 0);
  const kg = Math.round(lays.reduce((a, y) => a + (Number(y.fabricKg) || 0), 0) * 10) / 10;

  const run = async (body: Record<string, unknown>, done: string) => {
    if (!act || busy) return;
    setBusy(true);
    toast((await act(body)) || done);
    setBusy(false);
  };

  return (
    <>
      <div className="lsum">
        <div>
          <b className="num">{fmt(cut)}</b>
          <span>pcs cut</span>
        </div>
        <div>
          <b className="num">{lays.length}</b>
          <span>lays</span>
        </div>
        <div>
          <b className="num">{bundles}</b>
          <span>bundles</span>
        </div>
        <div>
          <b className="num">{`${fmt(kg)} kg`}</b>
          <span>fabric used</span>
        </div>
      </div>
      {act ? (
        <div className="otas">
          <button type="button" className="btn m s" onClick={() => openAddLay(Math.max(0, ...lays.map((y) => y.no)) + 1, lot.colours, act)}>
            <Icon name="plus" /> Add lay
          </button>
          <span className="sm mut">Enter a lay, split it into bundles, then confirm it.</span>
        </div>
      ) : null}
      {buyer ? (
        <p className="sm mut" style={{ margin: "4px 0 10px" }}>
          You see only the lays the factory has checked and confirmed.
        </p>
      ) : null}
      <div className="lays">
        {lays.length ? (
          lays.map((y, j) => <LayRow key={y.id} y={y} open={open === y.id || (open === null && j === 0)} onToggle={(isOpen) => setOpen(isOpen ? "" : y.id)} act={act} busy={busy} run={run} />)
        ) : (
          <p className="sm mut">{buyer ? "No confirmed lays yet." : "No lays yet."}</p>
        )}
      </div>
      {lays.length ? (
        <div className="ltot">
          <b>{`Total: ${pcs(cut)}`}</b>
          {lot.quantity > cut && report.status === "progress" ? (
            <>
              {" · "}
              {`${fmt(lot.quantity - cut)} pcs left to cut`}
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function LayRow({ y, open, onToggle, act, busy, run }: { y: Lay; open: boolean; onToggle: (isOpen: boolean) => void; act?: Act; busy: boolean; run: (body: Record<string, unknown>, done: string) => void }) {
  const bs = y.bundles;
  return (
    <div className={open ? "lay open" : "lay"}>
      <button type="button" className="lh" aria-expanded={open} onClick={() => onToggle(open)}>
        <b>{`Lay №${y.no}`}</b>
        <span>{fd(y.date)}</span>
        <span className="num">{y.fabricKg ? `${y.fabricKg} kg` : "—"}</span>
        <span className="num">{`${y.layers} layers`}</span>
        <span className="num">{pcs(y.pieces)}</span>
        <span>{bs.length ? `Bundles ${bs[0].no}–${bs[bs.length - 1].no}` : "No bundles yet"}</span>
        {y.status === "ok" ? <Pill tone="ok">Confirmed</Pill> : bs.length ? <Pill tone="wa">Waiting for check</Pill> : <Pill tone="nt">Bundles pending</Pill>}
        <i className="chev">
          <Icon name="arrow" />
        </i>
      </button>
      {open ? (
        <div className="lb">
          <Kv3
            rows={[
              ["Fabric batch", typed(y.batch)],
              ["Colour", typed(y.colour)],
              ["Width · length", typed([y.width, y.length].filter(Boolean).join(" · "))],
              ["Sizes", typed(y.sizes.map(([s, n]) => `${s} ${n}`).join(" · "))],
              ["Waste, %", typed(y.waste)],
              [
                "Entered by",
                <>
                  <bdi data-noi18n>{y.enteredBy}</bdi>
                  {" · "}
                  {deadlineText(y.enteredAt)}
                </>,
              ],
            ]}
          />
          {y.status === "ok" ? (
            <p className="sm" style={{ margin: "10px 0" }}>
              <i className="okt">
                <Icon name="check2" />
              </i>
              {" "}
              {"Checked and confirmed"}
              {" · "}
              <bdi data-noi18n>{y.confirmedBy}</bdi>
              {" · "}
              {deadlineText(y.confirmedAt)}
            </p>
          ) : null}
          {bs.length ? (
            <>
              <h4 className="oth">{`Bundles · ${bs.length}`}</h4>
              <Tb head={["Bundle", "Size", "Qty, pcs", "Master"]} rows={bs.map((b) => [<b key="n">{`№${b.no}`}</b>, typed(b.size), b.quantity, typed(b.master)])} />
              <p className="sm mut" style={{ marginTop: 6 }}>{`Total in bundles: ${pcs(bs.reduce((a, b) => a + b.quantity, 0))}`}</p>
            </>
          ) : (
            <p className="sm mut" style={{ margin: "10px 0" }}>
              This lay is not split into bundles yet.
            </p>
          )}
          {act && y.status !== "ok" ? (
            <div className="acts" style={{ marginTop: 12 }}>
              <button type="button" className={bs.length ? "btn s" : "btn m s"} onClick={() => openBundles(y, act)}>
                {bs.length ? "Form bundles again" : "Form bundles"}
              </button>
              {bs.length ? (
                <button type="button" className="btn m s" disabled={busy} onClick={() => run({ action: "lay_confirm", lay: y.id }, "Lay confirmed · the buyer can see it now")}>
                  <Icon name="check2" /> Check and confirm lay
                </button>
              ) : null}
              <button type="button" className="btn r s" disabled={busy} onClick={() => run({ action: "lay_remove", lay: y.id }, "Lay removed")}>
                Remove lay
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
