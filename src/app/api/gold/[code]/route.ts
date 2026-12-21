/**
 * POST   /api/gold/{code} { action }
 *   an audited manufacturer   open: takes the price from the factory's wallet and opens the contact
 *                             for the whole company (402 "not_enough_tokens" with the balance and
 *                             the price when the wallet is short; opening again costs nothing)
 *   B2Tex staff               save { ...the fields of POST /api/gold } | show | hide
 * DELETE /api/gold/{code} (B2Tex staff): deletes a contact no factory has opened.
 * Each answers { contacts, price }: the asker's list as it is now.
 */
import { GOLD_PRICE } from "@/data/gold";
import { fail, oneOf, route } from "@/server/api";
import { changeContact, listGold, openContact, removeContact, showContact } from "@/server/gold";

type Params = { code: string };

export const POST = route<Params>(["maker", "admin"], async ({ me, params, body }) => {
  if (me.role === "admin") {
    const action = oneOf(body.action, ["save", "show", "hide"] as const);
    if (!action) throw fail("invalid_action");
    if (action === "save") await changeContact(me, params.code, body);
    else await showContact(me, params.code, action === "show");
  } else {
    if (body.action !== "open") throw fail("invalid_action");
    await openContact(me, params.code);
  }
  return { contacts: await listGold(me), price: GOLD_PRICE };
});

export const DELETE = route<Params>(["admin"], async ({ me, params }) => {
  await removeContact(me, params.code);
  return { contacts: await listGold(me), price: GOLD_PRICE };
});
