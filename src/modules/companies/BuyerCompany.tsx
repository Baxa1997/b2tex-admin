"use client";
/**
 * Buyer → My company (/buyer/company): the company's own profile and the
 * signed-in person's name and position.
 *
 * Data: GET /api/company; "Save" sends the whole form to POST /api/company,
 * which writes what differs at once (no moderation) and adds a line to the
 * history shown at the bottom. A new company name needs a reason.
 */
import { useEffect, useState } from "react";
import { BUYER_TYPES, BUYING, COMPANY_RULES, type CompanyDetails, type CompanyProfile } from "@/data/company";
import { api, messageOf, useApi } from "@/core/api";
import { useAuth } from "@/core/store/auth";
import { toast } from "@/core/store/ui";
import { LoadError, Loading, Page, Select } from "@/ui";
import { cx } from "@/lib/format";
import { CompanyChanges } from "./CompanyChanges";
import { FormError } from "./real";

type Form = { company: CompanyProfile; person: { name: string; position: string } };

const formOf = (d: CompanyDetails): Form => ({ company: d.company, person: { name: d.person.name, position: d.person.position } });

/** [field, label, required, placeholder, input mode] */
const COMPANY_INPUTS: [keyof Omit<CompanyProfile, "buying" | "buyerType" | "about">, string, boolean, string, "text" | "tel" | "url"][] = [
  ["country", "Country", true, "", "text"],
  ["city", "City", false, "", "text"],
  ["website", "Website", false, "novatex.com", "url"],
  ["phone", "Phone", false, "+48 22 000 00 00", "tel"],
  ["telegram", "Telegram", false, "@novatex", "text"],
  ["whatsapp", "WhatsApp", false, "+48 600 000 000", "tel"],
];

export default function BuyerCompany() {
  const me = useAuth((s) => s.me);
  const { data, error, reload, setData } = useApi<CompanyDetails>("/api/company");
  const [form, setForm] = useState<Form | null>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  // The form starts from what is stored, and again after each save.
  useEffect(() => {
    if (data) setForm(formOf(data));
  }, [data]);

  if (!data || !form)
    return (
      <Page live title="My company">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const c = form.company;
  // The company's part is its administrators' to change; everyone changes their own name and position.
  const locked = !me?.user.manager;
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(data));
  const renamed = c.name.trim() !== data.company.name;
  const setCompany = (change: Partial<CompanyProfile>) => {
    setForm({ ...form, company: { ...c, ...change } });
    setProblem("");
  };
  const setPerson = (change: Partial<Form["person"]>) => {
    setForm({ ...form, person: { ...form.person, ...change } });
    setProblem("");
  };

  const save = async () => {
    if (busy || !dirty) return;
    setBusy(true);
    try {
      setData(await api<CompanyDetails>("/api/company", { body: { ...form, reason } }));
      setReason("");
      setProblem("");
      toast("Company profile saved");
      // The top bar shows the company's name and place, and the person's name.
      void useAuth.getState().load();
    } catch (e) {
      setProblem(messageOf(e));
    }
    setBusy(false);
  };

  return (
    <Page
      live
      title="My company"
      sub="Your company's profile on B2Tex. Factories see the company's name and country on your requests, tenders and orders; B2Tex staff see the whole profile."
    >
      <div className="g" style={{ alignContent: "start" }}>
        <div className="card">
          <div className="ch">
            <h3>Company</h3>
            <span className="sm mut" data-noi18n>
              {data.code}
            </span>
          </div>
          {locked ? (
            <p className="sm mut" style={{ marginBottom: 12 }}>
              Only an administrator of your company changes the company's profile. You can change your own name and position below.
            </p>
          ) : null}
          <div className="form">
            <div className="fld">
              <label htmlFor="bc-name">
                Company name <em>*</em>
              </label>
              <input className="in" id="bc-name" maxLength={COMPANY_RULES.nameMax} disabled={locked} value={c.name} onChange={(e) => setCompany({ name: e.target.value })} />
            </div>
            <div className="fld">
              <label htmlFor="bc-type">Company type</label>
              {locked ? <input className="in" id="bc-type" disabled readOnly value={c.buyerType || "—"} /> : <Select id="bc-type" value={c.buyerType} onChange={(buyerType) => setCompany({ buyerType })} placeholder="Not chosen" options={[...BUYER_TYPES]} />}
            </div>
            {COMPANY_INPUTS.map(([key, label, required, placeholder, mode]) => (
              <div key={key} className="fld">
                <label htmlFor={"bc-" + key}>
                  {label}
                  {required ? (
                    <>
                      {" "}
                      <em>*</em>
                    </>
                  ) : null}
                </label>
                <input
                  className="in"
                  id={"bc-" + key}
                  inputMode={mode}
                  maxLength={key === "website" ? COMPANY_RULES.websiteMax : key === "country" || key === "city" ? COMPANY_RULES.placeMax : COMPANY_RULES.phoneMax}
                  placeholder={locked ? undefined : placeholder}
                  disabled={locked}
                  value={c[key]}
                  onChange={(e) => setCompany({ [key]: e.target.value })}
                />
              </div>
            ))}
            <div className="fld w">
              <label>What the company buys</label>
              <div className="chips">
                {BUYING.map(([key, name]) => {
                  const on = c.buying.includes(key);
                  return (
                    <button key={key} type="button" className={cx("chip", on && "on")} aria-pressed={on} disabled={locked} onClick={() => setCompany({ buying: on ? c.buying.filter((k) => k !== key) : BUYING.map(([k]) => k as string).filter((k) => k === key || c.buying.includes(k)) })}>
                      {name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="fld w">
              <label htmlFor="bc-about">About the company</label>
              <textarea className="in" id="bc-about" rows={3} maxLength={COMPANY_RULES.aboutMax} disabled={locked} placeholder={locked ? undefined : "What you sell, where, and what you look for in a supplier"} value={c.about} onChange={(e) => setCompany({ about: e.target.value })} />
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ marginBottom: 14 }}>Contact person</h3>
          <div className="form">
            <div className="fld">
              <label htmlFor="bc-person">
                Full name <em>*</em>
              </label>
              <input className="in" id="bc-person" maxLength={COMPANY_RULES.personMax} value={form.person.name} onChange={(e) => setPerson({ name: e.target.value })} />
            </div>
            <div className="fld">
              <label htmlFor="bc-position">Position</label>
              <input className="in" id="bc-position" maxLength={COMPANY_RULES.personMax} value={form.person.position} onChange={(e) => setPerson({ position: e.target.value })} />
            </div>
            <div className="fld w">
              <label htmlFor="bc-email">Email</label>
              <input className="in" id="bc-email" value={data.person.email} readOnly disabled />
            </div>
          </div>
          <p className="sm mut" style={{ marginTop: 10 }}>
            This is you, the person signed in. The email is your sign-in and cannot be changed here.
          </p>
        </div>

        <div className="card">
          <div className="form">
            <div className="fld w">
              <label htmlFor="bc-why">
                Reason for edit
                {renamed ? (
                  <>
                    {" "}
                    <em>*</em>
                  </>
                ) : null}
              </label>
              <input className="in" id="bc-why" maxLength={COMPANY_RULES.reasonMax} placeholder="e.g. new sourcing contact" value={reason} onChange={(e) => (setReason(e.target.value), setProblem(""))} />
            </div>
          </div>
          <p className="sm mut" style={{ marginTop: 10 }}>
            Changes are saved at once and kept in the history below, which B2Tex staff also read. A new company name needs a reason.
          </p>
          <FormError text={problem} />
          <div className="acts" style={{ marginTop: 14 }}>
            <button type="button" className="btn m" disabled={busy || !dirty} onClick={save}>
              Save
            </button>
            {dirty ? (
              <button type="button" className="btn" disabled={busy} onClick={() => (setForm(formOf(data)), setReason(""), setProblem(""))}>
                Discard changes
              </button>
            ) : null}
          </div>
        </div>

        <CompanyChanges changes={data.changes} empty="Nothing has been changed yet." />
      </div>
    </Page>
  );
}
