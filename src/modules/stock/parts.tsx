"use client";
/** Pieces shared by the maker and buyer Stock Place screens. */
import type { ReactNode } from "react";
import type { Role } from "@/data/types";
import { Chat, Pill, Steps } from "@/ui";
import { ESC, escTone } from "./store";
import type { EscrowDeal } from "./types";

/** Escrow stage pill (green from "Received" on). */
export const StagePill = ({ x }: { x: EscrowDeal }) => <Pill tone={escTone(x.st)}>{ESC[x.st]}</Pill>;

/** "Escrow" card with the stage indicator and a note below. */
export function EscrowCard({ x, children }: { x: EscrowDeal; children: ReactNode }) {
  return (
    <div className="card">
      <h3 style={{ marginBottom: 12 }}>Escrow</h3>
      <Steps items={ESC} current={x.st} />
      <p className="sm mut" style={{ marginTop: 10 }}>
        {children}
      </p>
    </div>
  );
}

/** Deal chat card. */
export const DealChat = ({ x, role }: { x: EscrowDeal; role: Role }) => (
  <div className="card">
    <Chat thread={x.chat || "stock"} title={`Chat · ${x.id}`} role={role} />
  </div>
);
