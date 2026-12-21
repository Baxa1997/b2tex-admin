/**
 * POST /api/gold/import (B2Tex staff): adds the contacts of a file the browser has read.
 *   fileName         the file's name, kept on each contact
 *   rows             up to 200 of { buyerType, country, looksFor, volume, company, person, title, email, phone, website }
 *   skipDuplicates   leave out a row whose email is already in the base or came earlier in the file (default true)
 *   shown            show the new contacts to factories at once (default false)
 * Answers { added, duplicates, failed: [ { row, error } ], contacts, price }.
 */
import { GOLD_PRICE } from "@/data/gold";
import { route } from "@/server/api";
import { importContacts, listGold } from "@/server/gold";

export const POST = route(["admin"], async ({ me, body }) => {
  const result = await importContacts(me, body);
  return { ...result, contacts: await listGold(me), price: GOLD_PRICE };
});
