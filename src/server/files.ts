/**
 * Files a company uploads: documents for verification, production photos and
 * evidence for audit indicators.
 *
 * ucode's file storage is open to anyone who knows its address: without signing
 * in, they can list every file and download it. So a file is encrypted here
 * (AES-256-GCM, key from FILES_SECRET) before it is stored, under a name that
 * says nothing, and its address never leaves the server. The browser gets files
 * only through GET /api/files/{id}, which checks who is asking.
 *
 * The ucode table `company_file` holds one row per file: what it is, who
 * uploaded it, its moderation status and where the encrypted bytes are.
 */
import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import sharp from "sharp";
import type { Me } from "@/data/types";
import { DOC_TYPES, FILE_RULES, docTypeName, type CompanyFile, type DocType, type FileKind, type FileStatus } from "@/data/passport";
import { fail, notFound, oneOf, text } from "./api";
import { isOpenTo } from "./factories";
import { iso } from "./orgs";
import { storage, ucode, type StoredFile } from "./ucode";

type FileRow = {
  guid: string;
  organisation_id?: string | null;
  kind?: string | null;
  doc_type?: string | null;
  title?: string | null;
  file_name?: string | null;
  mime?: string | null;
  size?: number | null;
  storage_id?: string | null;
  storage_name?: string | null;
  storage_link?: string | null;
  thumb_id?: string | null;
  thumb_name?: string | null;
  thumb_link?: string | null;
  status?: string | null;
  comment?: string | null;
  ref?: string | null;
  uploaded_by_name?: string | null;
  created_at?: string | null;
};

const KINDS: FileKind[] = ["document", "photo", "evidence"];
const STATUSES: FileStatus[] = ["pending", "approved", "rejected"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** One folder for everything, so a path says nothing about whose file it is. */
const FOLDER = "b2tex";

/** What the screens may know about a file: never where it is stored. */
function toFile(r: FileRow): CompanyFile {
  return {
    id: r.guid,
    kind: KINDS.find((k) => k === r.kind) ?? "document",
    docType: (DOC_TYPES.find((d) => d[0] === r.doc_type)?.[0] ?? "") as DocType | "",
    title: r.title ?? "",
    fileName: r.file_name ?? "",
    mime: r.mime ?? "",
    size: typeof r.size === "number" ? r.size : 0,
    status: STATUSES.find((s) => s === r.status) ?? "pending",
    comment: r.status === "rejected" ? (r.comment ?? "") : "",
    ref: r.ref ?? "",
    uploadedBy: r.uploaded_by_name ?? "",
    createdAt: iso(r.created_at),
  };
}

/* ---------- encryption ---------- */

let key: Buffer | null = null;

function fileKey() {
  if (key) return key;
  const secret = process.env.FILES_SECRET ?? "";
  if (secret.length < 32) throw new Error("FILES_SECRET is missing or shorter than 32 characters (see .env.example)");
  key = Buffer.from(hkdfSync("sha256", secret, "b2tex", "file-encryption-v1", 32));
  return key;
}

/** Marks a file encrypted by this code, so a change of format can be told apart later. */
const MAGIC = Buffer.from("B2TXF1");
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function encrypt(plain: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", fileKey(), iv);
  return Buffer.concat([MAGIC, iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

/** Throws when the bytes were not encrypted with this key or were changed since. */
export function decrypt(box: Buffer): Buffer {
  if (box.length < MAGIC.length + IV_BYTES + TAG_BYTES || !box.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("the stored file is not in the expected format");
  const decipher = createDecipheriv("aes-256-gcm", fileKey(), box.subarray(MAGIC.length, MAGIC.length + IV_BYTES));
  decipher.setAuthTag(box.subarray(box.length - TAG_BYTES));
  return Buffer.concat([decipher.update(box.subarray(MAGIC.length + IV_BYTES, box.length - TAG_BYTES)), decipher.final()]);
}

/* ---------- what a file really is ---------- */

type Sniffed = "jpeg" | "png" | "webp" | "pdf" | "zip";

/** The file type by its first bytes. The name and the type the browser sent are not trusted. */
function sniff(b: Buffer): Sniffed | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (b.length >= 5 && b.toString("latin1", 0, 5) === "%PDF-") return "pdf";
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "zip";
  return null;
}

const MIME: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Types a browser may show in a tab. Everything else is sent as a download. */
const INLINE = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/** A file name safe to store and to send back: no path, no control characters. */
function cleanName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) || "file";
}

/**
 * A photo is decoded and written again as JPEG: turned upright, at most 2400 px
 * on its long side, without the camera's data (place, device). Anything that
 * is not really an image fails here. Also makes the small preview.
 */
async function processPhoto(input: Buffer): Promise<{ main: Buffer; thumb: Buffer }> {
  try {
    const base = sharp(input, { limitInputPixels: 60_000_000, failOn: "error" }).rotate().flatten({ background: "#ffffff" });
    const [main, thumb] = await Promise.all([
      base.clone().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85, mozjpeg: true }).toBuffer(),
      base.clone().resize({ width: 640, height: 480, fit: "cover" }).jpeg({ quality: 72, mozjpeg: true }).toBuffer(),
    ]);
    return { main, thumb };
  } catch {
    throw fail("invalid_image");
  }
}

/* ---------- pieces other kinds of file share (request attachments) ---------- */

/**
 * Checks an uploaded file against what is accepted as a document (PDF, JPEG,
 * PNG, WebP, DOCX, XLSX, up to the size limit) and returns its bytes, its real
 * type and a safe name. The type comes from the content, not from the name.
 */
export async function readDocument(file: File): Promise<{ bytes: Buffer; mime: string; fileName: string }> {
  if (!file.size) throw fail("file_empty");
  if (file.size > FILE_RULES.maxBytes) throw fail("file_too_large", 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = sniff(bytes);
  const fileName = cleanName(file.name);
  const ext = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  // An office file is a zip archive inside; the extension says which kind.
  const known = type === "zip" ? (ext === "docx" || ext === "xlsx" ? ext : null) : type;
  if (!known) throw fail("file_type");
  return { bytes, mime: MIME[known], fileName };
}

/** Encrypts bytes and puts them into ucode's storage under a name that says nothing. */
export const storeEncrypted = (bytes: Buffer, name = "f.bin") => storage.put(encrypt(bytes), name, FOLDER);

/** Reads bytes stored by storeEncrypted(). */
export const readEncrypted = async (link: string) => decrypt(await storage.get(link));

/** A file as a route answers with it. */
export interface Download {
  bytes: Buffer;
  mime: string;
  name: string;
}

/**
 * The HTTP answer for a file: shown in the browser when the type allows it and
 * `download` is not asked for, otherwise sent as a download.
 */
export function downloadResponse(f: Download, download: boolean): Response {
  const inline = INLINE.has(f.mime) && !download;
  const name = cleanName(f.name);
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.bytes.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      // The type above is the one checked at upload; the browser must not guess another.
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      // A file never changes under its id; only this user's browser may keep it.
      "Cache-Control": "private, max-age=600",
    },
  });
}

/* ---------- reading ---------- */

/** Every file of a company, newest first. */
export async function filesOfOrg(orgId: string): Promise<CompanyFile[]> {
  const rows = await ucode.list<FileRow>("company_file", { organisation_id: [orgId] }, 500);
  return rows.map(toFile).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function findRow(id: string): Promise<FileRow> {
  if (!UUID.test(id)) throw notFound();
  const row = (await ucode.list<FileRow>("company_file", { guid: [id] }, 1))[0];
  if (!row) throw notFound();
  return row;
}

/** Whether this user manages the file: B2Tex staff, and the people of the company it belongs to. */
const mayManage = (me: Me, row: FileRow) => me.role === "admin" || (me.role === "maker" && Boolean(me.org) && row.organisation_id === me.org?.id);

/**
 * Whether a buyer may see the file: only a published photo, and only of a
 * factory whose passport the buyer's company has opened. Documents and audit
 * evidence are never shown to buyers.
 */
const buyerMaySee = (me: Me, row: FileRow) =>
  me.role === "buyer" && me.org?.kind === "buyer" && row.kind === "photo" && row.status === "approved" && Boolean(row.organisation_id) ? isOpenTo(me.org.id, row.organisation_id ?? "") : Promise.resolve(false);

/** The decrypted file, for a user who may open it. Answers "not found" to anyone else. */
export async function openFile(me: Me, id: string, thumb: boolean): Promise<Download> {
  const row = await findRow(id);
  if (!mayManage(me, row) && !(await buyerMaySee(me, row))) throw notFound();
  const preview = thumb && row.thumb_link ? row.thumb_link : "";
  const link = preview || row.storage_link;
  if (!link) throw notFound();
  const bytes = await readEncrypted(link);
  const mime = preview ? "image/jpeg" : row.mime || "application/octet-stream";
  return { bytes, mime, name: row.file_name ?? "" };
}

/* ---------- writing ---------- */

export interface NewFile {
  kind: FileKind;
  docType?: unknown;
  title?: unknown;
  /** Evidence: the audit indicator it belongs to. */
  ref?: string;
  file: File;
}

/**
 * Checks, encrypts and stores a file for a company.
 * `approved`: a file added by B2Tex staff needs no moderation.
 */
export async function addFile(orgId: string, me: Me, input: NewFile, approved = false): Promise<CompanyFile> {
  const { file, kind } = input;
  let main: Buffer;
  let thumb: Buffer | null = null;
  let mime: string;
  let fileName: string;
  if (kind === "photo") {
    if (!file.size) throw fail("file_empty");
    if (file.size > FILE_RULES.maxBytes) throw fail("file_too_large", 413);
    const original = Buffer.from(await file.arrayBuffer());
    const type = sniff(original);
    if (type !== "jpeg" && type !== "png" && type !== "webp") throw fail("photo_type");
    ({ main, thumb } = await processPhoto(original));
    mime = MIME.jpeg;
    fileName = cleanName(file.name).replace(/\.[^.]*$/, "") + ".jpg";
  } else {
    ({ bytes: main, mime, fileName } = await readDocument(file));
  }

  const existing = await ucode.list<FileRow>("company_file", { organisation_id: [orgId] }, 500);
  const photos = existing.filter((r) => r.kind === "photo").length;
  if (kind === "photo" ? photos >= FILE_RULES.maxPhotos : existing.length - photos >= FILE_RULES.maxDocuments) throw fail("too_many_files", 409);

  const docType = kind === "document" ? (oneOf(input.docType, DOC_TYPES.map((d) => d[0])) ?? "other") : "";
  const stored: StoredFile[] = [];
  try {
    const a = await storeEncrypted(main);
    stored.push(a);
    const b = thumb ? await storeEncrypted(thumb, "p.bin") : null;
    if (b) stored.push(b);
    const row = await ucode.create<FileRow>("company_file", {
      organisation_id: orgId,
      kind,
      doc_type: docType,
      title: text(input.title, 160) || (kind === "document" ? docTypeName(docType) : ""),
      file_name: fileName,
      mime,
      size: main.length,
      storage_id: a.id,
      storage_name: a.name,
      storage_link: a.link,
      thumb_id: b?.id ?? "",
      thumb_name: b?.name ?? "",
      thumb_link: b?.link ?? "",
      status: approved ? "approved" : "pending",
      comment: "",
      ref: input.ref ?? "",
      uploaded_by_id: me.user.id,
      uploaded_by_name: me.user.name || me.user.email,
      ...(approved ? { decided_by_name: me.user.name || me.user.email, decided_at: new Date().toISOString() } : {}),
    });
    return toFile({ ...row, created_at: row.created_at ?? new Date().toISOString() });
  } catch (e) {
    // Do not leave bytes in storage that no row points to.
    await Promise.allSettled(stored.map((f) => storage.remove(f)));
    throw e;
  }
}

/** A moderator accepts a file, or sends it back with a comment the company will read. */
export async function moderateFile(id: string, me: Me, action: "approve" | "reject", comment: string): Promise<CompanyFile> {
  const row = await findRow(id);
  if (action === "reject" && !comment) throw fail("comment_required");
  const change = {
    status: action === "approve" ? "approved" : "rejected",
    comment: action === "approve" ? "" : comment,
    decided_by_name: me.user.name || me.user.email,
    decided_at: new Date().toISOString(),
  };
  await ucode.update("company_file", row.guid, change);
  return toFile({ ...row, ...change });
}

/** Removes a file's row, then its bytes from storage. */
async function drop(row: FileRow): Promise<void> {
  await ucode.remove("company_file", row.guid);
  // The row first: a file left in storage is unreadable, a row without its file is a broken link.
  const stored = [
    row.storage_id && row.storage_name ? { id: row.storage_id, name: row.storage_name } : null,
    row.thumb_id && row.thumb_name ? { id: row.thumb_id, name: row.thumb_name } : null,
  ].filter((f): f is { id: string; name: string } => f !== null);
  const results = await Promise.allSettled(stored.map((f) => storage.remove(f)));
  if (results.some((r) => r.status === "rejected")) console.error(`[files] could not remove the stored bytes of file ${row.guid}`);
}

/**
 * Removes a file. A company removes its own photos and the documents that are
 * not verified yet; a verified document and audit evidence stay on record.
 * B2Tex staff can remove anything.
 */
export async function removeFile(me: Me, id: string): Promise<void> {
  const row = await findRow(id);
  if (!mayManage(me, row)) throw notFound();
  if (me.role !== "admin" && (row.kind === "evidence" || (row.kind === "document" && row.status === "approved"))) throw fail("file_locked", 409);
  if (row.kind === "evidence") {
    const used = await ucode.list("audit_value", { evidence_file_id: [row.guid] }, 50);
    await Promise.all(used.map((v) => ucode.update("audit_value", v.guid, { evidence_file_id: "" })));
  }
  await drop(row);
}

/**
 * Removes an evidence file that no audit value points at any more: one that a
 * newer file has replaced, or one whose value could not be saved. Evidence a
 * moderator has verified stays on record unless `evenVerified`.
 */
export async function dropEvidence(id: string, evenVerified = false): Promise<void> {
  if (!UUID.test(id)) return;
  const row = (await ucode.list<FileRow>("company_file", { guid: [id] }, 1))[0];
  if (!row || row.kind !== "evidence" || (row.status === "approved" && !evenVerified)) return;
  await drop(row);
}
