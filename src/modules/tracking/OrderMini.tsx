"use client";
/**
 * Compact order tracker for the dashboards: the lots of the order that needs
 * the user most (something waits for them on it), or the newest running one.
 *   import { OrderMini } from "@/modules/tracking/OrderMini";
 *
 * Data: /api/orders, or the list the page has loaded already (`list`). A
 * factory whose section is still closed has no orders.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { lotProgress, lotStatus, type OrderList } from "@/data/orders";
import { messageOf, useApi, type ApiError } from "@/core/api";
import { useRoute } from "@/core/route";
import { Loading, Pill } from "@/ui";
import { LotImg, OtTrack, lotHref, orderHref, trackView } from "./visuals";

const inner = (t: EventTarget) => !!(t as Element).closest?.("a,button");

export function OrderMini({ list }: { /** The orders, when the page holds them already: then they are not loaded again. */ list?: { data?: OrderList; error?: ApiError } }) {
  const { role, link } = useRoute();
  const router = useRouter();
  const own = useApi<OrderList>(list ? null : "/api/orders");
  const { data, error } = list ?? own;
  const running = (data?.orders ?? []).filter((o) => o.status === "contract" || o.status === "production");
  const o = running.find((x) => x.waiting > 0) ?? running[0];

  if (!o)
    return (
      <div className="card">
        <div className="ch">
          <h3>Order tracking</h3>
          <Link className="btn s" href={link(trackView(role))}>
            All orders
          </Link>
        </div>
        {error || data ? <p className="mut">{error ? messageOf(error) : "No orders in production. An order starts when a winner is chosen in a tender."}</p> : <Loading kind="block" />}
      </div>
    );

  return (
    <div className="card">
      <div className="ch">
        <h3>
          {"Order tracking"}
          {" · "}
          <bdi data-noi18n>{o.title}</bdi>
        </h3>
        <Link className="btn s" href={orderHref(link, role, o)}>
          Open order
        </Link>
      </div>
      <div className="lots mini">
        {o.lots.map((l) => {
          const s = lotStatus(l);
          const url = lotHref(link, role, o, l);
          return (
            <div key={l.code} className="lot" tabIndex={0} onClick={(e) => !inner(e.target) && router.push(url)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && router.push(url)}>
              <div className="lid">
                <LotImg l={l} size={40} />
                <div>
                  <b data-noi18n>{l.code}</b>
                  <span data-noi18n>{l.name}</span>
                </div>
              </div>
              <OtTrack l={l} hrefOf={(i) => lotHref(link, role, o, l, i)} />
              <div className="lst">
                <Pill tone={s[1]}>{s[0]}</Pill>
                <small className="num">{`${lotProgress(l)}%`}</small>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default OrderMini;
