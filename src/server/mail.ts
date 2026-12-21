/**
 * Email. Nobody is ever sent a password: a letter carries a link through which
 * the person sets their own, or says that they already have one.
 *
 *   approved  an application was approved
 *   invited   an administrator added a colleague to the company
 *   first     a fresh link for a person who has not set a password yet
 *   reset     a link that sets a new password
 *
 * Sending is on when SMTP_HOST, MAIL_FROM and PORTAL_URL are set (.env.example).
 * While it is off nothing is sent, sendLetter() answers false, and the screens
 * tell whoever made the link to pass it on themselves.
 *
 * Links are built on PORTAL_URL and never on the request: a forged Origin
 * header would otherwise put another site's address, with a working token,
 * into a letter. A letter that could not be sent is logged without its link.
 */
import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

export type MailLang = "en" | "ru" | "uz";
export type Letter = "approved" | "invited" | "first" | "reset";

const env = (name: string) => (process.env[name] ?? "").trim();

/** The portal's public address, without a slash at the end. */
export const portalUrl = () => env("PORTAL_URL").replace(/\/+$/, "");
export const mailReady = () => Boolean(env("SMTP_HOST") && env("MAIL_FROM") && portalUrl());
export const mailLang = (v: unknown): MailLang => (v === "ru" || v === "uz" ? v : "en");
/** The language of the screen the request came from (the X-Lang header of core/api.ts). */
export const langOf = (req: Request) => mailLang(req.headers.get("x-lang"));
/** The page where a link's token sets a password. */
export const welcomeUrl = (token: string) => `${portalUrl()}/welcome?token=${encodeURIComponent(token)}`;

let transport: Transporter | null = null;
function transporter(): Transporter {
  if (!transport) {
    const port = Number(env("SMTP_PORT")) || 587;
    const user = env("SMTP_USER");
    transport = nodemailer.createTransport({
      host: env("SMTP_HOST"),
      port,
      secure: port === 465, // 465 speaks TLS from the first byte; other ports upgrade with STARTTLS when the server offers it
      auth: user ? { user, pass: env("SMTP_PASS") } : undefined,
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

interface Values {
  /** The person the letter goes to. */
  name?: string;
  company?: string;
  /** Who added the person (for `invited`). */
  by?: string;
  /** The link for setting a password. Without it the letter says to sign in with the password the person has. */
  url?: string;
}

/** `lead` says what happened and `ask` what to do with the link; `{company}` and `{by}` are filled in. */
type LetterText = { subject: string; lead: string; ask: string; button: string; note: string };
type Common = { hello: (name: string) => string; existing: string; signIn: string; existingNote: string; foot: string };

const TEXT: Record<MailLang, Record<Letter, LetterText> & Common> = {
  en: {
    hello: (n) => (n ? `Hello ${n},` : "Hello,"),
    approved: { subject: "Your B2Tex application is approved", lead: "B2Tex has approved the application of {company}.", ask: "Set your password to sign in:", button: "Set your password", note: "The link works once and for 7 days. If it has expired, ask B2Tex for a new one." },
    invited: { subject: "You were added to {company} on B2Tex", lead: "{by} added you to {company} on B2Tex.", ask: "Set your password to sign in:", button: "Set your password", note: "The link works once and for 7 days. If it has expired, ask the administrator of your company for a new one." },
    first: { subject: "Set your B2Tex password", lead: "Your B2Tex account is ready.", ask: "Set your password to sign in:", button: "Set your password", note: "The link works once and for 7 days." },
    reset: { subject: "Set a new B2Tex password", lead: "", ask: "Use this link to set a new password for B2Tex:", button: "Set a new password", note: "The link works once and for 7 days. Your current password keeps working until you use it. If you did not ask for this, ignore this letter." },
    existing: "This email already has an account with ucode, the sign-in service B2Tex uses. Sign in with the password you already have for it:",
    signIn: "Sign in to B2Tex",
    existingNote: "If you do not remember that password, write to the B2Tex team.",
    foot: "B2Tex · the textile export platform of Uzbekistan",
  },
  ru: {
    hello: (n) => (n ? `Здравствуйте, ${n}!` : "Здравствуйте!"),
    approved: { subject: "Ваша заявка в B2Tex одобрена", lead: "B2Tex одобрил заявку компании {company}.", ask: "Задайте пароль, чтобы войти:", button: "Задать пароль", note: "Ссылка работает один раз и действует 7 дней. Если срок истёк, попросите у B2Tex новую." },
    invited: { subject: "Вас добавили в компанию {company} в B2Tex", lead: "{by} добавил(а) вас в компанию {company} в B2Tex.", ask: "Задайте пароль, чтобы войти:", button: "Задать пароль", note: "Ссылка работает один раз и действует 7 дней. Если срок истёк, попросите новую у администратора вашей компании." },
    first: { subject: "Задайте пароль для B2Tex", lead: "Ваша учётная запись B2Tex готова.", ask: "Задайте пароль, чтобы войти:", button: "Задать пароль", note: "Ссылка работает один раз и действует 7 дней." },
    reset: { subject: "Новый пароль для B2Tex", lead: "", ask: "Задайте новый пароль для B2Tex по этой ссылке:", button: "Задать новый пароль", note: "Ссылка работает один раз и действует 7 дней. Текущий пароль действует, пока вы ею не воспользуетесь. Если вы этого не запрашивали, просто не обращайте внимания на это письмо." },
    existing: "У этого адреса уже есть учётная запись в ucode, сервисе входа, которым пользуется B2Tex. Войдите с паролем, который у вас уже есть:",
    signIn: "Войти в B2Tex",
    existingNote: "Если вы не помните этот пароль, напишите команде B2Tex.",
    foot: "B2Tex · платформа текстильного экспорта Узбекистана",
  },
  uz: {
    hello: (n) => (n ? `Assalomu alaykum, ${n}!` : "Assalomu alaykum!"),
    approved: { subject: "B2Tex’dagi arizangiz tasdiqlandi", lead: "B2Tex {company} kompaniyasining arizasini tasdiqladi.", ask: "Kirish uchun parol o‘rnating:", button: "Parol o‘rnatish", note: "Havola bir marta ishlaydi va 7 kun amal qiladi. Muddati o‘tgan bo‘lsa, B2Tex’dan yangisini so‘rang." },
    invited: { subject: "Siz B2Tex’da {company} kompaniyasiga qo‘shildingiz", lead: "{by} sizni B2Tex’da {company} kompaniyasiga qo‘shdi.", ask: "Kirish uchun parol o‘rnating:", button: "Parol o‘rnatish", note: "Havola bir marta ishlaydi va 7 kun amal qiladi. Muddati o‘tgan bo‘lsa, kompaniyangiz administratoridan yangisini so‘rang." },
    first: { subject: "B2Tex uchun parol o‘rnating", lead: "B2Tex’dagi hisobingiz tayyor.", ask: "Kirish uchun parol o‘rnating:", button: "Parol o‘rnatish", note: "Havola bir marta ishlaydi va 7 kun amal qiladi." },
    reset: { subject: "B2Tex uchun yangi parol", lead: "", ask: "B2Tex uchun yangi parolni shu havola orqali o‘rnating:", button: "Yangi parol o‘rnatish", note: "Havola bir marta ishlaydi va 7 kun amal qiladi. Undan foydalanmaguningizcha joriy parolingiz ishlayveradi. Agar buni so‘ramagan bo‘lsangiz, bu xatga e’tibor bermang." },
    existing: "Bu manzilda B2Tex foydalanadigan ucode kirish xizmatida hisob allaqachon bor. O‘sha parolingiz bilan kiring:",
    signIn: "B2Tex’ga kirish",
    existingNote: "Parolni eslay olmasangiz, B2Tex jamoasiga yozing.",
    foot: "B2Tex · O‘zbekiston to‘qimachilik eksporti platformasi",
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
/** One line of typed text: no line breaks (they would end a header) and a sane length. */
const line = (s: string | undefined, max = 120) => (s ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

/** The letter in the person's language: subject, plain text and HTML. */
export function compose(kind: Letter, lang: MailLang, values: Values) {
  const t = TEXT[lang];
  const k = t[kind];
  const company = line(values.company) || "B2Tex";
  const by = line(values.by) || "B2Tex";
  const fill = (s: string) => s.replace("{company}", company).replace("{by}", by);
  const hello = t.hello(line(values.name, 80));
  const url = values.url || `${portalUrl()}/login`;
  // A person whose email already had an account gets no link: what happened, then how to sign in.
  const body = [fill(k.lead), values.url ? k.ask : t.existing].filter(Boolean).join(" ");
  const button = values.url ? k.button : t.signIn;
  const note = values.url ? k.note : t.existingNote;
  const text = [hello, "", body, url, "", note, "", t.foot].join("\n");
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#f3f6f5;font-family:Arial,Helvetica,sans-serif;color:#0b2624">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px">
<div style="font-size:20px;font-weight:800;letter-spacing:-.02em;margin-bottom:20px">b2tex</div>
<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${esc(hello)}</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.5">${esc(body)}</p>
<p style="margin:0 0 20px"><a href="${esc(url)}" style="display:inline-block;background:#86DFCC;color:#012624;font-weight:700;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:10px">${esc(button)}</a></p>
<p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#5b6f6b">${esc(note)}</p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#5b6f6b;word-break:break-all">${esc(url)}</p>
</div>
<p style="max-width:520px;margin:14px auto 0;font-size:12px;color:#7d8f8b;text-align:center">${esc(t.foot)}</p>
</body></html>`;
  return { subject: fill(k.subject), text, html };
}

/**
 * Sends a letter. True when the mail server took it. False when sending is
 * off or failed: the caller then shows the link to whoever made it.
 */
export async function sendLetter(to: string, kind: Letter, lang: MailLang, values: Values = {}): Promise<boolean> {
  if (!mailReady()) return false;
  try {
    await transporter().sendMail({ from: env("MAIL_FROM"), to: line(to, 200), ...compose(kind, lang, values) });
    return true;
  } catch (e) {
    console.error(`[mail] a "${kind}" letter could not be sent:`, e instanceof Error ? e.message : e);
    return false;
  }
}
