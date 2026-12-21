/**
 * POST /api/auth/password { current, password }: a signed-in person changes their own password.
 * The current one is checked first. Every other session of the person ends; this browser gets a
 * new one. Errors: wrong_password | password_short | password_long | password_is_email |
 * password_same | password_elsewhere (the account's password belongs to ucode) | rate_limited.
 */
import { fail, route } from "@/server/api";
import { allow } from "@/server/http";
import { changePassword } from "@/server/passwords";
import { createSession } from "@/server/session";

export const POST = route(["maker", "buyer", "admin"], async ({ me, body }) => {
  // Slows down guessing the current password from a browser left open.
  if (!allow("password:" + me.user.id, 8, 10 * 60_000)) throw fail("rate_limited", 429);
  await createSession(await changePassword(me, body.current, body.password));
  return {};
});
