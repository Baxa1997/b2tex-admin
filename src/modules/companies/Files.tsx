"use client";
/**
 * A company's uploaded files: production photos and documents (with the
 * evidence sent for audit indicators). The manufacturer uploads and removes;
 * a moderator approves or sends back with a comment.
 *
 * Files are private: the browser gets them only from /api/files/{id}, which
 * checks who is asking. See admin/src/server/files.ts.
 */
import { useRef, useState } from "react";
import type { FactoryPhoto } from "@/data/factories";
import { DOC_TYPES, FILE_RULES, docTypeName, fileSize, fileUrl, type CompanyFile, type FileStatus } from "@/data/passport";
import type { Tone } from "@/data/types";
import { ApiError, api, messageOf } from "@/core/api";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { Icon, ModalFrame, Pill, Select } from "@/ui";
import { openGallery } from "@/modules/map/Gallery";
import { CommentDialog, FormError, day } from "./real";

export type FilesMode = "maker" | "admin";

const PHOTO_STATUS: Record<FileStatus, [string, Tone]> = { pending: ["On moderation", "wa"], approved: ["Published", "ok"], rejected: ["Rejected", "no"] };
const DOC_STATUS: Record<FileStatus, [string, Tone]> = { pending: ["Pending check", "wa"], approved: ["Verified", "ok"], rejected: ["Needs correction", "no"] };

interface TabProps {
  files: CompanyFile[];
  mode: FilesMode;
  /** B2Tex staff: the company the files are added to (its code or id). */
  org?: string;
  /** Called after anything changed, to load the list again. */
  onChanged: () => void;
}

/** Sends one file. Resolves to "" or to the text of the error. */
async function upload(fields: Record<string, string>, file: File): Promise<string> {
  if (file.size > FILE_RULES.maxBytes) return messageOf(new ApiError(413, "file_too_large"));
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v) form.append(k, v);
  form.append("file", file);
  try {
    await api("/api/files", { form });
    return "";
  } catch (e) {
    return messageOf(e);
  }
}

async function moderate(f: CompanyFile, action: "approve" | "reject", comment: string, done: string, onChanged: () => void) {
  try {
    await api(`/api/admin/files/${f.id}`, { body: { action, comment } });
    toast(done);
    onChanged();
  } catch (e) {
    toast(messageOf(e));
  }
}

function confirmDelete(f: CompanyFile, onChanged: () => void) {
  const remove = async () => {
    closeModal();
    try {
      await api(`/api/files/${f.id}`, { method: "DELETE" });
      toast("Deleted");
      onChanged();
    } catch (e) {
      toast(messageOf(e));
    }
  };
  openModal(
    <ModalFrame
      title={f.kind === "photo" ? "Delete photo?" : "Delete document?"}
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn r" onClick={remove}>
            Delete
          </button>
        </>
      }
    >
      <p className="mut">The file will be removed for good.</p>
    </ModalFrame>
  );
}

const rejectDialog = (f: CompanyFile, onChanged: () => void) =>
  openModal(<CommentDialog title={f.kind === "photo" ? "Reject the photo" : "Return the document"} label="What the factory must fix" action={f.kind === "photo" ? "Reject" : "Return"} onSubmit={(comment) => moderate(f, "reject", comment, "Returned to the factory with a comment", onChanged)} />);

/* ---------- photos ---------- */

export function PhotosTab({ files, mode, org, onChanged }: TabProps) {
  const photos = files.filter((f) => f.kind === "photo");
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState("");
  const room = FILE_RULES.maxPhotos - photos.length;
  const pending = photos.filter((f) => f.status === "pending");

  const onPick = async (list: FileList | null) => {
    const picked = Array.from(list ?? []).slice(0, Math.max(0, room));
    if (!picked.length) return;
    let failed = "";
    let sent = 0;
    for (const [i, file] of picked.entries()) {
      setProgress(`Uploading ${i + 1} of ${picked.length}…`);
      const problem = await upload({ kind: "photo", org: org ?? "" }, file);
      if (problem) failed = problem;
      else sent++;
    }
    setProgress("");
    if (input.current) input.current.value = "";
    toast(failed ? failed : sent === 1 ? (mode === "admin" ? "Photo added" : "Photo sent for moderation") : mode === "admin" ? `${sent} photos added` : `${sent} photos sent for moderation`);
    if (sent) onChanged();
  };

  const approveAll = async () => {
    for (const f of pending) await api(`/api/admin/files/${f.id}`, { body: { action: "approve" } }).catch(() => null);
    toast("Photos published");
    onChanged();
  };

  return (
    <div className="card">
      <div className="ch">
        <div>
          <h3>Production photos</h3>
          <p className="sm mut" style={{ marginTop: 4 }}>
            {mode === "maker" ? "New photos are published only after moderation." : "Photos the factory sent. Published ones are shown on its passport."}
          </p>
        </div>
        <div className="acts">
          {mode === "admin" && pending.length > 1 ? (
            <button type="button" className="btn s" onClick={approveAll}>
              Publish all
            </button>
          ) : null}
          {room > 0 ? (
            <label className="btn s m" style={{ cursor: "pointer" }}>
              <Icon name="upload" /> {progress || "Upload photos"}
              <input ref={input} type="file" accept={FILE_RULES.photoAccept} multiple hidden disabled={Boolean(progress)} onChange={(e) => onPick(e.target.files)} />
            </label>
          ) : null}
        </div>
      </div>
      {photos.length ? (
        <div className="g g3">
          {photos.map((f) => (
            <figure key={f.id} style={{ margin: 0, display: "grid", gap: 8 }}>
              <a className="photo" href={fileUrl(f)} target="_blank" rel="noopener noreferrer" aria-label="Open photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind the session, not a public asset */}
                <img src={fileUrl(f, { thumb: true })} alt="" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
              </a>
              <figcaption style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Pill tone={PHOTO_STATUS[f.status][1]}>{PHOTO_STATUS[f.status][0]}</Pill>
                <span className="sm mut" style={{ marginRight: "auto" }}>
                  {day(f.createdAt)}
                </span>
                {mode === "admin" && f.status !== "approved" ? (
                  <button type="button" className="btn s m" onClick={() => moderate(f, "approve", "", "Photo published", onChanged)}>
                    Publish
                  </button>
                ) : null}
                {mode === "admin" && f.status !== "rejected" ? (
                  <button type="button" className="btn s" onClick={() => rejectDialog(f, onChanged)}>
                    Reject
                  </button>
                ) : null}
                <button type="button" className="btn s r" aria-label="Delete" onClick={() => confirmDelete(f, onChanged)}>
                  <Icon name="x" />
                </button>
              </figcaption>
              {f.comment ? (
                <p className="sm" style={{ color: "var(--red)" }}>
                  <bdi data-noi18n>{f.comment}</bdi>
                </p>
              ) : null}
            </figure>
          ))}
        </div>
      ) : (
        <div className="empty">No photos yet. Show the workshops, the equipment and the warehouse.</div>
      )}
      <p className="sm mut" style={{ marginTop: 12 }}>{`JPEG, PNG or WebP, up to 10 MB each · ${photos.length} of ${FILE_RULES.maxPhotos}`}</p>
    </div>
  );
}

/**
 * A factory's published photos, as a buyer sees them: a grid that opens the
 * full-screen viewer. The page must mount <GalleryViewer /> (modules/map/Gallery).
 */
export function PublishedPhotos({ photos, name }: { photos: FactoryPhoto[]; name: string }) {
  return (
    <div className="card">
      <div className="ch">
        <h3>Production photos</h3>
        {photos.length ? <span className="sm mut">Checked by a B2Tex moderator before publishing</span> : null}
      </div>
      {photos.length ? (
        <div className="g g3">
          {photos.map((p, i) => (
            <figure key={p.id} style={{ margin: 0, display: "grid", gap: 8 }}>
              <button type="button" className="photo" aria-label="Open photo" onClick={() => openGallery({ name, photos }, i)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind the session, not a public asset */}
                <img src={fileUrl(p, { thumb: true })} alt="" loading="lazy" />
              </button>
              <figcaption className="sm mut">
                {p.title ? <bdi data-noi18n>{p.title}</bdi> : null}
                {p.title ? " · " : null}
                {day(p.createdAt)}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="empty">The factory has not published photos yet.</div>
      )}
    </div>
  );
}

/* ---------- documents ---------- */

export function DocumentsTab({ files, mode, org, onChanged }: TabProps) {
  const docs = files.filter((f) => f.kind !== "photo");
  // A company cannot remove what is already on record: verified documents and audit evidence.
  const removable = (f: CompanyFile) => mode === "admin" || (f.kind === "document" && f.status !== "approved");
  return (
    <div className="card">
      <div className="ch">
        <div>
          <p className="sm mut">
            {mode === "maker" ? "Documents for verification and audit. Only B2Tex moderators see them." : "Documents the factory sent for verification and audit, and the evidence for audit indicators."}
          </p>
        </div>
        <button type="button" className="btn s m" onClick={() => openModal(<UploadDialog org={org} mode={mode} onChanged={onChanged} />)}>
          <Icon name="upload" /> Upload document
        </button>
      </div>
      {docs.length ? (
        <div className="scroll">
          <table className="stack">
            <thead>
              <tr>
                <th>Document</th>
                <th>Type</th>
                <th>Uploaded</th>
                <th>Status</th>
                <th className="r">
                  <span className="vh">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {docs.map((f) => (
                <tr key={f.id}>
                  <td data-l="Document">
                    <b data-noi18n>{f.title || f.fileName}</b>
                    <div className="sm mut" data-noi18n>{`${f.fileName} · ${fileSize(f.size)}`}</div>
                  </td>
                  <td data-l="Type">{f.kind === "evidence" ? "Audit evidence" : docTypeName(f.docType)}</td>
                  <td data-l="Uploaded">
                    {day(f.createdAt)}
                    <div className="sm mut" data-noi18n>
                      {f.uploadedBy}
                    </div>
                  </td>
                  <td data-l="Status">
                    <Pill tone={DOC_STATUS[f.status][1]}>{DOC_STATUS[f.status][0]}</Pill>
                    {f.comment ? (
                      <div className="sm" style={{ color: "var(--red)", marginTop: 4 }}>
                        <bdi data-noi18n>{f.comment}</bdi>
                      </div>
                    ) : null}
                  </td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <a className="btn s" href={fileUrl(f)} target="_blank" rel="noopener noreferrer">
                      Open file
                    </a>{" "}
                    {mode === "admin" && f.status !== "approved" ? (
                      <>
                        <button type="button" className="btn s m" onClick={() => moderate(f, "approve", "", "Document verified", onChanged)}>
                          Verify
                        </button>{" "}
                      </>
                    ) : null}
                    {mode === "admin" && f.status !== "rejected" ? (
                      <>
                        <button type="button" className="btn s" onClick={() => rejectDialog(f, onChanged)}>
                          Return
                        </button>{" "}
                      </>
                    ) : null}
                    {removable(f) ? (
                      <button type="button" className="btn s r" aria-label="Delete" onClick={() => confirmDelete(f, onChanged)}>
                        <Icon name="x" />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">No documents yet. Start with the company registration certificate.</div>
      )}
    </div>
  );
}

function UploadDialog({ org, mode, onChanged }: { org?: string; mode: FilesMode; onChanged: () => void }) {
  const [docType, setDocType] = useState<string>(DOC_TYPES[0][0]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (busy) return;
    if (!file) return setError(messageOf(new ApiError(400, "file_empty")));
    setBusy(true);
    setError("");
    const problem = await upload({ kind: "document", docType, title: title.trim(), org: org ?? "" }, file);
    if (problem) {
      setError(problem);
      return setBusy(false);
    }
    closeModal();
    toast(mode === "admin" ? "Document added" : "Document sent for check");
    onChanged();
  };

  return (
    <ModalFrame
      title="Upload document"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button type="button" className="btn m" disabled={busy} onClick={send}>
            {busy ? "Uploading…" : "Upload"}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="ud-type">Type</label>
          <Select id="ud-type" value={docType} onChange={setDocType} options={DOC_TYPES.map((d): [string, string] => [d[0], d[1]])} />
        </div>
        <div className="fld">
          <label htmlFor="ud-title">Name</label>
          <input className="in" id="ud-title" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" />
        </div>
        <div className="fld w">
          <label htmlFor="ud-file">
            File <em>*</em>
          </label>
          <input className="in" id="ud-file" type="file" accept={FILE_RULES.documentAccept} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        PDF, JPEG, PNG, WebP, DOCX or XLSX, up to 10 MB.
      </p>
      <FormError text={error} />
    </ModalFrame>
  );
}
