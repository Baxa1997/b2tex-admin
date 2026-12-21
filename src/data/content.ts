/**
 * What B2Tex staff write for the portal's readers (news articles, the text
 * about an exhibition): the languages a text can be written in and how a
 * reader's version is chosen. Shared by the screens and the server.
 */

export const CONTENT_LANGS = ["en", "ru", "uz"] as const;
export type ContentLang = (typeof CONTENT_LANGS)[number];

/** The language's name, and the short tag shown next to a text in another language than the screen's. */
export const LANG_NAME: Record<ContentLang, string> = { en: "English", ru: "Russian", uz: "Uzbek" };
export const LANG_TAG: Record<ContentLang, string> = { en: "EN", ru: "RU", uz: "UZ" };

/** A text in the languages it was written in. */
export type Texts<T> = Partial<Record<ContentLang, T>>;

/**
 * The version a reader gets: the one in the language of their screen when
 * there is one, otherwise the first there is. null when nothing is written.
 */
export function pickLang<T>(texts: Texts<T>, lang: string): ContentLang | null {
  const own = CONTENT_LANGS.find((l) => l === lang);
  if (own && texts[own]) return own;
  return CONTENT_LANGS.find((l) => texts[l]) ?? null;
}

/** A long text as the screens draw it: paragraphs, and subheadings for the lines that start with "## ". */
export interface TextBlock {
  kind: "heading" | "paragraph";
  text: string;
}

/** An empty line starts a new paragraph; a line that starts with "## " is a subheading. Nothing else is markup. */
export function blocksOf(body: string): TextBlock[] {
  const out: TextBlock[] = [];
  for (const part of body.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length) out.push({ kind: "paragraph", text: paragraph.join("\n") });
      paragraph = [];
    };
    for (const line of part.split("\n")) {
      const heading = /^##\s+(.+)$/.exec(line.trim());
      if (heading) {
        flush();
        out.push({ kind: "heading", text: heading[1].trim() });
      } else if (line.trim()) paragraph.push(line.trim());
    }
    flush();
  }
  return out;
}

/** Minutes it takes to read a text, at 200 words a minute; never less than 1. */
export const minutesOf = (body: string) => Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));
