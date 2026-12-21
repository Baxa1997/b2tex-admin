/**
 * A manufacturer's certificates (GOTS, OEKO-TEX, amfori BSCI, ...).
 *
 * The factory adds each one under Maker → My certificates with its number,
 * issuer, dates and a file, and sends it to B2Tex. A moderator checks it
 * against the issuer's registry (Admin → Certificates) and confirms it or
 * returns it with a note. The confirmed certificates are the certificate list
 * of the factory's passport: buyers read them there, and a tender that asks
 * for a certificate counts the ones that are still valid.
 *
 * Shared by the server (admin/src/server/certificates.ts) and the screens.
 */
import { addDays, today } from "./orders";
import { CERTS } from "./reference";
import type { MakerStatus, Tone } from "./types";

/** The kinds a factory picks from; any other certificate is typed in by name. */
export const CERTIFICATE_TYPES = CERTS.map((c) => c[0]);

/** draft: not sent yet; pending: waits for a moderator; returned: sent back with a note. */
export type CertificateStatus = "draft" | "pending" | "confirmed" | "returned";
export const CERTIFICATE_STATUSES: CertificateStatus[] = ["draft", "pending", "confirmed", "returned"];

/** What happened to a certificate. */
export type CertificateEventKind = "added" | "changed" | "sent" | "taken_back" | "confirmed" | "returned" | "withdrawn";
export const EVENT_NAME: Record<CertificateEventKind, string> = {
  added: "Certificate added",
  changed: "Details changed",
  sent: "Sent to moderation",
  taken_back: "Taken back to edit",
  confirmed: "Confirmed by B2Tex",
  returned: "Returned for correction",
  withdrawn: "Confirmation withdrawn",
};
export interface CertificateEvent {
  at: string;
  what: CertificateEventKind;
  by: string;
  /** The moderator's note, when there is one. */
  note: string;
}

export interface Certificate {
  /** "CF-0012" */
  code: string;
  name: string;
  number: string;
  issuer: string;
  /** The production site it covers. */
  site: string;
  /** "2026-01-15" or "". */
  issuedOn: string;
  /** "2027-01-14"; "" for a certificate with no end date. */
  expiresOn: string;
  /** The issuer's public registry, where the certificate can be looked up. */
  registryUrl: string;
  status: CertificateStatus;
  /** The moderator's note while it is returned. */
  note: string;
  /** The file itself is at certificateFileUrl(). */
  file: { name: string; mime: string; size: number } | null;
  addedBy: string;
  createdAt: string;
  /** When it was last sent to moderation; a moderator's decision names the version it saw by this. */
  sentAt: string;
  decidedAt: string;
  decidedBy: string;
  history: CertificateEvent[];
  /** For B2Tex staff: whose certificate it is. */
  factory?: { code: string; name: string };
}

export interface CertificateList {
  certificates: Certificate[];
}

/* ---------- the buyer's certificate base ---------- */

/**
 * A valid certificate as the buyer's Certificate base shows it. Its number,
 * issuer and last day are null until the buyer's company has opened the
 * factory's passport: issuers' public registries list holders by exactly
 * these, so they would name the factory.
 */
export interface BaseCertificate {
  name: string;
  /** Valid, or valid with its last day close. */
  state: "confirmed" | "expiring";
  /** The day B2Tex confirmed it. */
  checkedOn: string;
  number: string | null;
  issuer: string | null;
  /** "" for a certificate with no end date. */
  expiresOn: string | null;
}

/** A listed factory that holds at least one valid certificate. */
export interface CertifiedFactory {
  /** Public number, e.g. T-2041. It is also the factory's name while hidden. */
  code: string;
  /** null until the buyer's company has opened the passport. */
  name: string | null;
  unlocked: boolean;
  makerStatus: MakerStatus;
  direction: string;
  region: string;
  city: string;
  certificates: BaseCertificate[];
}

export interface CertificateBase {
  factories: CertifiedFactory[];
  /** The kinds the portal lists, each with the number of listed factories that hold a valid one. */
  kinds: [string, number][];
}

/** What the forms and the server both enforce. */
export const CERTIFICATE_RULES = {
  /** Certificates a factory may keep. */
  max: 60,
  /** A confirmed certificate is marked "Expires soon" this many days before its last day. */
  soonDays: 60,
  /** What the file picker offers; the server checks the content itself. */
  accept: ".pdf,.jpg,.jpeg,.png,.webp",
  name: 80,
  number: 60,
  issuer: 120,
  site: 120,
  note: 600,
};

export const certificateFileUrl = (c: { code: string }, download = false) => `/api/certificates/${c.code}/file${download ? "?download=1" : ""}`;

/** A certificate as the screens name it: its status, and for a confirmed one how close its last day is. */
export type CertificateState = CertificateStatus | "expiring" | "expired";
export const CERTIFICATE_STATE: Record<CertificateState, [string, Tone]> = {
  draft: ["Draft", "nt"],
  pending: ["On moderation", "wa"],
  returned: ["Needs correction", "no"],
  confirmed: ["Confirmed", "ok"],
  expiring: ["Expires soon", "wa"],
  expired: ["Expired", "no"],
};
/** The order the states are listed in. */
export const CERTIFICATE_STATES = Object.keys(CERTIFICATE_STATE) as CertificateState[];

type Dated = { status: CertificateStatus; expiresOn: string };

/** Whether the last day of validity has passed. A certificate with no end date never expires. */
export const hasExpired = (c: { expiresOn: string }, day = today()) => Boolean(c.expiresOn) && c.expiresOn < day;

export function stateOf(c: Dated, day = today()): CertificateState {
  if (c.status !== "confirmed") return c.status;
  if (hasExpired(c, day)) return "expired";
  return c.expiresOn && c.expiresOn <= addDays(day, CERTIFICATE_RULES.soonDays) ? "expiring" : "confirmed";
}

/** Counts for the passport, the catalog and tenders: confirmed by B2Tex and not past its last day. */
export const isValid = (c: Dated, day = today()) => c.status === "confirmed" && !hasExpired(c, day);

/** What a certificate still lacks before it can be sent to a moderator: names of the form's fields. */
export function missingToSend(c: Pick<Certificate, "number" | "issuer" | "file">): string[] {
  return [...(c.number ? [] : ["number"]), ...(c.issuer ? [] : ["issuer"]), ...(c.file ? [] : ["file"])];
}

/**
 * Certificates the factory should do something about: the ones a moderator
 * returned, and confirmed ones that have expired or soon will, unless a newer
 * certificate of the same kind is already confirmed or on its way.
 */
export function needingAttention<T extends Dated & { code: string; name: string }>(list: T[], day = today()): T[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return list.filter((c) => {
    if (c.status === "returned") return true;
    const state = stateOf(c, day);
    if (state !== "expiring" && state !== "expired") return false;
    const renewed = list.some((o) => o.code !== c.code && same(o.name, c.name) && (o.status === "pending" || o.status === "confirmed") && (!o.expiresOn || o.expiresOn > c.expiresOn));
    return !renewed;
  });
}
