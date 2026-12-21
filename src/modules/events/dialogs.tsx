"use client";
/**
 * Dialogs of the reader's Exhibitions: a manufacturer's stand request, a
 * buyer's guest registration, and the list of what the company has asked for.
 * Modals render outside the route context, so links and the role are passed in.
 */
import { useState } from "react";
import Link from "next/link";
import { EXHIBITION_RULES, STAND_AREAS, type Exhibition } from "@/data/exhibitions";
import { closeModal } from "@/core/store/ui";
import { ModalFrame, Select } from "@/ui";
import { FormError } from "@/modules/companies/real";
import { EntryPill, range } from "./parts";

/** Sends the request; answers the error text to show, or "" when it went through. */
type Send = (body: Record<string, unknown>) => Promise<string>;

function useSend(send: Send) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    const problem = await send(body);
    if (problem) {
      setError(problem);
      setBusy(false);
    } else closeModal();
  };
  return { error, busy, run, clear: () => setError("") };
}

/** A manufacturer asks for a stand: the area and a note for the B2Tex manager. */
export function StandDialog({ x, send }: { x: Exhibition; send: Send }) {
  const [size, setSize] = useState(String(STAND_AREAS[0]));
  const [note, setNote] = useState("");
  const { error, busy, run, clear } = useSend(send);
  return (
    <ModalFrame
      title="Request a stand"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={() => run({ action: "ask_stand", area: Number(size), note })}>
            Send request
          </button>
        </>
      }
    >
      <p className="mut" style={{ marginBottom: 12 }}>
        <bdi data-noi18n>{x.name}</bdi>
        {" · "}
        <span className="num">{range(x)}</span>
      </p>
      <div className="form">
        <div className="fld">
          <label htmlFor="es-area">
            Stand area <em>*</em>
          </label>
          <Select id="es-area" value={size} onChange={setSize} options={STAND_AREAS.map((a): [string, string] => [String(a), `${a} m²`])} />
        </div>
        <div className="fld">
          <label>Stands left</label>
          <div className="in" style={{ display: "flex", alignItems: "center" }}>
            <span className="num">{`${x.standsLeft} of ${x.stands}`}</span>
          </div>
        </div>
        <div className="fld w">
          <label htmlFor="es-note">Note for the B2Tex manager</label>
          <textarea
            className="in"
            id="es-note"
            rows={3}
            maxLength={EXHIBITION_RULES.note}
            placeholder="What you will show, a corner stand, equipment you need"
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              clear();
            }}
          />
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        A B2Tex manager confirms the stand and gives you its number, or writes back why not. The price and the payment are agreed with the manager.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}

/** A buyer registers as a guest: how many people come, and a note. */
export function GuestDialog({ x, send }: { x: Exhibition; send: Send }) {
  const [people, setPeople] = useState("1");
  const [note, setNote] = useState("");
  const { error, busy, run, clear } = useSend(send);
  return (
    <ModalFrame
      title="Register as guest"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={() => run({ action: "register", people: people.trim(), note })}>
            Register
          </button>
        </>
      }
    >
      <p className="mut" style={{ marginBottom: 12 }}>
        <bdi data-noi18n>{x.name}</bdi>
        {" · "}
        <span className="num">{range(x)}</span>
      </p>
      <div className="form">
        <div className="fld">
          <label htmlFor="eg-people">
            People coming <em>*</em>
          </label>
          <input
            className="in"
            id="eg-people"
            type="number"
            min={1}
            max={EXHIBITION_RULES.maxPeople}
            value={people}
            onChange={(e) => {
              setPeople(e.target.value);
              clear();
            }}
          />
        </div>
        <div className="fld w">
          <label htmlFor="eg-note">Note for the B2Tex manager</label>
          <textarea
            className="in"
            id="eg-note"
            rows={3}
            maxLength={EXHIBITION_RULES.note}
            placeholder="Which products you look for, factories you would like to meet"
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              clear();
            }}
          />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}

/** "My stand requests" / "My registrations": every event the company has an entry on. */
export function MyEntriesDialog({ items, maker, hrefOf }: { items: Exhibition[]; maker: boolean; hrefOf: (code: string) => string }) {
  const mine = items.filter((x) => x.mine);
  return (
    <ModalFrame title={maker ? "My stand requests" : "My registrations"}>
      {mine.length ? (
        <div className="list">
          {mine.map((x) =>
            x.mine ? (
              <Link key={x.code} className="li" href={hrefOf(x.code)} style={{ textDecoration: "none", color: "inherit" }} onClick={closeModal}>
                <div className="tx">
                  <b data-noi18n>{x.name}</b>
                  <span className="num">{range(x)}</span>
                </div>
                <EntryPill e={x.mine} />
              </Link>
            ) : null
          )}
        </div>
      ) : (
        <p className="mut">{maker ? "No stand requests yet. Open a partner exhibition and request a stand." : "No registrations yet. Open a partner exhibition and register as a guest."}</p>
      )}
    </ModalFrame>
  );
}
