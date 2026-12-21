"use client";
/**
 * The page of one request, for all three panels:
 *   buyer  (/buyer/requests/{code})  what it sent, the factory's answer, the chat, "Place order" on an offer
 *   maker  (/maker/requests/{code})  the buyer's brief, the chat, "Offer terms", "Decline", "Confirm order"
 *   admin  (/admin/requests/{code})  the same, read-only
 *
 * Data: GET /api/requests/{code}, asked again every 15 seconds while the page
 * is open (ucode cannot push to a browser). Reading marks the request as read.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { DECLINE_REASONS, PAYMENTS, REQUEST_RULES, SPEC_FIELDS, STATUS_FOR, piecesIn, requestFileUrl, type RequestDetails, type RequestFile } from "@/data/requests";
import { money, priceText, toPrice } from "@/data/tenders";
import { FILE_RULES, fileSize } from "@/data/passport";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { href, useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, Kv, LoadError, Loading, ModalFrame, Page, Pill, Select } from "@/ui";
import { FormError, day, typed } from "@/modules/companies/real";
import { pcs, trackView } from "@/modules/tracking/visuals";
import { Conversation } from "./Conversation";

export type RequestMode = "buyer" | "maker" | "admin";

const POLL_MS = 15_000;

export function RequestPage({ code, mode, onChanged }: { code: string; mode: RequestMode; onChanged: () => void }) {
  const { role, view, link } = useRoute();
  const path = `/api/requests/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<RequestDetails>(path);
  const back = link("requests");
  const backLabel = navLabel(role, view);
  const status = data?.request.status;

  // New messages: ask again while the page is open and in front. A declined request does not change any more.
  useEffect(() => {
    if (!status || status === "declined") return;
    const timer = setInterval(() => document.visibilityState === "visible" && void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [status, reload]);

  // What was just read is no longer waiting: the menu badge and the list follow.
  const seen = `${data?.request.code ?? ""}:${data?.messages.length ?? 0}:${status ?? ""}`;
  const changed = useRef(onChanged);
  useEffect(() => {
    changed.current = onChanged;
  });
  useEffect(() => {
    if (!seen.startsWith(":")) {
      refreshCounts();
      changed.current();
    }
  }, [seen]);

  const backLink = (
    <Link className="back" href={back}>
      {`← ${backLabel}`}
    </Link>
  );
  if (!data)
    return (
      <Page live eyebrow={backLink} title={error?.status === 404 ? "Item not found" : "Request"} sub={error?.status === 404 ? "It may have been removed or renamed." : undefined}>
        {error?.status === 404 ? null : error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { request: r, messages, files } = data;
  const side = mode === "admin" ? "staff" : mode;
  const open = r.status !== "declined";
  // Once an order has started, the terms it was made on stay; the chat goes on.
  const ordered = r.status === "ordered";
  const [statusText, tone] = STATUS_FOR[mode === "buyer" ? "buyer" : "maker"][r.status];

  /** Runs an action on the request; the answer is the page's new state. Resolves to "" or the error text. */
  const act = async (body: Record<string, unknown>) => {
    try {
      setData(await api<RequestDetails>(path, { body }));
      return "";
    } catch (e) {
      return messageOf(e);
    }
  };

  const brief: [string, ReactNode][] = [
    ...SPEC_FIELDS.filter(([key]) => r.spec[key]).map(([key, label]): [string, ReactNode] => [label, typed(r.spec[key])]),
    ["Quantity", r.quantity],
    ["Incoterms", r.incoterms || "—"],
    ["Payment", r.payment || "—"],
    [mode === "maker" ? "Received" : "Sent", day(r.createdAt)],
    ...(mode === "buyer" ? [] : ([["Sent by", typed(r.buyer.contact)]] as [string, ReactNode][])),
  ];
  const buyerLine = [r.buyer.name, r.buyer.country].filter(Boolean).join(", ");

  return (
    <Page
      live
      eyebrow={
        <>
          {backLink}
          {` · ${r.code}`}
        </>
      }
      title={<bdi data-noi18n>{r.product}</bdi>}
      sub={
        <>
          {mode === "buyer" ? null : (
            <>
              {"Buyer: "}
              <bdi data-noi18n>{buyerLine}</bdi>
            </>
          )}
          {mode === "admin" ? " · " : null}
          {mode === "maker" ? null : (
            <>
              {"Factory: "}
              {mode === "buyer" && r.factory.code ? (
                <Link href={`/buyer/manufacturers/${r.factory.code}`} data-noi18n>
                  {r.factory.name}
                </Link>
              ) : (
                <bdi data-noi18n>{r.factory.name}</bdi>
              )}
            </>
          )}
        </>
      }
      actions={
        <>
          <Pill tone={tone}>{statusText}</Pill>
          {mode === "maker" && open && !ordered ? (
            <>
              <button className={r.status === "ordering" ? "btn" : "btn m"} type="button" onClick={() => openModal(<OfferDialog details={data} onSend={(offer) => act({ action: "offer", ...offer })} />)}>
                {r.offer ? "Change offer" : "Offer terms"}
              </button>
              <button className="btn r" type="button" onClick={() => openModal(<DeclineDialog onDecline={(reason) => act({ action: "decline", reason })} />)}>
                Decline
              </button>
            </>
          ) : null}
        </>
      }
    >
      <div className="g g-73">
        <div className="g" style={{ alignContent: "start" }}>
          {r.status === "declined" ? (
            <div className="note">
              <Icon name="x" />
              <div>
                <b>{mode === "buyer" ? "The factory declined this request" : "Request declined"}</b>
                <div>
                  {/* One of the usual reasons is translated; the factory's own words are shown as written. */}
                  {(DECLINE_REASONS as readonly string[]).includes(r.declineReason) ? r.declineReason : <bdi data-noi18n>{r.declineReason}</bdi>}
                </div>
              </div>
            </div>
          ) : null}
          <OrderCard details={data} mode={mode} act={act} reload={reload} />
          {r.offer ? (
            <div className="card">
              <div className="ch">
                <h3>{mode === "buyer" ? "Offer from the factory" : mode === "maker" ? "Your offer" : "The factory's offer"}</h3>
                <span className="sm mut">
                  {`Sent ${day(r.offer.at)}`}
                  {r.offer.by ? " · " : null}
                  {r.offer.by ? <bdi data-noi18n>{r.offer.by}</bdi> : null}
                </span>
              </div>
              <Kv
                cols={3}
                rows={[
                  ["Price", typed(r.offer.price)],
                  ["Lead time", typed(r.offer.leadTime)],
                  ["Payment", r.offer.payment || "—"],
                ]}
              />
              {r.offer.note ? (
                <p className="mut" style={{ marginTop: 12, whiteSpace: "pre-line" }}>
                  <bdi data-noi18n>{r.offer.note}</bdi>
                </p>
              ) : null}
              {mode === "buyer" && r.status === "offer" ? (
                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
                  <button className="btn m" type="button" onClick={() => openModal(<PlaceOrderDialog details={data} onPlace={(order) => act({ action: "order", ...order })} />)}>
                    Place order
                  </button>
                  <div className="sm mut">You name the pieces, the price and the days. The order starts once the factory confirms them.</div>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="card">
            <h3 style={{ marginBottom: 14 }}>{mode === "maker" ? "Brief from buyer" : "Brief"}</h3>
            <Kv rows={brief} cols={3} />
          </div>
          <Files code={r.code} files={files} side={side} open={open} onChanged={setData} />
        </div>
        <div className="g" style={{ alignContent: "start" }}>
          <div className="card">
            <Conversation
              title={mode === "buyer" ? "Chat with the factory" : mode === "maker" ? "Chat with buyer" : "Chat of the buyer and the factory"}
              messages={messages}
              side={side}
              closed={!open}
              onSend={mode === "admin" ? undefined : (text) => act({ action: "message", text })}
            />
          </div>
        </div>
      </div>
    </Page>
  );
}

/* ---------- files ---------- */

function Files({ code, files, side, open, onChanged }: { code: string; files: RequestFile[]; side: "buyer" | "maker" | "staff"; open: boolean; onChanged: (d: RequestDetails) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState("");
  const mine = files.filter((f) => f.side === side).length;
  const canAttach = side !== "staff" && open && mine < REQUEST_RULES.maxFiles;
  const base = `/api/requests/${encodeURIComponent(code)}/files`;

  const attach = async (list: FileList | null) => {
    const picked = Array.from(list ?? []).slice(0, REQUEST_RULES.maxFiles - mine);
    let problem = "";
    for (const [i, file] of picked.entries()) {
      setProgress(`Uploading ${i + 1} of ${picked.length}…`);
      if (file.size > FILE_RULES.maxBytes) {
        problem = messageOf(new ApiError(413, "file_too_large"));
        continue;
      }
      const form = new FormData();
      form.append("file", file);
      try {
        onChanged(await api<RequestDetails>(base, { form }));
      } catch (e) {
        problem = messageOf(e);
      }
    }
    setProgress("");
    if (input.current) input.current.value = "";
    toast(problem || (picked.length === 1 ? "File attached" : "Files attached"));
  };
  const remove = async (f: RequestFile) => {
    try {
      onChanged(await api<RequestDetails>(`${base}/${f.id}`, { method: "DELETE" }));
      toast("Deleted");
    } catch (e) {
      toast(messageOf(e));
    }
  };

  return (
    <div className="card">
      <div className="ch">
        <h3>Files</h3>
        {canAttach ? (
          <label className="btn s" style={{ cursor: "pointer" }}>
            <Icon name="upload" /> {progress || "Attach file"}
            <input ref={input} type="file" multiple hidden accept={FILE_RULES.documentAccept} disabled={Boolean(progress)} onChange={(e) => attach(e.target.files)} />
          </label>
        ) : null}
      </div>
      {files.length ? (
        <div className="list">
          {files.map((f) => (
            <div key={f.id} className="li">
              <div className="ico">
                <Icon name="doc" />
              </div>
              <div className="tx">
                <b data-noi18n>{f.fileName}</b>
                <span>
                  {f.side === "buyer" ? "Buyer" : "Factory"}
                  {" · "}
                  <bdi data-noi18n>{fileSize(f.size)}</bdi>
                  {" · "}
                  {day(f.createdAt)}
                </span>
              </div>
              <a className="btn s" href={requestFileUrl(code, f)} target="_blank" rel="noopener noreferrer">
                Open file
              </a>
              {f.side === side && open ? (
                <button type="button" className="btn s r" aria-label="Delete" onClick={() => remove(f)}>
                  <Icon name="x" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="sm mut">{!open ? "No files were attached." : side === "buyer" ? "No files yet. Attach a tech pack or reference photos." : "No files yet."}</p>
      )}
      {/* What may be attached: only for a side that still can. */}
      {side === "staff" || !open ? null : <p className="sm mut" style={{ marginTop: 12 }}>{`PDF, JPEG, PNG, WebP, DOCX or XLSX, up to 10 MB each · ${mine} of ${REQUEST_RULES.maxFiles}`}</p>}
    </div>
  );
}

/* ---------- an order on the offer ---------- */

type Act = (body: Record<string, unknown>) => Promise<string>;

/**
 * The order the buyer placed on the offer: waiting for the factory (the buyer
 * can change or withdraw it, the factory confirms it), or started, with the
 * way to its page.
 */
function OrderCard({ details, mode, act, reload }: { details: RequestDetails; mode: RequestMode; act: Act; reload: () => unknown }) {
  const { role } = useRoute();
  const r = details.request;
  const o = r.order;
  const [busy, setBusy] = useState(false);
  if (!o) return null;
  const started = r.status === "ordered";

  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await act({ action: "order_withdraw" });
    setBusy(false);
    if (problem) void reload();
    toast(problem || "Order withdrawn");
  };
  /** The factory agrees to the numbers on its screen. If the buyer has changed them meanwhile, the page shows the new ones. */
  const confirm = async () => {
    const problem = await act({ action: "order_confirm", quantity: o.quantity, unitPrice: o.unitPrice, leadDays: o.leadDays });
    if (problem) void reload();
    return problem;
  };

  return (
    <div className="card">
      <div className="ch">
        <h3>{started ? "Order started" : mode === "buyer" ? "Your order" : mode === "maker" ? "Order from the buyer" : "Order placed by the buyer"}</h3>
        <span className="sm mut">
          {started ? `Confirmed ${day(o.confirmedAt)}` : `Placed ${day(o.placedAt)}`}
          {(started ? o.confirmedBy : o.placedBy) ? " · " : null}
          {(started ? o.confirmedBy : o.placedBy) ? <bdi data-noi18n>{started ? o.confirmedBy : o.placedBy}</bdi> : null}
        </span>
      </div>
      <Kv cols={3} rows={orderRows(details)} />
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
        {started && o.code ? (
          <Link className="btn m" href={href(role, trackView(role), o.code)}>
            Open order
          </Link>
        ) : null}
        {!started && mode === "buyer" ? (
          <>
            <button className="btn s" type="button" onClick={() => openModal(<PlaceOrderDialog details={details} onPlace={(order) => act({ action: "order", ...order })} />)}>
              Change order
            </button>
            <button className="btn s r" type="button" disabled={busy} onClick={withdraw}>
              Withdraw
            </button>
          </>
        ) : null}
        {!started && mode === "maker" ? (
          <button className="btn m" type="button" onClick={() => openModal(<ConfirmOrderDialog details={details} onConfirm={confirm} />)}>
            Confirm order
          </button>
        ) : null}
        <div className="sm mut">
          {started
            ? "Its production is followed stage by stage on the order's page. This chat stays open."
            : mode === "buyer"
              ? "Waiting for the factory to confirm these numbers. Until then you can change or withdraw the order."
              : mode === "maker"
                ? "Confirming starts an order with these numbers. To agree other numbers, write to the buyer in the chat."
                : "Waiting for the factory to confirm these numbers."}
        </div>
      </div>
    </div>
  );
}

/** The numbers of the order, as both sides read them. */
function orderRows(details: RequestDetails): [string, ReactNode][] {
  const o = details.request.order;
  if (!o) return [];
  return [
    ["Quantity", pcs(o.quantity)],
    ["Price per piece", priceText(o.unitPrice)],
    ["Order amount", money(o.quantity * Number(o.unitPrice))],
    ["Days to shipping", String(o.leadDays)],
  ];
}

/** The buyer's order in numbers. The offer's own price and lead time are free text, shown above the fields. */
function PlaceOrderDialog({ details, onPlace }: { details: RequestDetails; onPlace: (order: { quantity: string; unitPrice: string; leadDays: string }) => Promise<string> }) {
  const r = details.request;
  const o = r.order;
  const [quantity, setQuantity] = useState(o ? String(o.quantity) : piecesIn(r.quantity) ? String(piecesIn(r.quantity)) : "");
  const [unitPrice, setUnitPrice] = useState(o?.unitPrice ?? "");
  const [leadDays, setLeadDays] = useState(o ? String(o.leadDays) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pieces = piecesIn(quantity);
  const price = toPrice(unitPrice);
  /** What the server said about the last attempt goes once the buyer types again. */
  const typing = (set: (v: string) => void, v: string) => {
    set(v);
    setError("");
  };

  const place = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await onPlace({ quantity, unitPrice, leadDays });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast(o ? "Order changed" : "Order sent to the factory");
  };

  return (
    <ModalFrame
      title={o ? "Change order" : "Place order"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={place}>
            {o ? "Save order" : "Send to the factory"}
          </button>
        </>
      }
    >
      {r.offer ? (
        <p className="sm mut" style={{ marginBottom: 12 }}>
          {"The factory's offer: "}
          <bdi data-noi18n>{[r.offer.price, r.offer.leadTime].filter(Boolean).join(" · ")}</bdi>
        </p>
      ) : null}
      <div className="form">
        <div className="fld">
          <label htmlFor="po-qty">
            Quantity, pcs <em>*</em>
          </label>
          <input className="in" id="po-qty" inputMode="numeric" maxLength={12} placeholder="5,000" value={quantity} onChange={(e) => typing(setQuantity, e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="po-price">
            Price per piece, $ <em>*</em>
          </label>
          <input className="in" id="po-price" inputMode="decimal" maxLength={12} placeholder="2.80" value={unitPrice} onChange={(e) => typing(setUnitPrice, e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="po-days">
            Days to shipping <em>*</em>
          </label>
          <input className="in" id="po-days" inputMode="numeric" maxLength={4} placeholder="45" value={leadDays} onChange={(e) => typing(setLeadDays, e.target.value)} />
        </div>
        <div className="fld">
          <label>Order amount</label>
          <div className="in" style={{ background: "transparent" }} data-noi18n>
            {pieces && price ? money(pieces * Number(price)) : "—"}
          </div>
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        Nothing starts until the factory confirms these numbers. Delivery and payment terms stay as in the request and the offer. No payment is taken here.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/** The factory reads the numbers once more and agrees to them. */
function ConfirmOrderDialog({ details, onConfirm }: { details: RequestDetails; onConfirm: () => Promise<string> }) {
  const r = details.request;
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    const problem = await onConfirm();
    closeModal();
    toast(problem || "Order started");
  };

  return (
    <ModalFrame
      title="Confirm order"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={confirm}>
            Confirm order
          </button>
        </>
      }
    >
      <Kv cols={3} rows={[...orderRows(details), ["Incoterms", r.incoterms || "—"], ["Payment", r.offer?.payment || r.payment || "—"]]} />
      <p className="sm mut" style={{ marginTop: 12 }}>
        An order with these numbers starts for you and the buyer. Its stages are planned over the days to shipping; you can move the plan later, with a reason.
      </p>
    </ModalFrame>
  );
}

/* ---------- the factory's answers ---------- */

/** The factory's terms: price and lead time, payment and a note. Sending again replaces them. */
function OfferDialog({ details, onSend }: { details: RequestDetails; onSend: (offer: { price: string; leadTime: string; payment: string; note: string }) => Promise<string> }) {
  const o = details.request.offer;
  const [price, setPrice] = useState(o?.price ?? "");
  const [leadTime, setLeadTime] = useState(o?.leadTime ?? "");
  const [payment, setPayment] = useState<string>(o?.payment || details.request.payment || PAYMENTS[0]);
  const [note, setNote] = useState(o?.note ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (busy) return;
    if (!price.trim()) return setError(messageOf(new ApiError(400, "price_required")));
    if (!leadTime.trim()) return setError(messageOf(new ApiError(400, "lead_time_required")));
    setBusy(true);
    const problem = await onSend({ price, leadTime, payment, note });
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Offer with terms sent");
  };

  return (
    <ModalFrame
      title={o ? "Change offer" : "Offer terms"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={send}>
            Send offer
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="of-price">
            Price <em>*</em>
          </label>
          <input className="in" id="of-price" maxLength={80} placeholder="e.g. $2.80 per piece, FOB" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="of-lead">
            Lead time <em>*</em>
          </label>
          <input className="in" id="of-lead" maxLength={80} placeholder="e.g. 30 days after the deposit" value={leadTime} onChange={(e) => setLeadTime(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="of-pay">Payment</label>
          <Select id="of-pay" value={payment} onChange={setPayment} options={[...new Set([payment, ...PAYMENTS])]} />
        </div>
        <div className="fld w">
          <label htmlFor="of-note">Note for the buyer</label>
          <textarea className="in" id="of-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is included, what the price depends on" />
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        The buyer sees these terms on the request. No escrow here: you agree the deal with the buyer yourselves.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

const OTHER = "other";

/** Decline with a reason the buyer reads: one of the usual ones, or the factory's own words. */
function DeclineDialog({ onDecline }: { onDecline: (reason: string) => Promise<string> }) {
  const [pick, setPick] = useState<string>(DECLINE_REASONS[0]);
  const [own, setOwn] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const decline = async () => {
    if (busy) return;
    const reason = pick === OTHER ? own.trim() : pick;
    if (!reason) return setError(messageOf(new ApiError(400, "reason_required")));
    setBusy(true);
    const problem = await onDecline(reason);
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast("Request declined · reason sent");
  };

  return (
    <ModalFrame
      title="Decline request"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn r" type="button" disabled={busy} onClick={decline}>
            Decline
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="dr">
            Reason <em>*</em>
          </label>
          <Select id="dr" value={pick} onChange={setPick} options={[...DECLINE_REASONS.map((x): [string, string] => [x, x]), [OTHER, "Another reason"]]} />
        </div>
        {pick === OTHER ? (
          <div className="fld w">
            <label htmlFor="dr-own">Your reason</label>
            <input className="in" id="dr-own" maxLength={200} value={own} onChange={(e) => setOwn(e.target.value)} />
          </div>
        ) : null}
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        The buyer reads the reason. A declined request is closed for both sides.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}
