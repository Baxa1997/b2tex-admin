"use client";
/**
 * The sections of a manufacturer's passport, as tabs with a grouped side menu.
 * The same sections are the manufacturer's own page (/maker/profile, where they
 * are edited and every edit waits for a moderator), the moderator's card
 * (/admin/manufacturers/{code}, where the published passport is checked) and
 * what a buyer sees after opening the passport (/buyer/manufacturers/{code}:
 * read-only, published photos, no documents).
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { auditScores, type Audit } from "@/data/audit";
import { FIELD_SETS, type Company, type CompanyField, type FieldSet, type PassportChange } from "@/data/backend";
import type { FactoryPhoto } from "@/data/factories";
import { SECTIONS, type CompanyFile, type SectionKey, type SectionRow, type Sections } from "@/data/passport";
import { Icon, Kv, Note, type RecordTab } from "@/ui";
import { AuditTables, type CheckValue } from "./AuditTables";
import { DocumentsTab, PhotosTab, PublishedPhotos } from "./Files";
import { IecaTable, SectionTable } from "./SectionTable";
import { ChangeTag, ExternalLink, fieldRows } from "./real";

export interface PassportView {
  company: Company;
  /** The published lists. */
  sections: Sections;
  iecaGrades: Record<string, string>;
  /** Edits that are not published yet. */
  change: PassportChange | null;
  files: CompanyFile[];
  audit: Audit;
}

interface Options {
  mode: "maker" | "admin" | "buyer";
  /** Manufacturer: opens the form of a set of fields. */
  onEdit?: (set: FieldSet) => void;
  /** Manufacturer: saves a new version of a list; resolves to "" or the error text. */
  onSaveSection?: (key: SectionKey, rows: SectionRow[]) => Promise<string>;
  /** Moderator: records an audit check. */
  onCheck?: CheckValue;
  /** Moderator: grades an IECA module. */
  onGrade?: (letter: string, grade: string) => void;
  /** Moderator: the company's code, for files added on its behalf. */
  org?: string;
  /** Buyer: the factory's published photos. */
  photos?: FactoryPhoto[];
  /** Manufacturer and moderator: loads the data again after a file was added, checked or removed. */
  onFilesChanged?: () => void;
}

/** The passport's side menu. A moderator's card adds its own group after these. */
export const PASSPORT_GROUPS: [string, string[]][] = [
  ["Overview", ["details", "about"]],
  ["Assessment", ["audit", "ieca"]],
  ["Production", ["cap", "equip", "capab", "wh"]],
  ["Commercial", ["catalog", "certs", "geo"]],
  ["Company", ["team", "tour", "loc"]],
  ["Files", ["photos", "docs"]],
];

/** What each tab holds, to mark the tabs that have edits waiting. */
const TAB_CONTENT: Record<string, { fields?: readonly CompanyField[]; sections?: SectionKey[] }> = {
  details: { fields: FIELD_SETS.details.filter((f) => f !== "about") },
  about: { fields: FIELD_SETS.about, sections: ["tl"] },
  ieca: { sections: ["ieca", "brands"] },
  cap: { fields: FIELD_SETS.capacity },
  equip: { sections: ["equip"] },
  capab: { sections: ["capab"] },
  wh: { sections: ["wh"] },
  catalog: { sections: ["catalog"] },
  certs: { sections: ["certs"] },
  geo: { sections: ["geo"] },
  team: { sections: ["team"] },
  tour: { fields: [...FIELD_SETS.tour, ...FIELD_SETS.legal] },
  loc: { fields: FIELD_SETS.location, sections: ["dirs"] },
};

export function passportTabs(p: PassportView, o: Options): RecordTab[] {
  const { company: c, audit } = p;
  const maker = o.mode === "maker";
  // The manufacturer works on its own edits; a moderator's card shows what is published.
  const change = maker ? p.change : null;
  const rowsOf = (k: SectionKey) => change?.sections[k] ?? p.sections[k];
  const stateOf = (k: SectionKey) => (change && k in change.sections ? change.status : undefined);
  const save = (k: SectionKey) => (o.onSaveSection ? (rows: SectionRow[]) => o.onSaveSection!(k, rows) : undefined);
  // A managed list (certificates) is shown as it is; it is not edited in the passport.
  // `under` is the name of the section the list is the whole content of: a list titled the same does not repeat it.
  const list = (k: SectionKey, under?: string) => <SectionTable def={SECTIONS[k]} rows={rowsOf(k)} state={stateOf(k)} onSave={SECTIONS[k].managed ? undefined : save(k)} noHead={SECTIONS[k].title === under} />;
  const editButton = (set: FieldSet) =>
    o.onEdit ? (
      <button type="button" className="btn s" onClick={() => o.onEdit!(set)}>
        <Icon name="edit" /> Edit
      </button>
    ) : null;
  // `title` is null when the section's name already says it.
  const fields = (title: ReactNode, set: FieldSet, keys: readonly CompanyField[] = FIELD_SETS[set]) => (
    <div className="card">
      {title || o.onEdit ? (
        <div className="ch" style={title ? undefined : { justifyContent: "flex-end" }}>
          {title ? <h3>{title}</h3> : null}
          {editButton(set)}
        </div>
      ) : null}
      <Kv rows={fieldRows(c, keys, change)} cols={3} />
    </div>
  );
  const waiting = (id: string) => {
    const t = TAB_CONTENT[id];
    return Boolean(change && t && ((t.fields ?? []).some((f) => f in change.changes) || (t.sections ?? []).some((s) => s in change.sections)));
  };
  const label = (id: string, text: string): ReactNode =>
    waiting(id) ? (
      <>
        {text} <i className="lbd" title="Changes waiting">•</i>
      </>
    ) : (
      text
    );

  const about = change && "about" in change.changes ? String(change.changes.about ?? "") : c.about;
  const tourUrl = change && "tourUrl" in change.changes ? String(change.changes.tourUrl ?? "") : c.tourUrl;
  const tourText = change && "tourText" in change.changes ? String(change.changes.tourText ?? "") : c.tourText;
  const tourChanged = Boolean(change && ("tourUrl" in change.changes || "tourText" in change.changes));
  const scores = auditScores(audit);
  const photos = p.files.filter((f) => f.kind === "photo").length;
  const filesChanged = o.onFilesChanged ?? (() => undefined);
  // A buyer gets the published photos and never the documents.
  const fileTabs: RecordTab[] =
    o.mode === "buyer"
      ? [{ id: "photos", label: "Photos", count: o.photos?.length ?? 0, content: <PublishedPhotos photos={o.photos ?? []} name={c.name} /> }]
      : [
          { id: "photos", label: "Photos", count: photos, content: <PhotosTab files={p.files} mode={o.mode} org={o.org} onChanged={filesChanged} /> },
          { id: "docs", label: "Documents", count: p.files.length - photos, content: <DocumentsTab files={p.files} mode={o.mode} org={o.org} onChanged={filesChanged} /> },
        ];

  return [
    { id: "details", label: label("details", "Company details"), content: fields(null, "details", TAB_CONTENT.details.fields) },
    {
      id: "about",
      label: label("about", "About & timeline"),
      count: rowsOf("tl").length,
      content: (
        <>
          <div className="card">
            <div className="ch">
              <h3>
                About the company
                {change && "about" in change.changes ? (
                  <>
                    {" "}
                    <ChangeTag status={change.status} />
                  </>
                ) : null}
              </h3>
              {editButton("about")}
            </div>
            <p className="mut" style={{ marginTop: 8, whiteSpace: "pre-line" }}>
              {about ? <bdi data-noi18n>{about}</bdi> : "Not filled in"}
            </p>
          </div>
          {list("tl")}
        </>
      ),
    },
    {
      id: "audit",
      label: "Audit standard",
      count: `${scores.counts.approved}/${scores.counts.total}`,
      content: <AuditTables audit={audit} mode={o.mode} files={p.files} onCheck={o.onCheck} />,
    },
    {
      id: "ieca",
      label: label("ieca", "IECA assessment"),
      count: "A–P",
      content: (
        <>
          <IecaTable def={SECTIONS.ieca} rows={rowsOf("ieca")} grades={p.iecaGrades} state={stateOf("ieca")} onSave={save("ieca")} onGrade={o.onGrade} />
          {list("brands")}
        </>
      ),
    },
    { id: "cap", label: label("cap", "Production capacity"), content: fields("Key figures for B2B order volume and lead time", "capacity") },
    { id: "equip", label: label("equip", "Equipment"), count: rowsOf("equip").length, content: list("equip", "Equipment") },
    { id: "capab", label: label("capab", "Capability blocks"), count: rowsOf("capab").length, content: list("capab", "Capability blocks") },
    { id: "wh", label: label("wh", "Warehouses & stores"), count: rowsOf("wh").length, content: list("wh", "Warehouses & stores") },
    { id: "catalog", label: label("catalog", "Product catalog"), count: rowsOf("catalog").length, content: list("catalog", "Product catalog") },
    {
      id: "certs",
      label: "Certificates",
      count: rowsOf("certs").length,
      content: (
        <>
          {o.mode === "maker" ? (
            <Note style={{ marginBottom: 14 }}>
              {"These are the certificates B2Tex has confirmed. You add, renew and remove them under My certificates."} <Link href="/maker/certificates">Open My certificates</Link>
            </Note>
          ) : o.mode === "admin" ? (
            <Note style={{ marginBottom: 14 }}>
              {"The certificates B2Tex has confirmed for this factory. Factories send them one by one, and each is checked under Certificates."} <Link href="/admin/certificates">Open Certificates</Link>
            </Note>
          ) : null}
          {list("certs")}
        </>
      ),
    },
    { id: "geo", label: label("geo", "Export geography"), count: rowsOf("geo").length, content: list("geo", "Export geography") },
    { id: "team", label: label("team", "Team & contacts"), count: rowsOf("team").length, content: list("team", "Team & contacts") },
    {
      id: "tour",
      label: label("tour", "Virtual tour & legal passport"),
      content: (
        <div className="g g2">
          <div className="card" style={{ background: "linear-gradient(160deg,#0e4744,#012624)" }}>
            <div className="ch">
              <span className="pill">360° virtual tour</span>
              {editButton("tour")}
            </div>
            <h2 style={{ margin: "32px 0 6px" }}>
              Walk through the workshops
              {tourChanged && change ? (
                <>
                  {" "}
                  <ChangeTag status={change.status} />
                </>
              ) : null}
            </h2>
            <p className="mut sm" style={{ whiteSpace: "pre-line" }}>
              {tourText ? <bdi data-noi18n>{tourText}</bdi> : "Tour description"}
            </p>
            <p style={{ marginTop: 14 }}>{tourUrl ? <ExternalLink url={tourUrl} /> : <span className="mut sm">No video link yet</span>}</p>
          </div>
          <div className="card">
            <div className="ch">
              <div>
                <div className="eb">Document</div>
                <h3 style={{ margin: "6px 0 2px" }}>Legal passport</h3>
              </div>
              {editButton("legal")}
            </div>
            <Kv rows={fieldRows(c, FIELD_SETS.legal, change)} style={{ marginTop: 12 }} />
          </div>
        </div>
      ),
    },
    {
      id: "loc",
      label: label("loc", "Location"),
      content: (
        <>
          {fields(null, "location")}
          {list("dirs")}
        </>
      ),
    },
    ...fileTabs,
  ];
}
