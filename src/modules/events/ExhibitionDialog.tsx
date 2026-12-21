"use client";
/**
 * The form of an event, for B2Tex staff: adding one or changing one. The
 * details, whether it is a partner event (stands and guests go through B2Tex)
 * and how many stands there are, the text about it in up to three languages,
 * and the programme.
 *
 * Data: POST /api/exhibitions; POST /api/exhibitions/{code} { action: "save" }.
 */
import { useState } from "react";
import { CONTENT_LANGS, LANG_NAME, type ContentLang } from "@/data/content";
import { EXHIBITION_DIRECTIONS, EXHIBITION_KINDS, EXHIBITION_RULES, KIND_NAME, type Exhibition, type ExhibitionList, type Session } from "@/data/exhibitions";
import { api, messageOf } from "@/core/api";
import { closeModal, toast } from "@/core/store/ui";
import { Icon, ModalFrame, Select } from "@/ui";
import { cx } from "@/lib/format";
import { FormError } from "@/modules/companies/real";

interface Props {
  /** The event being changed; none when adding. */
  exhibition?: Exhibition;
  /** The language tab of the text to start on. */
  lang: string;
  /** The calendar after saving, and the code of the event saved. */
  onDone: (list: Exhibition[], code: string) => void;
}

export function ExhibitionDialog({ exhibition: x, lang, onDone }: Props) {
  const [name, setName] = useState(x?.name ?? "");
  const [kind, setKind] = useState<string>(x?.kind ?? EXHIBITION_KINDS[0]);
  const [direction, setDirection] = useState(x?.direction || EXHIBITION_DIRECTIONS[0]);
  const [country, setCountry] = useState(x?.country ?? "Uzbekistan");
  const [city, setCity] = useState(x?.city ?? "");
  const [venue, setVenue] = useState(x?.venue ?? "");
  const [organiser, setOrganiser] = useState(x?.organiser ?? "");
  const [startsOn, setStartsOn] = useState(x?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(x?.endsOn ?? "");
  const [partner, setPartner] = useState(x?.partner ?? false);
  const [stands, setStands] = useState(x?.stands ? String(x.stands) : "");
  const [url, setUrl] = useState(x?.url ?? "");
  const [about, setAbout] = useState<Record<ContentLang, string>>({ en: x?.about.en ?? "", ru: x?.about.ru ?? "", uz: x?.about.uz ?? "" });
  const [tab, setTab] = useState<ContentLang>(() => CONTENT_LANGS.find((l) => x?.about[l]) ?? CONTENT_LANGS.find((l) => l === lang) ?? "en");
  const [programme, setProgramme] = useState<Session[]>(x?.programme ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** Wraps a setter so that typing clears the error under the form. */
  const typing =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setError("");
    };
  const session = (i: number, patch: Partial<Session>) => {
    setProgramme((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));
    setError("");
  };

  const save = async () => {
    if (busy) return;
    if (!name.trim()) return setError("Enter the name of the event.");
    if (!country.trim() || !city.trim()) return setError("Enter the country and the city.");
    if (!startsOn || !endsOn) return setError("Set the first and the last day.");
    if (startsOn > endsOn) return setError("The last day must not be earlier than the first day.");
    if (programme.some((s) => !s.title.trim() || !s.day)) return setError("Every session of the programme needs a day and a title.");
    const body = { name, kind, direction, country, city, venue, organiser, startsOn, endsOn, partner, stands: partner ? stands.trim() || 0 : 0, url, about, programme };
    setBusy(true);
    try {
      const answer = x ? await api<ExhibitionList>(`/api/exhibitions/${x.code}`, { body: { action: "save", ...body } }) : await api<ExhibitionList & { code: string }>("/api/exhibitions", { body });
      closeModal();
      onDone(answer.exhibitions, x?.code ?? ("code" in answer ? String(answer.code) : ""));
      toast(x ? "Event saved" : "Draft saved");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={x ? "Edit event" : "New event"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={save}>
            {x ? "Save" : "Save draft"}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld w">
          <label htmlFor="ex-name">
            Event name <em>*</em>
          </label>
          <input className="in" id="ex-name" maxLength={EXHIBITION_RULES.name} placeholder="Textile Expo Uzbekistan 2027" value={name} onChange={(e) => typing(setName)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-kind">Type</label>
          <Select id="ex-kind" value={kind} onChange={typing(setKind)} options={EXHIBITION_KINDS.map((k): [string, string] => [k, KIND_NAME[k]])} />
        </div>
        <div className="fld">
          <label htmlFor="ex-dir">Direction</label>
          <Select id="ex-dir" value={direction} onChange={typing(setDirection)} options={EXHIBITION_DIRECTIONS} />
        </div>
        <div className="fld">
          <label htmlFor="ex-country">
            Country <em>*</em>
          </label>
          <input className="in" id="ex-country" maxLength={EXHIBITION_RULES.place} value={country} onChange={(e) => typing(setCountry)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-city">
            City <em>*</em>
          </label>
          <input className="in" id="ex-city" maxLength={EXHIBITION_RULES.place} value={city} onChange={(e) => typing(setCity)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-venue">Venue</label>
          <input className="in" id="ex-venue" maxLength={EXHIBITION_RULES.venue} placeholder="Uzexpocentre" value={venue} onChange={(e) => typing(setVenue)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-org">Organiser</label>
          <input className="in" id="ex-org" maxLength={EXHIBITION_RULES.organiser} value={organiser} onChange={(e) => typing(setOrganiser)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-from">
            First day <em>*</em>
          </label>
          <input className="in" id="ex-from" type="date" value={startsOn} onChange={(e) => typing(setStartsOn)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-to">
            Last day <em>*</em>
          </label>
          <input className="in" id="ex-to" type="date" min={startsOn || undefined} value={endsOn} onChange={(e) => typing(setEndsOn)(e.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="ex-url">Website</label>
          <input className="in" id="ex-url" placeholder="https://" maxLength={300} value={url} onChange={(e) => typing(setUrl)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ex-partner" style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" id="ex-partner" checked={partner} onChange={(e) => typing(setPartner)(e.target.checked)} />
            <span>B2Tex partner event</span>
          </label>
          <div className="sm mut">Manufacturers ask B2Tex for a stand and buyers register as guests. For any other event the portal shows the organiser’s site.</div>
        </div>
        <div className="fld">
          <label htmlFor="ex-stands">Stands B2Tex gives out</label>
          <input className="in" id="ex-stands" type="number" min={0} max={EXHIBITION_RULES.maxStands} disabled={!partner} value={partner ? stands : ""} onChange={(e) => typing(setStands)(e.target.value)} />
          <div className="sm mut">Leave empty to take no stand requests.</div>
        </div>
        <div className="fld w">
          <label htmlFor="ex-about">About the event</label>
          <div className="chips" style={{ marginBottom: 8 }}>
            {CONTENT_LANGS.map((l) => (
              <button key={l} type="button" className={cx("chip", tab === l && "on")} aria-pressed={tab === l} onClick={() => setTab(l)}>
                {LANG_NAME[l]}
                {about[l].trim() ? " ✓" : ""}
              </button>
            ))}
          </div>
          <textarea className="in" id="ex-about" rows={5} maxLength={EXHIBITION_RULES.about} value={about[tab]} onChange={(e) => typing(setAbout)({ ...about, [tab]: e.target.value })} />
          <div className="sm mut">A reader gets the language of their screen, or the first one written.</div>
        </div>
        <div className="fld w">
          <label>Programme</label>
          {programme.map((s, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "150px 110px minmax(0,1.4fr) minmax(0,1fr) auto", gap: 8, marginBottom: 8 }}>
              <input className="in" type="date" aria-label="Day" value={s.day} onChange={(e) => session(i, { day: e.target.value })} />
              <input className="in" type="time" aria-label="Time" value={s.time} onChange={(e) => session(i, { time: e.target.value })} />
              <input className="in" aria-label="Session" placeholder="Session" maxLength={EXHIBITION_RULES.sessionTitle} value={s.title} onChange={(e) => session(i, { title: e.target.value })} />
              <input className="in" aria-label="Speaker" placeholder="Speaker" maxLength={EXHIBITION_RULES.speaker} value={s.speaker} onChange={(e) => session(i, { speaker: e.target.value })} />
              <button className="ib" type="button" aria-label="Remove session" onClick={() => typing(setProgramme)(programme.filter((_, j) => j !== i))}>
                <Icon name="x" />
              </button>
            </div>
          ))}
          <div>
            <button
              className="btn s"
              type="button"
              disabled={programme.length >= EXHIBITION_RULES.sessions}
              onClick={() => typing(setProgramme)([...programme, { day: programme[programme.length - 1]?.day || startsOn, time: "", title: "", speaker: "" }])}
            >
              <Icon name="plus" /> Add session
            </button>
          </div>
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
