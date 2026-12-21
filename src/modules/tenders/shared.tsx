"use client";
/** Small pieces shared by the tender screens and the template editor in Settings. */
import type { Role } from "@/data/types";
import { href } from "@/core/route";

/** Tender list of a panel (where "Back to tenders" leads). */
export const tendersHref = (role: Role) => href(role, "tenders");

/** The "new tender" form: step 1 has no suffix, then /s2, /s3. */
export const wizardHref = (role: Role, step = 1) => (step > 1 ? href(role, "new-tender", "s" + step) : href(role, "new-tender"));

/** Pencil icon of the settings editors (the prototype's IPX.edit). */
export const EditIcon = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);
/** Bin icon of the settings editors (the prototype's IPX.trash). */
export const TrashIcon = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
  </svg>
);
