"use client";
/**
 * Production track / order tracking (maker /maker/tracking, buyer
 * /buyer/tracking, admin /admin/orders):
 *   /{role}/{view}                        the asker's orders
 *   /{role}/{view}/OR-0003                an order
 *   /{role}/{view}/OR-0003/LOT-0007       a lot, at the stage it is at
 *   /{role}/{view}/OR-0003/LOT-0007/s4    a lot, at stage 4
 */
import { STAGE_COUNT } from "@/data/orders";
import { useRoute } from "@/core/route";
import { LotPage } from "./LotPage";
import { OrderPage } from "./OrderPage";
import { TrackList } from "./TrackList";

/** "s4" -> stage index 3; anything else -> null (the stage the lot is at). */
const stageOf = (seg?: string) => {
  const m = seg?.match(/^s(\d+)$/i);
  return m ? Math.max(0, Math.min(STAGE_COUNT - 1, Number(m[1]) - 1)) : null;
};

export default function ProductionTrack() {
  const { rest } = useRoute();
  const [code, lot, stage] = rest;
  if (code && lot) return <LotPage key={`${code}|${lot}`} code={code.toUpperCase()} lotCode={lot.toUpperCase()} stage={stageOf(stage)} />;
  if (code) return <OrderPage key={code} code={code.toUpperCase()} />;
  return <TrackList />;
}
