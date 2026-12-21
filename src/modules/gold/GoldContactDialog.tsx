"use client";
/**
 * The form of a Gold Base contact, for B2Tex staff: adding one by hand or
 * changing one. The upper part is what every audited factory sees; the lower
 * part is shown to a factory only once it has opened the contact.
 *
 * Data: POST /api/gold; POST /api/gold/{code} { action: "save" }.
 */
import { useState } from "react";
import { GOLD_RULES, GOLD_SOURCES, SOURCE_NAME, type GoldContact, type GoldList, type GoldValues } from "@/data/gold";
import { api, messageOf } from "@/core/api";
import { closeModal, toast } from "@/core/store/ui";
import { ModalFrame, Select } from "@/ui";
import { FormError } from "@/modules/companies/real";

interface Props {
  /** The contact being changed; none when adding. */
  contact?: GoldContact;
  /** The list after saving, and the code of the contact saved. */
  onDone: (list: GoldList, code: string) => void;
}

export function GoldContactDialog({ contact: x, onDone }: Props) {
  const [v, setV] = useState<GoldValues>({
    buyerType: x?.buyerType ?? "",
    country: x?.country ?? "",
    looksFor: x?.looksFor ?? "",
    volume: x?.volume ?? "",
    company: x?.company ?? "",
    person: x?.person ?? "",
    title: x?.title ?? "",
    email: x?.email ?? "",
    phone: x?.phone ?? "",
    website: x?.website ?? "",
  });
  const [checkedOn, setCheckedOn] = useState(x?.checkedOn ?? "");
  const [source, setSource] = useState<string>(x?.source ?? GOLD_SOURCES[0]);
  const [shown, setShown] = useState(x?.shown ?? true);
  const [note, setNote] = useState(x?.note ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (field: keyof GoldValues) => (value: string) => {
    setV((all) => ({ ...all, [field]: value }));
    setError("");
  };
  const input = (field: keyof GoldValues, id: string, placeholder?: string) => (
    <input className="in" id={id} maxLength={GOLD_RULES[field]} placeholder={placeholder} value={v[field]} onChange={(e) => set(field)(e.target.value)} />
  );

  const save = async () => {
    if (busy) return;
    if (!v.buyerType.trim() || !v.country.trim() || !v.company.trim()) return setError("Fill in the buyer type, the country and the company.");
    if (!v.email.trim() && !v.phone.trim() && !v.website.trim()) return setError("Give at least one way to reach the buyer: an email, a phone or a website.");
    const body = { ...v, checkedOn, source, shown, note };
    setBusy(true);
    try {
      const answer = x ? await api<GoldList>(`/api/gold/${x.code}`, { body: { action: "save", ...body } }) : await api<GoldList & { code: string }>("/api/gold", { body });
      closeModal();
      onDone(answer, x?.code ?? ("code" in answer ? String(answer.code) : ""));
      toast("Contact saved");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={x ? "Edit contact" : "New contact"}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <div className="eb w">What every audited factory sees</div>
        <div className="fld w">
          <label htmlFor="gc-type">
            Buyer type <em>*</em>
          </label>
          {input("buyerType", "gc-type", "Retail chain, 140 stores")}
          <div className="sm mut">Say what kind of buyer it is without naming it.</div>
        </div>
        <div className="fld">
          <label htmlFor="gc-country">
            Country <em>*</em>
          </label>
          {input("country", "gc-country")}
        </div>
        <div className="fld">
          <label htmlFor="gc-volume">Annual volume</label>
          {input("volume", "gc-volume", "$4.2M")}
        </div>
        <div className="fld">
          <label htmlFor="gc-looks">Looks for</label>
          {input("looksFor", "gc-looks", "Basic knitwear, kids")}
        </div>
        <div className="fld">
          <label htmlFor="gc-checked">Last verified</label>
          <input
            className="in"
            id="gc-checked"
            type="date"
            value={checkedOn}
            onChange={(e) => {
              setCheckedOn(e.target.value);
              setError("");
            }}
          />
          <div className="sm mut">Today when left empty.</div>
        </div>
        <div className="eb w" style={{ marginTop: 6 }}>
          Shown once a factory opens the contact
        </div>
        <div className="fld">
          <label htmlFor="gc-company">
            Company <em>*</em>
          </label>
          {input("company", "gc-company")}
        </div>
        <div className="fld">
          <label htmlFor="gc-person">Contact person</label>
          {input("person", "gc-person")}
        </div>
        <div className="fld">
          <label htmlFor="gc-title">Job title</label>
          {input("title", "gc-title", "Head of sourcing")}
        </div>
        <div className="fld">
          <label htmlFor="gc-email">Email</label>
          {input("email", "gc-email", "name@company.com")}
        </div>
        <div className="fld">
          <label htmlFor="gc-phone">Phone</label>
          {input("phone", "gc-phone")}
        </div>
        <div className="fld">
          <label htmlFor="gc-web">Website</label>
          {input("website", "gc-web", "https://")}
        </div>
        <div className="eb w" style={{ marginTop: 6 }}>
          For B2Tex staff
        </div>
        <div className="fld">
          <label htmlFor="gc-source">Source</label>
          <Select id="gc-source" value={source} onChange={setSource} options={GOLD_SOURCES.map((s): [string, string] => [s, SOURCE_NAME[s]])} />
        </div>
        <div className="fld">
          <label htmlFor="gc-shown" style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" id="gc-shown" checked={shown} onChange={(e) => setShown(e.target.checked)} />
            <span>Shown to factories</span>
          </label>
          <div className="sm mut">A hidden contact stays with the factories that have opened it.</div>
        </div>
        <div className="fld w">
          <label htmlFor="gc-note">Internal note</label>
          <textarea className="in" id="gc-note" rows={2} maxLength={GOLD_RULES.note} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
