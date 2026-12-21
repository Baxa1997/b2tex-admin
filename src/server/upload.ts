/** Reading an upload form (multipart) in a route handler, with limits applied before the body is read. */
import "server-only";
import { FILE_RULES } from "@/data/passport";
import { fail } from "./api";
import { allow } from "./http";

/**
 * The fields of an upload form. Refuses a body that is too large before
 * reading it, and more than 60 uploads per user in 10 minutes.
 */
export async function readUpload(req: Request, userId: string): Promise<FormData> {
  if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) throw fail("invalid_form");
  const length = Number(req.headers.get("content-length"));
  // Browsers always send the length of a form; without it the size cannot be checked up front.
  if (!Number.isFinite(length) || length <= 0) throw fail("length_required", 411);
  if (length > FILE_RULES.maxBytes + 64 * 1024) throw fail("file_too_large", 413);
  if (!allow("upload:" + userId, 60, 10 * 60_000)) throw fail("rate_limited", 429);
  try {
    return await req.formData();
  } catch {
    throw fail("invalid_form");
  }
}

/** The uploaded file of a form field, or null when the field is empty. */
export function fileOf(form: FormData, name: string): File | null {
  const v = form.get(name);
  return v instanceof File && v.size > 0 ? v : null;
}

export const fieldOf = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
};
