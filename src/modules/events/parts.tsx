"use client";
/** Pieces the reader's Exhibitions and Admin → Events share. */
import type { ReactNode } from "react";
import { GUEST_STATE, PHASE, STAND_STATE, daysUntil, phaseOf, type Entry, type Exhibition } from "@/data/exhibitions";
import { today } from "@/data/orders";
import { Icon, Pill } from "@/ui";
import { fd } from "@/lib/format";
import { LangTag, useScreenLang, versionOf } from "@/modules/news/parts";

/** "16 Mar 2027 – 19 Mar 2027", or one day. */
export const range = (x: Pick<Exhibition, "startsOn" | "endsOn">) => (x.startsOn === x.endsOn ? fd(x.startsOn) : `${fd(x.startsOn)} – ${fd(x.endsOn)}`);

/** Logo initials: the first letters of the first two capitalised words. */
export const initialsOf = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} &]/gu, "")
    .split(/\s+/)
    .filter((w) => /^[\p{Lu}\p{N}]/u.test(w) && w !== "&")
    .slice(0, 2)
    .map((w) => w[0])
    .join("") || name.slice(0, 1).toUpperCase();

export const phaseName = (x: Exhibition) => PHASE[phaseOf(x, today())][0];
export const PhasePill = ({ x }: { x: Exhibition }) => {
  const [label, tone] = PHASE[phaseOf(x, today())];
  return <Pill tone={tone}>{label}</Pill>;
};

/** Where an event is in time, for a reader: cancelled, ended, on now, or how soon it starts. */
export function WhenTag({ x }: { x: Exhibition }) {
  const day = today();
  const phase = phaseOf(x, day);
  if (phase === "cancelled") return <Pill tone="no">Cancelled</Pill>;
  if (phase === "ended") return <Pill tone="nt">Ended</Pill>;
  if (phase === "now") return <Pill tone="ok">On now</Pill>;
  const n = daysUntil(x, day);
  return (
    <span className="evcd">
      <Icon name="clock" />
      <span>{n === 1 ? "Tomorrow" : `In ${n} days`}</span>
    </span>
  );
}

export const entryState = (e: Entry) => (e.kind === "stand" ? STAND_STATE : GUEST_STATE)[e.status];
export const entryName = (e: Entry) => entryState(e)[0];

/** A stand request's or a registration's state, with the stand number once there is one. */
export function EntryPill({ e }: { e: Entry }) {
  const [label, tone] = entryState(e);
  return (
    <Pill tone={tone}>
      {label}
      {e.status === "confirmed" && e.standNo ? (
        <>
          {" · "}
          <bdi data-noi18n>{e.standNo}</bdi>
        </>
      ) : null}
    </Pill>
  );
}

/** "12 m²", not translated. */
export const area = (e: Pick<Entry, "area">): ReactNode => (e.area ? <bdi data-noi18n>{`${e.area} m²`}</bdi> : "—");

/** The text about an event, in the language of the screen or the first it is written in. */
export function AboutCard({ x }: { x: Exhibition }) {
  const lang = useScreenLang();
  const shown = versionOf(x.about, lang);
  return (
    <div className="card">
      <div className="ch">
        <h3>About the event</h3>
        {shown ? <LangTag of={shown.lang} screen={lang} /> : null}
      </div>
      {shown ? (
        <p className="mut" data-noi18n style={{ whiteSpace: "pre-line" }}>
          {shown.text}
        </p>
      ) : (
        <p className="mut">{x.partner ? "The organisers have not added a description yet." : "Organised outside B2Tex. Registration and stand booking happen on the organiser’s site."}</p>
      )}
    </div>
  );
}

/** The programme, in the order it runs. Nothing when it is empty. */
export function ProgrammeCard({ x }: { x: Exhibition }) {
  if (!x.programme.length) return null;
  return (
    <div className="card">
      <h3 style={{ marginBottom: 10 }}>Programme</h3>
      <div className="list">
        {x.programme.map((s, i) => (
          <div key={i} className="li">
            <b className="num" style={{ minWidth: 168, flex: "none", whiteSpace: "nowrap", marginRight: 12 }}>
              {fd(s.day)}
              {s.time ? (
                <>
                  {" · "}
                  <span data-noi18n>{s.time}</span>
                </>
              ) : null}
            </b>
            <div className="tx">
              <b data-noi18n>{s.title}</b>
              {s.speaker ? <span data-noi18n>{s.speaker}</span> : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
