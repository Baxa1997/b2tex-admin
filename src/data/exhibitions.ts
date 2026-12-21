/**
 * Exhibitions: the calendar B2Tex staff keep (Admin → Events) and
 * manufacturers and buyers see (Exhibitions). Shared by the screens and the
 * server.
 *
 * A partner event is one B2Tex takes part in organising: a manufacturer asks
 * for a stand there and a B2Tex manager confirms or declines it; a buyer
 * registers as a guest, which counts at once. For any other event the portal
 * only shows the organiser's site.
 */
import type { Texts } from "./content";
import { daysBetween } from "./orders";
import type { Tone } from "./types";

export const EXHIBITION_KINDS = ["exhibition", "conference", "meeting", "webinar", "training"] as const;
export type ExhibitionKind = (typeof EXHIBITION_KINDS)[number];
export const KIND_NAME: Record<ExhibitionKind, string> = { exhibition: "Exhibition", conference: "Conference", meeting: "B2B meeting", webinar: "Webinar", training: "Training" };

/** What an event is about. Kept by its English name. */
export const EXHIBITION_DIRECTIONS = ["All segments", "Apparel", "Knitwear", "Denim", "Kidswear", "Home textile", "Fabrics", "Yarn", "Equipment"];

export const EXHIBITION_STATUSES = ["draft", "published", "cancelled"] as const;
export type ExhibitionStatus = (typeof EXHIBITION_STATUSES)[number];

/** What the screens show of an event's state: its status, and for a published one where it is in time. */
export type ExhibitionPhase = "draft" | "cancelled" | "upcoming" | "now" | "ended";
export const PHASES: ExhibitionPhase[] = ["draft", "upcoming", "now", "ended", "cancelled"];
export const PHASE: Record<ExhibitionPhase, [string, Tone]> = {
  draft: ["Draft", "nt"],
  upcoming: ["Upcoming", ""],
  now: ["On now", "ok"],
  ended: ["Ended", "nt"],
  cancelled: ["Cancelled", "no"],
};

export const ENTRY_STATUSES = ["requested", "confirmed", "declined", "cancelled"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];
/** A stand request's state, and a guest registration's (which is never "requested"). */
export const STAND_STATE: Record<EntryStatus, [string, Tone]> = {
  requested: ["Stand requested", "wa"],
  confirmed: ["Stand confirmed", "ok"],
  declined: ["Stand declined", "no"],
  cancelled: ["Request cancelled", "nt"],
};
export const GUEST_STATE: Record<EntryStatus, [string, Tone]> = {
  requested: ["Registered", "ok"],
  confirmed: ["Registered", "ok"],
  declined: ["Registration declined", "no"],
  cancelled: ["Registration cancelled", "nt"],
};

/** Stand areas a manufacturer can ask for, m². */
export const STAND_AREAS = [9, 12, 18, 24, 36];

export const EXHIBITION_RULES = { name: 140, place: 80, venue: 120, organiser: 120, about: 4000, sessions: 60, sessionTitle: 160, speaker: 100, note: 600, standNo: 20, maxStands: 2000, maxPeople: 20, maxDays: 60 };

/** One line of an event's programme. */
export interface Session {
  /** The day, "2027-03-16". */
  day: string;
  /** "10:00", or "" when no time is set. */
  time: string;
  title: string;
  speaker: string;
}

/** A company's stand request or guest registration. */
export interface Entry {
  code: string;
  kind: "stand" | "guest";
  /** A stand: the area asked for, m². */
  area: number;
  /** A guest registration: how many people come. */
  people: number;
  note: string;
  status: EntryStatus;
  standNo: string;
  /** What the B2Tex manager wrote back. */
  reply: string;
  askedBy: string;
  askedAt: string;
  decidedAt: string;
  decidedBy: string;
  /** Staff only: whose it is. */
  company?: { code: string; name: string; kind: "maker" | "buyer"; country: string };
}

export interface Exhibition {
  code: string;
  name: string;
  kind: ExhibitionKind;
  direction: string;
  country: string;
  city: string;
  venue: string;
  organiser: string;
  /** Days as "2027-03-16". */
  startsOn: string;
  endsOn: string;
  partner: boolean;
  /** Stands B2Tex can give out, how many are still free, and how many manufacturers hold one. */
  stands: number;
  standsLeft: number;
  exhibitors: number;
  url: string;
  about: Texts<string>;
  programme: Session[];
  status: ExhibitionStatus;
  /** The reader's own: saved to "My exhibitions", and their company's stand request or registration. */
  saved: boolean;
  mine: Entry | null;
  /** Staff only: every stand request and registration, and who wrote the event. */
  entries?: Entry[];
  createdAt?: string;
  addedBy?: string;
  changedBy?: string;
}

export interface ExhibitionList {
  exhibitions: Exhibition[];
}

/** `day` is today in Tashkent (see today() in ./orders). */
export const phaseOf = (x: Pick<Exhibition, "status" | "startsOn" | "endsOn">, day: string): ExhibitionPhase =>
  x.status === "draft" ? "draft" : x.status === "cancelled" ? "cancelled" : x.endsOn < day ? "ended" : x.startsOn <= day ? "now" : "upcoming";

/** Whether companies can still ask for a stand or register as guests: a published partner event that has not ended. */
export const takesEntries = (x: Pick<Exhibition, "status" | "partner" | "endsOn">, day: string) => x.partner && x.status === "published" && x.endsOn >= day;

/** Days from `day` to the start (0 or less once it has started). */
export const daysUntil = (x: Pick<Exhibition, "startsOn">, day: string) => daysBetween(day, x.startsOn);
/** How many days the event runs. */
export const lengthOf = (x: Pick<Exhibition, "startsOn" | "endsOn">) => daysBetween(x.startsOn, x.endsOn) + 1;

/** "Tashkent, Uzexpocentre" for an event with a venue, "Frankfurt, Germany" without. */
export const placeOf = (x: Pick<Exhibition, "city" | "venue" | "country">) => [x.city, x.venue || x.country].filter(Boolean).join(", ");

/** An entry that holds or asks for a place: not declined, not cancelled. */
export const isActive = (e: Pick<Entry, "status"> | null | undefined) => e?.status === "requested" || e?.status === "confirmed";

/** The stand requests of an event that wait for a manager. */
export const waitingOf = (x: Pick<Exhibition, "entries">) => (x.entries ?? []).filter((e) => e.kind === "stand" && e.status === "requested").length;
