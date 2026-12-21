"use client";
/**
 * Importing contacts into the Gold Base from a CSV file, for B2Tex staff. The
 * browser reads the file, staff match its columns to the fields of a contact,
 * and the rows go to the server, which checks each one, skips duplicates by
 * email and answers what it added and what it refused.
 *
 * Data: POST /api/gold/import.
 */
import { useState, type DragEvent } from "react";
import { GOLD_FIELDS, GOLD_RULES, type GoldField, type GoldImportAnswer, type GoldList } from "@/data/gold";
import { api, messageFor, messageOf } from "@/core/api";
import { closeModal } from "@/core/store/ui";
import { Icon, ModalFrame, Note } from "@/ui";
import { FormError } from "@/modules/companies/real";

/** A CSV text as rows of cells: quotes, doubled quotes inside them, and "," ";" or a tab between cells. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delimiter = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

/** Which field a column's heading most likely means. The order matters: "job title" is a title, "company name" a company. */
const GUESS: [GoldField, RegExp][] = [
  ["email", /e-?mail|почт/i],
  ["phone", /phone|tel|mobile|телефон/i],
  ["website", /web|site|url|linkedin|сайт/i],
  ["company", /company|organi[sz]ation|компан|kompaniya/i],
  ["title", /title|position|должн|lavozim/i],
  ["buyerType", /type|segment|тип/i],
  ["country", /country|страна|davlat/i],
  ["looksFor", /look|product|interest|categor|товар|mahsulot/i],
  ["volume", /volume|turnover|revenue|объ[её]м|hajm/i],
  ["person", /name|person|contact|имя|фио|ism/i],
];

function guess(headers: string[]): (GoldField | "")[] {
  const used = new Set<GoldField>();
  return headers.map((h) => {
    const field = GUESS.find(([f, re]) => !used.has(f) && re.test(h))?.[0] ?? "";
    if (field) used.add(field);
    return field;
  });
}

interface Parsed {
  name: string;
  headers: string[];
  rows: string[][];
}

export function GoldImportDialog({ onDone }: { onDone: (list: GoldList) => void }) {
  const [file, setFile] = useState<Parsed | null>(null);
  const [map, setMap] = useState<(GoldField | "")[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [shown, setShown] = useState(false);
  const [result, setResult] = useState<GoldImportAnswer | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const read = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    setResult(null);
    const all = parseCsv(await f.text());
    if (all.length < 2) {
      setFile(null);
      return setError("The file needs a heading row and at least one contact under it.");
    }
    const [headers, ...rows] = all;
    setFile({ name: f.name, headers, rows });
    setMap(guess(headers));
  };
  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    void read(e.dataTransfer.files[0]);
  };

  const run = async () => {
    if (busy || !file) return;
    const has = (f: GoldField) => map.includes(f);
    if (!has("buyerType") || !has("country") || !has("company")) return setError("Match the columns for the buyer type, the country and the company.");
    if (file.rows.length > GOLD_RULES.importRows) return setError(messageFor("import_too_large"));
    const rows = file.rows.map((cells) => Object.fromEntries(map.flatMap((field, i) => (field ? [[field, cells[i] ?? ""]] : []))));
    setBusy(true);
    setError("");
    try {
      const answer = await api<GoldImportAnswer>("/api/gold/import", { body: { fileName: file.name, rows, skipDuplicates, shown } });
      setResult(answer);
      onDone(answer);
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  };

  if (result)
    return (
      <ModalFrame
        title="Import finished"
        footer={
          <button className="btn m" type="button" onClick={closeModal}>
            Close
          </button>
        }
      >
        <div className="list">
          {(
            [
              ["Contacts added", result.added],
              ["Duplicates skipped", result.duplicates],
              ["Rows refused", result.failed.length],
            ] as [string, number][]
          ).map(([label, n]) => (
            <div key={label} className="li">
              <div className="tx">
                <b>{label}</b>
              </div>
              <b className="num">{n}</b>
            </div>
          ))}
        </div>
        {result.failed.length ? (
          <>
            <h3 style={{ margin: "16px 0 8px" }}>Rows that were not imported</h3>
            <div className="list">
              {result.failed.map((f, i) => (
                <div key={i} className="li">
                  {f.row ? <b className="num" style={{ minWidth: 64 }}>{`Row ${f.row}`}</b> : null}
                  <div className="tx">
                    <span>{messageFor(f.error)}</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="sm mut" style={{ marginTop: 10 }}>
              Correct these rows in the file and import it again: the contacts already added are skipped as duplicates.
            </p>
          </>
        ) : null}
        {result.added && !shown ? <Note style={{ marginTop: 14 }}>The new contacts are hidden. Open each one and press “Show to factories” once you have checked it.</Note> : null}
      </ModalFrame>
    );

  return (
    <ModalFrame
      title="Import contacts"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy || !file} onClick={run}>
            <Icon name="upload" /> {busy ? "Importing…" : "Import"}
          </button>
        </>
      }
    >
      <p className="sm mut" style={{ marginBottom: 12 }}>
        {`A CSV file with a heading row, up to ${GOLD_RULES.importRows} contacts. Each contact needs a buyer type, a country, a company and an email, a phone or a website.`}
      </p>
      <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        <input type="file" id="gbf" accept=".csv,text/csv" style={{ display: "none" }} onChange={(e) => void read(e.target.files?.[0])} />
        <Icon name="upload" />
        <b>Drop a file or click to choose</b>
        <span className="sm mut">Columns are matched to Gold Base fields below</span>
        {file ? (
          <span className="sm">
            <bdi data-noi18n>{file.name}</bdi>
            {" · "}
            {file.rows.length === 1 ? "1 contact" : `${file.rows.length} contacts`}
          </span>
        ) : null}
      </label>
      {file ? (
        <>
          <div className="scroll" style={{ marginTop: 14 }}>
            <table className="stack">
              <thead>
                <tr>
                  <th>Column in file</th>
                  <th>Gold Base field</th>
                  <th>Sample</th>
                </tr>
              </thead>
              <tbody>
                {file.headers.map((h, i) => (
                  <tr key={i}>
                    <td data-l="Column in file" data-noi18n>
                      {h || "—"}
                    </td>
                    <td data-l="Gold Base field">
                      <select
                        className="in"
                        style={{ minHeight: 34, fontSize: 13.5 }}
                        aria-label="Gold Base field"
                        value={map[i] ?? ""}
                        onChange={(e) => {
                          const value = (GOLD_FIELDS.find(([f]) => f === e.target.value)?.[0] ?? "") as GoldField | "";
                          // A field is fed by one column: choosing it here frees it elsewhere.
                          setMap(map.map((m, j) => (j === i ? value : value && m === value ? "" : m)));
                          setError("");
                        }}
                      >
                        <option value="">Skip</option>
                        {GOLD_FIELDS.map(([f, label]) => (
                          <option key={f} value={f}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="mut" data-l="Sample" data-noi18n>
                      {file.rows[0]?.[i] || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="acts" style={{ marginTop: 12, flexWrap: "wrap" }}>
            <label className="sm" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} /> Skip duplicates by email
            </label>
            <label className="sm" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> Show the new contacts to factories at once
            </label>
          </div>
        </>
      ) : null}
      <FormError text={error} />
    </ModalFrame>
  );
}
