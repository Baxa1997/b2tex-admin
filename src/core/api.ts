"use client";
/**
 * Calls to the portal's own API (/api/...), for screens that show backend data.
 *
 *   const { data, error, loading, reload, setData } = useApi<Passport>("/api/passport");
 *   const next = await api<Passport>("/api/passport", { method: "PUT", body: { fields } });
 *   await api("/api/files", { form });           // a form with a file (FormData)
 *
 * The server answers { ok: true, ... } or { ok: false, error: "<code>" }.
 * `messageOf(error)` turns a code into text for the user.
 */
import { useLang } from "@/i18n/lang";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly info: Record<string, unknown> = {}
  ) {
    super(code);
  }
}

export async function api<T>(path: string, init: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; form?: FormData } = {}): Promise<T> {
  const sends = init.body !== undefined || init.form !== undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (sends ? "POST" : "GET"),
      // For a form the browser sets the content type itself (it carries the boundary).
      // X-Lang: the screen's language, for a letter the server sends on this request (server/mail.ts).
      headers: { "X-Lang": useLang.getState().lang, ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "network");
  }
  const data = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string } & Record<string, unknown>) | null;
  if (res.status === 401) {
    // The session ended (signed out elsewhere, account removed or blocked).
    window.location.assign("/login?next=" + encodeURIComponent(window.location.pathname + window.location.search));
    throw new ApiError(401, "signed_out");
  }
  if (!res.ok || !data?.ok) throw new ApiError(res.status, data?.error ?? "unavailable", data ?? {});
  return data as T;
}

/** Loads `path` (null = nothing to load yet) and keeps the answer; `reload()` asks again. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ data?: T; error?: ApiError; loading: boolean }>({ loading: Boolean(path) });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const call = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api<T>(path);
      if (call === latest.current) setState({ data, loading: false });
    } catch (e) {
      // Keep what is on screen when a reload fails; show the error only when there is nothing.
      if (call === latest.current) setState((s) => ({ data: s.data, error: e instanceof ApiError ? e : new ApiError(0, "network"), loading: false }));
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Replaces the kept answer, e.g. with what a write call returned. */
  const setData = useCallback((data: T) => {
    latest.current++;
    setState({ data, loading: false });
  }, []);

  return { ...state, reload, setData };
}

/** Error codes of the API -> text for the user (translated like all UI text). */
const MESSAGES: Record<string, string> = {
  network: "Could not reach the server. Check your connection and try again.",
  unavailable: "The server did not answer. Try again shortly.",
  forbidden: "You do not have access to this.",
  not_found: "This record was not found. It may have been removed.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
  comment_required: "Write a comment first.",
  invalid_field: "One of the fields has a value that is not accepted.",
  address_required: "Enter the production address.",
  invalid_lines: "Enter the number of sewing lines as a whole number.",
  request_open: "Your application is already with the moderator.",
  nothing_to_apply_for: "There is nothing more to apply for.",
  request_closed: "This request has already been decided.",
  nothing_to_send: "There are no changes to send.",
  nothing_to_moderate: "There are no changes waiting for moderation.",
  status_not_settable: "This status is set by an open verification request and cannot be chosen by hand.",
  not_open: "This application has already been decided.",
  already_approved: "This application is already approved.",
  user_exists: "A portal user with this email already exists.",
  email_format: "The sign-in service does not accept this email address (for example, it must not contain “+”). Ask the applicant for another address.",
  no_invite: "There is no invite link for this application.",
  already_activated: "This person has already set a password.",
  invite_invalid: "This link is no longer valid. Ask B2Tex for a new one.",
  password_short: "The password must be at least 8 characters long.",
  password_long: "The password is too long.",
  password_is_email: "The password must not be your email address.",
  blocked: "This account is blocked. Contact B2Tex support.",
  file_empty: "Choose a file first.",
  file_too_large: "The file is larger than 10 MB.",
  file_type: "This file type is not accepted. Use PDF, JPEG, PNG, WebP, DOCX or XLSX.",
  photo_type: "This is not a photo we can use. Use JPEG, PNG or WebP.",
  invalid_image: "The photo could not be read. Try saving it again as JPEG.",
  too_many_files: "The limit of files for one company is reached. Remove some first.",
  file_locked: "A verified document or audit evidence cannot be removed. Ask B2Tex support.",
  invalid_form: "The file did not reach the server. Try again.",
  length_required: "The file did not reach the server. Try again.",
  invalid_rows: "One of the rows has a value that is not accepted.",
  too_many_rows: "This list is full. Remove a row before adding one.",
  value_required: "Enter your value.",
  already_confirmed: "B2Tex has already confirmed this value. Ask your auditor to reopen it.",
  invalid_indicator: "This indicator is no longer in the audit standard. Reload the page.",
  name_required: "Enter a name.",
  country_required: "Enter the country.",
  person_required: "Enter your full name.",
  invalid_website: "Enter the website as an address, for example novatex.com.",
  invalid_phone: "Enter the phone number with its country code, for example +48 22 000 00 00.",
  invalid_telegram: "Enter the Telegram name, for example @novatex.",
  name_taken: "Another company on B2Tex already has this name. Write to B2Tex support if it is yours.",
  manager_only: "Only an administrator of your company can do this.",
  person_name_required: "Enter the person's full name.",
  email_required: "Enter the email address.",
  invalid_email: "This email address is not accepted. Use letters, digits, dots, hyphens and underscores before the @.",
  invalid_role: "Choose a role from the list.",
  too_many_users: "A company can have 30 users at most.",
  last_admin: "A company needs at least one administrator. Make someone else an administrator first.",
  cannot_remove_self: "You cannot remove yourself. Ask another administrator of your company.",
  cannot_reset_self: "To change your own password, use “Change password” in the profile menu.",
  password_elsewhere: "This account signs in with a ucode account that existed before B2Tex. Its password is changed in ucode, not here.",
  wrong_password: "The current password is not right.",
  password_same: "The new password must differ from the current one.",
  locked: "This section opens once B2Tex confirms your capacity.",
  factory_locked: "Open the factory's passport before sending it a request.",
  factory_unavailable: "This factory is not on B2Tex at the moment.",
  buyer_unavailable: "This buyer is not on B2Tex at the moment.",
  product_required: "Enter the product type.",
  message_required: "Write a message first.",
  message_long: "The message is too long.",
  price_required: "Enter the price.",
  lead_time_required: "Enter the lead time.",
  reason_required: "Give the reason.",
  offer_required: "An order can be placed once the factory has sent its offer.",
  invalid_lead_days: "Enter the days to shipping as a whole number.",
  no_order: "No order is waiting for confirmation on this request.",
  order_changed: "The buyer has changed the order. Check the new numbers.",
  request_ordered: "An order has already started from this request.",
  invalid_weight: "The weight must be a whole number from 0 to 100.",
  not_enough_tokens: "Your company does not have enough tokens for this.",
  too_many_topups: "Three top-up requests are already waiting. Cancel one, or wait until B2Tex confirms the payment.",
  invalid_pack: "This pack is not on offer any more. Reload the page.",
  invalid_tokens: "Enter the number of tokens as a whole number.",
  balance_too_low: "The wallet holds fewer tokens than that.",
  invalid_template: "This product category is not on offer any more. Choose another one.",
  form_changed: "B2Tex changed the form of this category while you were filling it in. Check the specification and publish again.",
  template_changed: "Someone else changed this template meanwhile. The page now shows it as it is; make your change again.",
  path_required: "Enter at least two levels, for example Home textile / Towels.",
  path_taken: "There is already a template for this category.",
  section_name_required: "Enter a section name.",
  field_label_required: "Enter a field label.",
  item_label_required: "Enter the text of the item.",
  options_required: "Add at least one option.",
  one_files_section: "Only one section of a template can carry the file uploads.",
  template_empty: "Add at least one field or item before showing the template to buyers.",
  last_template: "Keep at least one template.",
  field_required: "Fill in the required fields marked *",
  invalid_quantity: "Enter the quantity as a whole number of pieces.",
  invalid_price: "Enter the price as a number, for example 2.84.",
  invalid_deadline: "Set a proposal deadline in the future, at most a year ahead.",
  invalid_sample_deadline: "The sample deadline must be later than the proposal deadline.",
  place_required: "Enter the delivery place.",
  map_required: "Paste a link to the delivery address on a map (it starts with https://).",
  invalid_incoterms: "Choose the delivery terms from the list.",
  invalid_payment: "Check the payment terms.",
  proposals_closed: "Proposals are closed for this tender.",
  proposals_sealed: "Proposals can be read once the deadline has passed.",
  tender_closed: "This tender is already closed.",
  already_decided: "This proposal has already been decided.",
  shortlist_full: "Five factories are already asked for a sample.",
  passport_required: "Open the factory's passport before choosing it as the winner.",
  certificate_required: "This tender asks for a certificate your passport does not have.",
  status_required: "Your passport status does not allow answering tenders yet.",
  proposal_required: "Send your proposal first, then attach files to it.",
  not_invited: "The buyer has not asked your factory for a sample.",
  not_awarded: "An order starts once a winner is chosen in the tender.",
  order_closed: "This order is cancelled or finished. Nothing more can be written to it.",
  invalid_stage: "This stage does not exist. Reload the page.",
  stage_closed: "This stage is already closed.",
  stage_locked: "This stage has not opened yet.",
  report_not_confirmed: "The factory has not confirmed this report yet.",
  report_empty: "Fill in the report before closing the stage.",
  lays_pending: "Confirm or remove the lays that wait for a check first.",
  bundles_required: "Split the lay into bundles before confirming it.",
  too_many_bundles: "That makes too many bundles. Put more pieces in a bundle.",
  too_many_lots: "An order can hold 20 lots at most.",
  invalid_date: "Enter a date that exists.",
  same_date: "This is the date already planned. Choose another one.",
  text_required: "Describe what does not match.",
  no_discrepancy: "There is no open discrepancy on this report.",
  decision_required: "Write the decision both sides will read.",
  invalid_rating: "Choose from 1 to 5 stars.",
  order_not_completed: "An order is rated once every lot has passed its last stage.",
  already_done: "This has already been done.",
  certificate_name_required: "Choose the kind of certificate, or type its name.",
  dates_order: "The expiry date must be later than the issue date.",
  invalid_link: "Enter the registry link as a web address, for example https://example.com.",
  certificate_file_type: "A certificate file must be a PDF, JPEG, PNG or WebP.",
  certificate_incomplete: "To send it, fill in the number and who issued it, and attach the file.",
  certificate_expired: "This certificate has already expired. Add the renewed one.",
  too_many_certificates: "A factory can keep 60 certificates at most. Delete an old one first.",
  certificate_locked: "This certificate cannot be changed in its current state. Reload the page.",
  not_pending: "This certificate is not waiting for moderation any more. Reload the page.",
  not_confirmed: "This certificate is not confirmed any more. Reload the page.",
  certificate_changed: "The factory changed this certificate meanwhile. The page now shows it as it is; check it again.",
  section_managed: "Certificates are added under My certificates, each with its file.",
  category_required: "Choose a category.",
  title_required: "Write a title in at least one language.",
  article_incomplete: "Finish every language you started: each needs a title, a lead and the text.",
  not_published: "This article is not published any more. Reload the page.",
  city_required: "Enter the city.",
  event_dates_order: "The last day must not be earlier than the first day.",
  event_too_long: "An event can run for 60 days at most.",
  invalid_stands: "Enter the number of stands as a whole number.",
  invalid_time: "Enter the time as hours and minutes, for example 10:00.",
  session_title_required: "Every session of the programme needs a title.",
  stands_below_confirmed: "More stands than that are already confirmed. Take some back first.",
  has_entries: "Companies already take part in this event. Cancel the event instead.",
  no_stands_left: "There are no stands left on this event.",
  event_closed: "This event takes no stand requests or guests any more.",
  already_asked: "Your company already takes part in this event.",
  invalid_area: "Choose a stand area from the list.",
  invalid_people: "Enter how many people come, from 1 to 20.",
  audit_required: "This opens after the B2Tex audit.",
  buyer_type_required: "Enter the buyer type, for example “Retail chain, 140 stores”.",
  company_required: "Enter the company.",
  contact_required: "Give at least one way to reach the buyer: an email, a phone or a website.",
  invalid_contact_email: "Enter the email as an address, for example name@company.com.",
  has_opens: "A factory has already opened this contact. Hide it instead of deleting it.",
  import_empty: "The file holds no rows to import.",
  import_too_large: "One file can bring 200 contacts at most. Split it and import the parts one by one.",
};

export const messageOf = (e: unknown) => MESSAGES[e instanceof ApiError ? e.code : ""] ?? MESSAGES.unavailable;
/** The text for an error code that came inside an answer (the rows an import refused). */
export const messageFor = (code: string) => MESSAGES[code] ?? MESSAGES.unavailable;
