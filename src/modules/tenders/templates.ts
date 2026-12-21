"use client";
/**
 * The specification templates as the editor under Settings → Tender TZ
 * templates holds them: loaded from /api/admin/templates and saved back there.
 *
 * A template is saved as a whole, with the version the editor loaded. Every
 * action resolves to "" or to the text of the error, for the dialog that
 * started it. (A store and not component state, because the dialogs open
 * outside the page's own tree.)
 */
import { create } from "zustand";
import type { AdminTemplate } from "@/data/tenders";
import { ApiError, api, messageOf } from "@/core/api";

type Answer = { templates: AdminTemplate[]; key?: string };
export type TemplateHead = Pick<AdminTemplate, "path" | "lang" | "sizes" | "type">;

interface TemplatesState {
  /** null until loaded. */
  templates: AdminTemplate[] | null;
  /** Why loading failed, if it did. */
  error: ApiError | null;
  /** The template open in the editor ("": the first one). */
  selected: string;
  /** A save is on its way: the editor's buttons wait. */
  busy: boolean;
  load: () => Promise<void>;
  select: (key: string) => void;
  create: (head: TemplateHead, copyFrom: string) => Promise<string>;
  /** Applies `fn` to a template and saves the result. */
  change: (key: string, fn: (t: AdminTemplate) => AdminTemplate) => Promise<string>;
  remove: (key: string) => Promise<string>;
}

/** The server names the field it does not accept. */
const problemOf = (e: unknown) => (e instanceof ApiError && e.code === "invalid_field" && typeof e.info.field === "string" ? `Check the field: ${e.info.field}` : messageOf(e));

export const useTemplates = create<TemplatesState>()((set, get) => {
  /** Runs one write; the answer is every template as it is afterwards. */
  const write = async (request: () => Promise<Answer>): Promise<string> => {
    if (get().busy) return messageOf(new ApiError(429, "rate_limited"));
    set({ busy: true });
    try {
      const answer = await request();
      set({ templates: answer.templates, busy: false, ...(answer.key ? { selected: answer.key } : {}) });
      return "";
    } catch (e) {
      set({ busy: false });
      // Somebody else saved meanwhile: show the template as it is now.
      if (e instanceof ApiError && (e.code === "template_changed" || e.status === 404)) void get().load();
      return problemOf(e);
    }
  };
  return {
    templates: null,
    error: null,
    selected: "",
    busy: false,
    load: async () => {
      try {
        set({ templates: (await api<Answer>("/api/admin/templates")).templates, error: null });
      } catch (e) {
        set({ error: e instanceof ApiError ? e : new ApiError(0, "unavailable") });
      }
    },
    select: (key) => set({ selected: key }),
    create: (head, copyFrom) => write(() => api<Answer>("/api/admin/templates", { body: { ...head, copyFrom } })),
    change: (key, fn) => {
      const current = get().templates?.find((t) => t.id === key);
      if (!current) return Promise.resolve(messageOf(new ApiError(404, "not_found")));
      const t = fn(current);
      return write(() => api<Answer>(`/api/admin/templates/${encodeURIComponent(key)}`, { body: { version: current.version, template: { path: t.path, lang: t.lang, sizes: t.sizes, type: t.type, sec: t.sec, shown: t.shown } } }));
    },
    remove: (key) => write(() => api<Answer>(`/api/admin/templates/${encodeURIComponent(key)}`, { method: "DELETE" })).then((problem) => (problem ? problem : (set({ selected: "" }), ""))),
  };
});
