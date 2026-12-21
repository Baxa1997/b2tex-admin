"use client";
/**
 * The "new tender" form for a buyer (/buyer/new-tender, /s2, /s3):
 * 1) the product category, 2) the technical specification, built from the
 * category's template, 3) the tender's terms. Publishing sends it to
 * POST /api/tenders and then attaches the files that were picked.
 *
 * The draft is kept in this browser (see ./store), so it survives moving
 * between the steps and a reload; picked files do not survive a reload.
 */
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { INCOTERMS } from "@/data/requests";
import { FILE_RULES } from "@/data/passport";
import { BUYER_ROLES, COUNTRIES, SAMPLE_TYPES, STANDARDS, TENDER_SLOTS, fieldValue, isTicked, toPrice, type NewTender, type TenderDetails } from "@/data/tenders";
import { ApiError, api, messageOf, useApi } from "@/core/api";
import { Icon, LoadError, Loading, Page } from "@/ui";
import { useRoute, href } from "@/core/route";
import { useAuth } from "@/core/store/auth";
import { refreshCounts } from "@/core/store/counts";
import { toast } from "@/core/store/ui";
import { cx, fd, fmt } from "@/lib/format";
import { FormError } from "@/modules/companies/real";
import { useTenders } from "./store";
import { tendersHref, wizardHref } from "./shared";
import type { TzConditions, TzTemplate } from "./types";

const pad2 = (n: number) => String(n).padStart(2, "0");
const STEPS = ["Category", "Fill in the specification", "Tender conditions"];

export default function TenderWizard() {
  const { rest } = useRoute();
  const userId = useAuth((s) => s.me?.user.id ?? "");
  const owner = useTenders((s) => s.tz.owner);
  const claim = useTenders((s) => s.claimDraft);
  // A draft another user left on this browser is not this user's to continue.
  useEffect(() => {
    if (userId) claim(userId);
  }, [userId, claim]);
  const tpl = useTenders((s) => s.tz.tpl);
  // The categories and their forms, as B2Tex staff keep them (Settings → Tender TZ templates).
  const { data, error, reload } = useApi<{ templates: TzTemplate[] }>("/api/tenders/templates");
  const st = rest[0] === "s3" ? 3 : rest[0] === "s2" ? 2 : 1;
  if (!userId || owner !== userId) return null;
  if (!data)
    return (
      <Page bare live>
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  // A draft whose category is no longer on offer starts again from the choice of category.
  const t = data.templates.find((x) => x.id === tpl);
  if (st > 1 && t) return st === 2 ? <SpecStep t={t} /> : <ConditionsStep t={t} onFormChanged={reload} />;
  return <CategoryStep templates={data.templates} />;
}

/**
 * Shown when B2Tex changed the category's form after the draft was started.
 * The draft keeps its values by position, so the buyer looks the
 * specification over before it can be published.
 */
function FormChanged({ t, step }: { t: TzTemplate; step: 2 | 3 }) {
  const { role } = useRoute();
  const filledFor = useTenders((s) => s.tz.tv);
  const confirm = useTenders((s) => s.setTemplateVersion);
  if (filledFor === (t.version ?? 0)) return null;
  return (
    <div className="tzwarn" role="status" style={{ margin: "0 0 14px" }}>
      <b>B2Tex changed the form of this category after you started.</b>
      <div>Fields may have been added, removed or moved. Check that every value of the specification is in the right place.</div>
      <div style={{ marginTop: 8 }}>
        {step === 2 ? (
          <button type="button" className="btn s" onClick={() => confirm(t.version ?? 0)}>
            I have checked the specification
          </button>
        ) : (
          <Link className="btn s" href={wizardHref(role, 2)}>
            Back to the technical specification
          </Link>
        )}
      </div>
    </div>
  );
}

/** Back button, title block and the 3-step strip (the prototype's tzHead + tzStep). */
function Head({ n, title, sub, badge, back }: { n: number; title: string; sub: ReactNode; badge?: string; back: [string, string] }) {
  const { role } = useRoute();
  return (
    <>
      <Link className="btn s" href={back[0]} style={{ marginBottom: 18 }}>
        {`← ${back[1]}`}
      </Link>
      <div className="tzh">
        <div>
          <div className="eb" style={{ color: "var(--mint)" }}>
            {`New tender / step ${n} of 3`}
          </div>
          <h1>{title}</h1>
          <p className="mut">{sub}</p>
        </div>
        {badge ? <span className="tzbadge">{badge}</span> : null}
      </div>
      <div className="tzst">
        {STEPS.map((l, i) =>
          i + 1 < n ? (
            <Link key={l} href={wizardHref(role, i + 1)} className="done">
              <b>{i + 1}</b>
              {l}
            </Link>
          ) : (
            <div key={l} className={i + 1 === n ? "cur" : undefined}>
              <b>{i + 1}</b>
              {l}
            </div>
          )
        )}
      </div>
    </>
  );
}

/** Numbered section heading inside a wizard card. */
const SecHead = ({ n, title, sub }: { n: string; title: ReactNode; sub: ReactNode }) => (
  <div className="tzsh">
    <span className="tzn">{n}</span>
    <div>
      <h3>{title}</h3>
      <p className="sm mut">{sub}</p>
    </div>
  </div>
);

/** Step 1: choose the product category (template). */
function CategoryStep({ templates }: { templates: TzTemplate[] }) {
  const { role, go } = useRoute();
  const tpl = useTenders((s) => s.tz.tpl);
  const q = useTenders((s) => s.tzq);
  const setQ = useTenders((s) => s.setTzq);
  const pick = useTenders((s) => s.pickTemplate);
  const qq = q.toLowerCase();
  const grp: Record<string, TzTemplate[]> = {};
  templates.filter((x) => !qq || x.path.join(" ").toLowerCase().includes(qq)).forEach((x) => (grp[x.path[0]] = grp[x.path[0]] || []).push(x));
  const groups = Object.entries(grp);

  return (
    <Page bare live>
      <Head
        n={1}
        title="Choose a product category"
        sub="Pick the category of your product. The technical specification form is built from the B2Tex template for that category."
        back={[tendersHref(role), "Back to tenders"]}
      />
      <div className="card" style={{ marginBottom: 16 }}>
        <input className="in" id="tzq" placeholder="Search a category, for example trousers" value={q} aria-label="Search a category" onChange={(e) => setQ(e.target.value)} />
      </div>
      {groups.length ? (
        groups.map(([g, ts]) => (
          <Fragment key={g}>
            <h3 className="oth">{g}</h3>
            <div className="g g3">
              {ts.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className={cx("card tzcat", tpl === x.id && "on")}
                  onClick={() => {
                    pick(x.id, x.version ?? 0);
                    go("new-tender", "s2");
                  }}
                >
                  <span className="sm mut">{x.path.slice(0, -1).join(" / ")}</span>
                  <b>{x.path[x.path.length - 1]}</b>
                  <span className="sm">{`${x.sec.length} sections · sizes ${x.sizes}`}</span>
                  <span className="tzbadge">{`${x.lang} version`}</span>
                </button>
              ))}
            </div>
          </Fragment>
        ))
      ) : (
        <p className="mut">No category found.</p>
      )}
    </Page>
  );
}

/** Step 2: the technical specification built from the template. */
function SpecStep({ t }: { t: TzTemplate }) {
  const { role, go } = useRoute();
  const tz = useTenders((s) => s.tz);
  const files = useTenders((s) => s.files);
  const setFile = useTenders((s) => s.setFile);
  const setValue = useTenders((s) => s.setSpecValue);
  const setCheck = useTenders((s) => s.setSpecCheck);
  const setExtra = useTenders((s) => s.setExtra);
  const saveDraft = useTenders((s) => s.saveDraft);
  const [bad, setBad] = useState<string[]>([]);
  const nf = t.path[t.path.length - 1];

  /** Moves on to the terms once every required field of the specification is filled in. */
  const next = () => {
    const miss = t.sec.flatMap((s, si) => (s.k === "f" ? s.items.flatMap((it, ii) => (it.req && !fieldValue(tz.v, si, ii, it).trim() ? [`tzf${si}-${ii}`] : [])) : []));
    setBad(miss);
    if (miss.length) {
      document.getElementById(miss[0])?.focus();
      toast("Fill in the required fields marked *");
      return;
    }
    saveDraft();
    go("new-tender", "s3");
  };

  return (
    <Page bare live>
      <Head
        n={2}
        title={`Technical specification: ${nf}`}
        sub={
          <>
            {t.path.map((part, i) => (
              <Fragment key={i}>
                {i ? " / " : null}
                {part}
              </Fragment>
            ))}
            {". "}
            {"Form prepared from the B2Tex template."}
          </>
        }
        badge={`${t.lang} version`}
        back={[wizardHref(role), "Back to category choice"]}
      />
      <FormChanged t={t} step={2} />
      <div className="tzg">
        <div className="g" style={{ gap: 14 }}>
          {t.sec.map((s, si) => (
            <section key={si} className="card tzs">
              <SecHead n={pad2(si + 1)} title={s.n} sub={s.d} />
              {s.k === "f" ? (
                <div className="form">
                  {s.items.map((it, ii) => {
                    const id = `tzf${si}-${ii}`;
                    const v = fieldValue(tz.v, si, ii, it);
                    return (
                      <div key={ii} className="fld">
                        <label htmlFor={id}>{`${it.l}${it.req ? " *" : ""}`}</label>
                        {it.t === "select" ? (
                          <select className="in" id={id} value={v} onChange={(e) => setValue(`${si}-${ii}`, e.target.value)}>
                            {(it.o || []).map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className={cx("in", bad.includes(id) && "bad")}
                            id={id}
                            value={v}
                            maxLength={200}
                            placeholder={it.ph || ""}
                            onChange={(e) => {
                              setValue(`${si}-${ii}`, e.target.value);
                              setBad((b) => b.filter((x) => x !== id));
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="tzc">
                  {s.items.map((it, ii) => {
                    const on = isTicked(tz.c, si, ii, it);
                    return (
                      <button key={ii} type="button" className={cx("tzck", on && "on")} aria-pressed={on} onClick={() => setCheck(`${si}-${ii}`, !on)}>
                        <i></i>
                        {it.l}
                      </button>
                    );
                  })}
                </div>
              )}
              {s.files ? (
                <>
                  <div className="tzfiles">
                    {TENDER_SLOTS.map(([slot, name]) => (
                      <label key={slot} className="tzfile">
                        <Icon name="doc" />
                        <span>
                          <b>{name}</b>
                          {files[slot] ? <small data-noi18n>{files[slot]!.name}</small> : <small>PDF, JPEG, PNG, WebP, DOCX or XLSX, up to 10 MB</small>}
                        </span>
                        <input type="file" hidden accept={FILE_RULES.documentAccept} onChange={(e) => setFile(slot, e.target.files?.[0] ?? null)} />
                      </label>
                    ))}
                  </div>
                  <p className="sm mut" style={{ marginTop: 8 }}>
                    The files are attached when you publish the tender; you can add more on its page while it takes proposals.
                  </p>
                  <div className="fld" style={{ marginTop: 12 }}>
                    <label htmlFor="tzx">Additional requirements</label>
                    <textarea className="in" id="tzx" maxLength={2000} placeholder="Add requirements that the template does not have" value={tz.extra} onChange={(e) => setExtra(e.target.value)} />
                  </div>
                </>
              ) : null}
            </section>
          ))}
        </div>
        <aside className="card tzside" id="tzside">
          <SpecSide t={t} onNext={next} />
        </aside>
      </div>
    </Page>
  );
}

/** Step 2 side panel: template summary, draft actions (the prototype's tzSide2). */
function SpecSide({ t, onNext }: { t: TzTemplate; onNext: () => void }) {
  const { go } = useRoute();
  const tz = useTenders((s) => s.tz);
  const saveDraft = useTenders((s) => s.saveDraft);
  const resetDraft = useTenders((s) => s.resetDraft);
  const n = t.sec.reduce((a, s, si) => a + (s.k === "c" ? s.items.filter((it, ii) => isTicked(tz.c, si, ii, it)).length : 0), 0);
  return (
    <>
      <div className="eb">Selected template</div>
      <h3 style={{ margin: "4px 0 12px" }}>{t.path.slice(1).join(" / ")}</h3>
      <div className="tzkv">
        <div>
          <span>Sections</span>
          <b>{t.sec.length}</b>
        </div>
        <div>
          <span>Language</span>
          <b>{t.lang}</b>
        </div>
        <div>
          <span>Sizes</span>
          <b>{t.sizes}</b>
        </div>
        <div>
          <span>Item type</span>
          <b>{t.type}</b>
        </div>
        <div>
          <span>Requirements ticked</span>
          <b>{n}</b>
        </div>
      </div>
      <div className="tzwarn" style={{ margin: "14px 0" }}>
        <b>All fields are editable</b>
        <br />
        You can change the data until the tender is published.
      </div>
      <button
        className="btn"
        type="button"
        style={{ width: "100%", justifyContent: "center" }}
        onClick={() => {
          saveDraft();
          toast("Draft saved");
        }}
      >
        Save draft
      </button>
      {tz.saved ? (
        <>
          <p className="sm" style={{ marginTop: 8 }}>
            <span className="tzdot"></span>
            {` Draft saved · ${tz.saved}`}
          </p>
          <button
            className="lnk"
            type="button"
            onClick={() => {
              resetDraft();
              go("new-tender");
              toast("Draft deleted");
            }}
          >
            Delete draft
          </button>
        </>
      ) : null}
      <button className="btn m" type="button" style={{ width: "100%", justifyContent: "center", marginTop: 12 }} onClick={onNext}>
        Save specification and continue
      </button>
    </>
  );
}

const PAY: [string, string][] = [
  ["post", "Post-payment"],
  ["30/70", "30 / 70"],
  ["50/50", "50 / 50"],
  ["other", "Other"],
];

/** What the form sends: the draft as POST /api/tenders takes it. */
const toBody = (tz: { tpl: string; tv: number; v: Record<string, string>; c: Record<string, boolean>; extra: string; c3: TzConditions }): NewTender => {
  const c = tz.c3;
  const on = (set: Record<string, boolean>) => Object.keys(set).filter((k) => set[k]);
  return {
    template: tz.tpl,
    templateVersion: tz.tv,
    values: tz.v,
    checks: tz.c,
    extra: tz.extra,
    quantity: c.qty,
    targetPrice: c.price,
    deadline: c.dl,
    incoterms: c.inco,
    country: c.country,
    place: c.place,
    mapUrl: c.map,
    standards: on(c.std),
    certificate: c.cert,
    payment: { kind: c.pay, days: c.payDays, text: c.payOther },
    sampleSend: Boolean(c.smpSend),
    sampleAddress: c.smpAddr,
    sampleMeet: Boolean(c.smpMeet),
    sampleDeadline: c.smpDl,
    sampleTypes: on(c.smpType),
    role: c.role,
  };
};

/** Enter / Space on a card-like control (not on inputs inside it). */
const onKey = (fn: () => void) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault();
  fn();
};

/** Step 3: tender conditions (quantity, delivery, payment, samples, role). */
function ConditionsStep({ t, onFormChanged }: { t: TzTemplate; onFormChanged: () => unknown }) {
  const { role, push } = useRoute();
  const c = useTenders((s) => s.tz.c3);
  const setCond = useTenders((s) => s.setCond);
  const toggleSet = useTenders((s) => s.toggleCondSet);
  const resetDraft = useTenders((s) => s.resetDraft);
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  // The draft is cleared once the wizard is left after publishing (clearing it earlier would flash step 1).
  const published = useRef(false);
  useEffect(
    () => () => {
      if (published.current) resetDraft();
    },
    [resetDraft]
  );

  /** Text input bound to a condition; typing clears the error mark. */
  const field = (id: string, k: "qty" | "price" | "dl" | "place" | "map" | "smpDl", extra: { type?: string; placeholder?: string } = {}) => (
    <input
      className={cx("in", bad.includes(id) && "bad")}
      id={id}
      type={extra.type}
      placeholder={extra.placeholder}
      value={c[k]}
      onChange={(e) => {
        setCond(k, e.target.value);
        setBad((b) => b.filter((x) => x !== id));
      }}
    />
  );
  const select = (id: string, k: "inco" | "country" | "cert" | "role", opts: readonly (string | [string, string])[]) => (
    <select className="in" id={id} value={c[k]} onChange={(e) => setCond(k, e.target.value)}>
      {opts.map((o) => {
        const [value, label] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={value} value={value}>
            {label}
          </option>
        );
      })}
    </select>
  );
  const sample = (k: "smpSend" | "smpMeet") => (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).tagName === "INPUT") {
      if (!c[k]) setCond(k, 1);
      return;
    }
    setCond(k, c[k] ? 0 : 1);
  };

  /** The input an error of the server is about, so it can be marked. */
  const INPUT_OF: Record<string, string> = { invalid_quantity: "tz3q", invalid_price: "tz3p", invalid_deadline: "tz3d", place_required: "tz3pl", map_required: "tz3m", invalid_sample_deadline: "tz3sd" };

  const publish = async () => {
    if (progress || published.current) return;
    const req: [string, string][] = [
      ["tz3q", c.qty],
      ["tz3d", c.dl],
      ["tz3pl", c.place],
      ["tz3m", c.map],
    ];
    const miss = req.filter((x) => !String(x[1]).trim()).map((x) => x[0]);
    if (c.price.trim() && !toPrice(c.price)) miss.push("tz3p");
    setBad(miss);
    if (miss.length) {
      document.getElementById(miss[0])?.focus();
      setError(miss[0] === "tz3p" ? messageOf(new ApiError(400, "invalid_price")) : "Fill in the required fields marked *");
      return;
    }
    const { tz, files } = useTenders.getState();
    const picked = Object.entries(files).filter((x): x is [string, File] => x[1] !== null);
    if (picked.some(([, file]) => file.size > FILE_RULES.maxBytes)) return setError(messageOf(new ApiError(413, "file_too_large")));
    setError("");
    setProgress("Publishing…");
    let created: TenderDetails;
    try {
      created = await api<TenderDetails>("/api/tenders", { body: toBody(tz) });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      const field = e instanceof ApiError && typeof e.info.field === "string" ? e.info.field : "";
      if (INPUT_OF[code]) setBad([INPUT_OF[code]]);
      // The form was changed meanwhile: with the new one loaded, the note above asks to check the specification.
      if (code === "form_changed" || code === "invalid_template") void onFormChanged();
      // A field of the specification (step 2) is named; the terms have their own messages.
      setError(field && (code === "field_required" || code === "invalid_field") ? `Check the field: ${field}` : messageOf(e));
      return setProgress("");
    }
    // The tender is published; its files follow one by one, so a file that fails does not lose it.
    const code = created.tender.code;
    let failed = 0;
    for (const [i, [slot, file]] of picked.entries()) {
      setProgress(`Uploading ${i + 1} of ${picked.length}…`);
      const form = new FormData();
      form.append("file", file);
      form.append("slot", slot);
      await api(`/api/tenders/${encodeURIComponent(code)}/files`, { form }).catch(() => failed++);
    }
    published.current = true;
    refreshCounts();
    push(href("buyer", "tenders", code));
    toast(failed ? "Tender published, but some files could not be attached. Add them on the tender's page." : "Tender published · factories can now send proposals");
  };

  return (
    <Page bare live>
      <Head
        n={3}
        title="Tender conditions"
        sub="Set the commercial terms, deadlines, delivery format and sample requirements."
        badge="Specification saved"
        back={[wizardHref(role, 2), "Back to the technical specification"]}
      />
      <FormChanged t={t} step={3} />
      <div className="tzg">
        <div className="g" style={{ gap: 14 }}>
          <section className="card tzs">
            <SecHead
              n="01"
              title="Quantity, price and deadline"
              sub="Quantity is how many pieces you need in total: the factory quotes a price for the whole run. The target price is optional. The deadline starts a countdown for participants. Time is Tashkent time (UTC+5)."
            />
            <div className="form" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}>
              <div className="fld">
                <label htmlFor="tz3q">Quantity, pcs *</label>
                {field("tz3q", "qty", { type: "number", placeholder: "For example, 5,000" })}
              </div>
              <div className="fld">
                <label htmlFor="tz3p">Target price per piece, USD</label>
                {field("tz3p", "price", { placeholder: "Not specified" })}
              </div>
              <div className="fld">
                <label htmlFor="tz3d">Proposal deadline *</label>
                {field("tz3d", "dl", { type: "datetime-local" })}
              </div>
            </div>
            <div className="tzwarn">If you leave the price empty, the tender shows “Target price not set”. Participants see a countdown to the deadline.</div>
          </section>

          <section className="card tzs">
            <SecHead n="02" title="Delivery and standards" sub="Choose the international delivery format and one or more standards." />
            <div className="form">
              <div className="fld">
                <label htmlFor="tz3i">Delivery format *</label>
                {select("tz3i", "inco", INCOTERMS)}
              </div>
              <div className="fld">
                <label htmlFor="tz3c">Destination country *</label>
                {select("tz3c", "country", COUNTRIES)}
              </div>
              <div className="fld">
                <label htmlFor="tz3pl">Delivery place *</label>
                {field("tz3pl", "place", { placeholder: "City, warehouse address" })}
              </div>
              <div className="fld w">
                <label htmlFor="tz3m">Map link to the delivery address *</label>
                {field("tz3m", "map", { placeholder: "https://yandex.uz/maps/… or https://maps.app.goo.gl/…" })}
                <p className="sm tzhint">
                  Open the address in Yandex Maps, Google Maps or 2GIS, press Share and copy the link. The factory sees it in the tender.
                </p>
              </div>
            </div>
            <label className="tzl">Standards</label>
            <div className="tzc">
              {STANDARDS.map((s) => (
                <button key={s} type="button" className={cx("tzck", c.std[s] && "on")} aria-pressed={!!c.std[s]} onClick={() => toggleSet("std", s)}>
                  <i></i>
                  {s}
                </button>
              ))}
            </div>
            <div className="fld" style={{ maxWidth: 420, marginTop: 12 }}>
              <label htmlFor="tz3ce">Certificate required to submit a proposal</label>
              {select("tz3ce", "cert", [["", "No requirement"], ...STANDARDS])}
              <p className="sm mut" style={{ marginTop: 6 }}>
                Only a factory with a valid certificate of this type on its passport, approved by a moderator, can send a proposal.
              </p>
            </div>
          </section>

          <section className="card tzs">
            <SecHead n="03" title="Payment terms" sub="Pick a ready scheme or enter your own terms." />
            <div className="tzpay">
              {PAY.map(([k, l]) => (
                <div
                  key={k}
                  className={cx("tzpc", c.pay === k && "on")}
                  role="radio"
                  aria-checked={c.pay === k}
                  tabIndex={0}
                  onClick={() => setCond("pay", k)}
                  onKeyDown={onKey(() => setCond("pay", k))}
                >
                  <span className="rd"></span>
                  <b>{l}</b>
                  {k === "post" ? (
                    <input className="in" value={c.payDays} placeholder="days" aria-label="Days" onChange={(e) => setCond("payDays", e.target.value)} />
                  ) : k === "other" ? (
                    <input className="in" value={c.payOther} placeholder="Free text" aria-label="Other payment terms" onChange={(e) => setCond("payOther", e.target.value)} />
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="card tzs">
            <SecHead n="04" title="Sample handover" sub="Choose the options that suit you. Press a button again to turn it off." />
            <div className="form">
              <div
                className={cx("tzpc big", !!c.smpSend && "on")}
                role="checkbox"
                aria-checked={!!c.smpSend}
                tabIndex={0}
                onClick={sample("smpSend")}
                onKeyDown={onKey(() => setCond("smpSend", c.smpSend ? 0 : 1))}
              >
                <span className="cb"></span>
                <b>Send the sample</b>
                <input className="in" value={c.smpAddr} placeholder="Address to send the sample to" aria-label="Sample address" onChange={(e) => setCond("smpAddr", e.target.value)} />
              </div>
              <div
                className={cx("tzpc big", !!c.smpMeet && "on")}
                role="checkbox"
                aria-checked={!!c.smpMeet}
                tabIndex={0}
                onClick={sample("smpMeet")}
                onKeyDown={onKey(() => setCond("smpMeet", c.smpMeet ? 0 : 1))}
              >
                <span className="cb"></span>
                <b>Meet in person</b>
                <small className="mut">Address and time are agreed with the factory</small>
              </div>
              <div className="fld w">
                <label htmlFor="tz3sd">Sample deadline</label>
                {field("tz3sd", "smpDl", { type: "datetime-local" })}
              </div>
            </div>
            <label className="tzl">Sample type</label>
            <div className="tzc">
              {SAMPLE_TYPES.map((s) => (
                <button key={s} type="button" className={cx("tzck", c.smpType[s] && "on")} aria-pressed={!!c.smpType[s]} onClick={() => toggleSet("smpType", s)}>
                  <i></i>
                  {s}
                </button>
              ))}
            </div>
          </section>

          <section className="card tzs">
            <SecHead n="05" title="Your role in the order" sub="Who you are in this order. The factory sees your role on the tender card." />
            <div className="fld" style={{ maxWidth: 420 }}>
              <label htmlFor="tz3r">Your role in the order *</label>
              {select(
                "tz3r",
                "role",
                BUYER_ROLES.map((r) => r[0])
              )}
              <p className="sm mut" style={{ marginTop: 6 }} id="tzrd">
                {BUYER_ROLES.find((r) => r[0] === c.role)?.[1]}
              </p>
            </div>
          </section>
        </div>
        <aside className="card tzside" id="tzside">
          <ConditionsSide t={t} c={c} onPublish={publish} progress={progress} error={error} />
        </aside>
      </div>
    </Page>
  );
}

/** Step 3 side panel: summary to check before publishing (the prototype's tzSide3). */
function ConditionsSide({ t, c, onPublish, progress, error }: { t: TzTemplate; c: TzConditions; onPublish: () => void; progress: string; error: string }) {
  const notSet = <span className="mut">Not set</span>;
  const no = (x?: ReactNode) => x || notSet;
  // What the buyer typed is shown as written; the fixed phrases are translated.
  const pay = c.pay === "post" ? (c.payDays ? `Post-payment, ${c.payDays} days` : "Post-payment") : c.pay === "other" ? c.payOther ? <bdi data-noi18n>{c.payOther}</bdi> : "Other" : c.pay.replace("/", " / ");
  const st = Object.keys(c.std).filter((k) => c.std[k]);
  const sty = Object.keys(c.smpType).filter((k) => c.smpType[k]);
  const rows: [string, ReactNode][] = [
    ["Stage", "Tender conditions"],
    ["Quantity", c.qty ? `${fmt(c.qty)} pcs` : no()],
    ["Target price", toPrice(c.price) ? `$${toPrice(c.price)} / pc` : notSet],
    ["Proposal deadline", c.dl ? `${fd(c.dl.slice(0, 10))}, ${c.dl.slice(11)}` : no()],
    ["Delivery format", c.inco],
    ["Destination country", c.country],
    ["Delivery place", c.place ? <bdi data-noi18n>{c.place}</bdi> : no()],
    ["Map address", c.map ? "Added" : no()],
    ["Standards", st.length ? st.join(", ") : <span className="mut">None selected</span>],
    ["Payment", pay],
    ["Sample handover", [c.smpSend ? "Send" : "", c.smpMeet ? "Meeting" : ""].filter(Boolean).join(", ") || no()],
    ["Sample type", sty.length ? sty.join(", ") : no()],
    ["Sample deadline", c.smpDl ? fd(c.smpDl.slice(0, 10)) : no()],
    ["Your role", c.role],
  ];
  return (
    <>
      <div className="eb">Check before publishing</div>
      <h3 style={{ margin: "4px 0 12px" }}>{t.path.join(" / ")}</h3>
      <div className="tzkv">
        {rows.map((r) => (
          <div key={r[0]}>
            <span>{r[0]}</span>
            <b>{r[1]}</b>
          </div>
        ))}
      </div>
      <p className="sm mut" style={{ margin: "12px 0" }}>
        Factories can send proposals until the deadline; you read them after it. The fee is 1% of the order value, due only when you choose a supplier.
      </p>
      <FormError text={error} />
      <button className="btn m" type="button" style={{ width: "100%", justifyContent: "center", marginTop: error ? 10 : 0 }} disabled={Boolean(progress)} onClick={onPublish}>
        <Icon name="send" /> {progress || "Publish tender"}
      </button>
    </>
  );
}
