/**
 * GET  /api/gold: the Gold Base. For an audited manufacturer the contacts that are shown: what
 *      kind of buyer each is, and the company and how to reach it only for the ones its factory
 *      has opened. For B2Tex staff every contact with the factories that opened it. Other
 *      manufacturers get 403 "audit_required"; buyers have no access at all.
 * POST /api/gold (B2Tex staff): adds a contact.
 *   buyerType, country, looksFor, volume, checkedOn   what every audited factory sees
 *   company, person, title, email, phone, website     what a factory sees once it has opened it
 *   shown, source, note
 * Both answer { contacts, price }; POST also { code } of the new one.
 */
import { GOLD_PRICE } from "@/data/gold";
import { route } from "@/server/api";
import { addContact, listGold } from "@/server/gold";

export const GET = route(["maker", "admin"], async ({ me }) => ({ contacts: await listGold(me), price: GOLD_PRICE }));

export const POST = route(["admin"], async ({ me, body }) => {
  const code = await addContact(me, body);
  return { code, contacts: await listGold(me), price: GOLD_PRICE };
});
