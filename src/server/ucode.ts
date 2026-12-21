/**
 * Server-side client for the ucode backend. Never import this from a client
 * component: it holds the API key, which can create and delete tables.
 * Request formats and quirks are documented in docs/ucode-api.md.
 */
import "server-only";

const API_URL = process.env.UCODE_API_URL ?? "";
const AUTH_URL = process.env.UCODE_AUTH_URL ?? "";
const API_KEY = process.env.UCODE_API_KEY ?? "";
/** Where ucode serves stored files from. */
const CDN_URL = (process.env.UCODE_CDN_URL || "https://cdn.u-code.io").replace(/\/+$/, "");
const TIMEOUT_MS = 15_000;
const FILE_TIMEOUT_MS = 60_000;

export class UcodeError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
    where: string
  ) {
    super(`ucode ${where} -> HTTP ${status}: ${detail}`);
  }
}

/** True when the ucode settings are present (see .env.example). */
export const ucodeConfigured = () => Boolean(API_URL && AUTH_URL && API_KEY);

async function request<T>(base: string, method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  if (!ucodeConfigured()) throw new UcodeError(0, "UCODE_API_URL, UCODE_AUTH_URL or UCODE_API_KEY is not set", path);
  let res: Response;
  try {
    res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new UcodeError(0, e instanceof Error ? e.message : "network error", `${method} ${path.split("?")[0]}`);
  }
  const text = await res.text();
  let json: { data?: unknown; description?: string } | null = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // not JSON: reported below
  }
  if (!res.ok) {
    const detail = typeof json?.data === "string" ? json.data : json?.description || text.slice(0, 200);
    throw new UcodeError(res.status, String(detail).replaceAll(API_KEY, "<key>"), `${method} ${path.split("?")[0]}`);
  }
  return (json?.data ?? null) as T;
}

const keyHeaders = () => ({ Authorization: "API-KEY", "X-API-KEY": API_KEY });

/** Data API call with the API key. Resolves to the response's `data`. */
export const api = <T>(method: string, path: string, body?: unknown) => request<T>(API_URL, method, path, body, keyHeaders());

/** Sign-in API call. `withKey: false` for calls made on behalf of a visitor (login). */
export const authApi = <T>(method: string, path: string, body?: unknown, opts: { withKey?: boolean; headers?: Record<string, string> } = {}) =>
  request<T>(AUTH_URL, method, path, body, { ...(opts.withKey === false ? {} : keyHeaders()), ...opts.headers });

let project: Promise<{ projectId: string; environmentId: string }> | null = null;

/** Project and environment the API key is bound to (asked once per server process). */
export function getProject() {
  project ??= api<{ project_id: string; environment_id: string }>("GET", "/v1/api-key/validate")
    .then((d) => ({ projectId: d.project_id, environmentId: d.environment_id }))
    .catch((e) => {
      project = null; // do not cache a failure
      throw e;
    });
  return project;
}

type Row = Record<string, unknown> & { guid: string };

/**
 * Filter values: an array matches exactly (any of the values); a plain string
 * matches loosely (contains, any case), so use arrays for ids and emails.
 */
export type Filter = Record<string, string | number | boolean | string[]>;

export const ucode = {
  /** Rows of a table. Linked rows come along as `<column>_data`. */
  async list<T extends Row = Row>(table: string, filter: Filter = {}, limit = 100, offset = 0): Promise<T[]> {
    // The POST list call, because the GET one loses "+" in filter values.
    const d = await api<{ data?: { response?: T[] | null } }>("POST", `/v2/object/get-list/${table}`, { data: { ...filter, limit, offset } });
    return d?.data?.response ?? [];
  },
  /** Every row that matches, read 500 at a time (at most 10,000). */
  async listAll<T extends Row = Row>(table: string, filter: Filter = {}): Promise<T[]> {
    const page = 500;
    const out: T[] = [];
    for (let offset = 0; offset < 10_000; offset += page) {
      const rows = await ucode.list<T>(table, filter, page, offset);
      out.push(...rows);
      if (rows.length < page) break;
    }
    return out;
  },
  async create<T extends Row = Row>(table: string, data: Record<string, unknown>): Promise<T> {
    const d = await api<{ data: T }>("POST", `/v2/items/${table}`, { data });
    return d.data;
  },
  /** Changes only the fields given. */
  async update(table: string, guid: string, data: Record<string, unknown>): Promise<void> {
    await api("PUT", `/v2/items/${table}`, { data: { ...data, guid } });
  },
  /**
   * Deletes a row. Deleting a `portal_user` row also unlinks the user from the
   * project and removes their ucode account when no other project uses it.
   */
  async remove(table: string, guid: string): Promise<void> {
    await api("DELETE", `/v2/items/${table}/${guid}`, { data: {} });
  },
};

/* ---------- file storage ---------- */

/** A file in ucode's storage: its id, its name there and its path under the storage address. */
export interface StoredFile {
  id: string;
  name: string;
  link: string;
}

/**
 * ucode's file storage. Anyone who knows the storage address can list and
 * download what is in it, without signing in. So only store bytes that are
 * already encrypted (see files.ts), under names that say nothing.
 */
export const storage = {
  async put(bytes: Uint8Array, name: string, folder: string): Promise<StoredFile> {
    if (!ucodeConfigured()) throw new UcodeError(0, "ucode is not configured", "file upload");
    const form = new FormData();
    form.append("file", new Blob([bytes as BlobPart], { type: "application/octet-stream" }), name);
    let res: Response;
    try {
      res = await fetch(`${API_URL}/v1/files/folder_upload?folder_name=${encodeURIComponent(folder)}`, {
        method: "POST",
        headers: keyHeaders(),
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(FILE_TIMEOUT_MS),
      });
    } catch (e) {
      throw new UcodeError(0, e instanceof Error ? e.message : "network error", "file upload");
    }
    const d = ((await res.json().catch(() => null)) as { data?: { id?: string; file_name_disk?: string; link?: string } | string } | null)?.data;
    if (!res.ok || !d || typeof d === "string" || !d.id || !d.file_name_disk || !d.link) {
      throw new UcodeError(res.status, typeof d === "string" ? d.replaceAll(API_KEY, "<key>") : "unexpected answer", "file upload");
    }
    return { id: d.id, name: d.file_name_disk, link: d.link };
  },

  async get(link: string): Promise<Buffer> {
    let res: Response;
    try {
      res = await fetch(`${CDN_URL}/${link.replace(/^\/+/, "")}`, { cache: "no-store", signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
    } catch (e) {
      throw new UcodeError(0, e instanceof Error ? e.message : "network error", "file download");
    }
    if (!res.ok) throw new UcodeError(res.status, "the stored file could not be read", "file download");
    return Buffer.from(await res.arrayBuffer());
  },

  /** Removes the file and its record. (`DELETE /v1/files/{id}` does not do this: see docs/ucode-api.md.) */
  async remove(f: { id: string; name: string }): Promise<void> {
    await api("DELETE", "/v1/files", { objects: [{ object_id: f.id, object_name: f.name }] });
  },
};
