"use client";
/**
 * The change history of an order, worded for the screen. The server keeps what
 * happened as a kind with values (see `order_event`); a person's own words are
 * shown as written.
 */
import type { ReactNode } from "react";
import { SIDE_NAME, STAGES, type OrderEvent } from "@/data/orders";
import { fd } from "@/lib/format";
import { deadlineText } from "@/modules/tenders/Brief";
import { pcs } from "./visuals";

const STAGE_KINDS: Partial<Record<OrderEvent["kind"], string>> = {
  stage_closed: "Stage closed",
  plan_changed: "Plan end",
  approved: "Report approved",
  discrepancy: "Discrepancy raised",
  answered: "Discrepancy answered",
  mediated: "B2Tex wrote on the discrepancy",
  resolved: "Discrepancy settled",
  verified: "Verified on site",
};

/** What happened, and what changed from what to what ("" where nothing did). */
export function wording(e: OrderEvent): { what: string; from: string; to: ReactNode } {
  const stage = e.stage >= 0 && e.stage < STAGES.length ? STAGES[e.stage] : "";
  if (e.kind === "order_created") return { what: "Order started", from: "", to: e.newValue ? <bdi data-noi18n>{e.newValue}</bdi> : "" };
  if (e.kind === "order_cancelled") return { what: "Order cancelled", from: "", to: "" };
  if (e.kind === "rated") return { what: "Order rated by the buyer", from: "", to: `${Number(e.newValue) || 0} / 5` };
  if (e.kind === "lot_split") return { what: "Lot split", from: pcs(Number(e.oldValue) || 0), to: pcs(Number(e.newValue) || 0) };
  const what = `${STAGE_KINDS[e.kind] ?? ""}${stage ? " · " + stage : ""}`;
  if (e.kind === "plan_changed") return { what, from: fd(e.oldValue), to: fd(e.newValue) };
  return { what, from: "", to: "" };
}

/** One history line for a narrow card: what happened, by whom and when, and the reason. */
export function EventLine({ e }: { e: OrderEvent }) {
  const w = wording(e);
  return (
    <>
      <b>
        {w.what}
        {w.to ? ": " : null}
        {w.from ? w.from : null}
        {w.from ? " → " : null}
        {w.to}
      </b>
      <span>
        <bdi data-noi18n>{e.author}</bdi>
        {" · "}
        {SIDE_NAME[e.side]}
        {" · "}
        {deadlineText(e.at)}
      </span>
      {e.reason ? (
        <span className="sm" style={{ display: "block" }}>
          <bdi data-noi18n>{e.reason}</bdi>
        </span>
      ) : null}
    </>
  );
}
