"use client";
/**
 * The way from an awarded tender to its order: a link to the order, or, when
 * the order was not started with the award, a button that starts it.
 */
import { useState } from "react";
import Link from "next/link";
import type { OrderDetails } from "@/data/orders";
import { api, messageOf } from "@/core/api";
import { href, useRoute } from "@/core/route";
import { toast } from "@/core/store/ui";
import { trackView } from "./visuals";

export function OrderLink({ tender, order, className = "btn s" }: { tender: string; order: string; className?: string }) {
  const { role, push } = useRoute();
  const [busy, setBusy] = useState(false);
  if (order)
    return (
      <Link className={className} href={href(role, trackView(role), order)}>
        Open order
      </Link>
    );
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const d = await api<OrderDetails>("/api/orders", { body: { tender } });
      push(href(role, trackView(role), d.order.code));
    } catch (e) {
      toast(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <button type="button" className={className} disabled={busy} onClick={start}>
      Start order tracking
    </button>
  );
}
