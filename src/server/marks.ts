/**
 * What one user marked for themselves: an exhibition saved to "My
 * exhibitions", an article read, liked or kept for later.
 *
 * ucode table `user_mark`: one row per user, kind and record (the record by
 * its code, "EV-0001", "NW-0001"). A mark is the user's own: nobody else reads
 * it, and the counts shown to everyone (an article's readers and likes) are
 * kept on the article (news.ts).
 */
import "server-only";
import { inOrder } from "./queue";
import { ucode } from "./ucode";

export type MarkKind = "exhibition_saved" | "article_read" | "article_liked" | "article_saved";

type Row = { guid: string; user_id?: string | null; kind?: string | null; ref?: string | null };

const TABLE = "user_mark";

/** The codes this user marked, per kind. */
export async function marksOf(userId: string): Promise<Record<MarkKind, Set<string>>> {
  const out: Record<MarkKind, Set<string>> = { exhibition_saved: new Set(), article_read: new Set(), article_liked: new Set(), article_saved: new Set() };
  for (const r of await ucode.listAll<Row>(TABLE, { user_id: [userId] })) {
    if (r.kind && r.kind in out && r.ref) out[r.kind as MarkKind].add(r.ref);
  }
  return out;
}

/**
 * Sets or clears one mark. Answers whether anything changed, so the caller
 * counts a reader or a like once however often it is asked.
 */
export function setMark(userId: string, kind: MarkKind, ref: string, on: boolean): Promise<boolean> {
  return inOrder(`mark:${userId}:${kind}:${ref}`, async () => {
    const rows = await ucode.list<Row>(TABLE, { user_id: [userId], kind: [kind], ref: [ref] }, 10);
    if (on) {
      if (rows.length) return false;
      await ucode.create(TABLE, { user_id: userId, kind, ref });
      return true;
    }
    for (const r of rows) await ucode.remove(TABLE, r.guid);
    return rows.length > 0;
  });
}

/** Removes every user's marks on a record that is being deleted. */
export async function dropMarksOn(ref: string): Promise<void> {
  for (const r of await ucode.listAll<Row>(TABLE, { ref: [ref] })) await ucode.remove(TABLE, r.guid).catch(() => undefined);
}
