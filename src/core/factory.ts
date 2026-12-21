"use client";
/**
 * Buyer anonymity in the screens that still show sample data (tenders,
 * requests, certificates, services): a factory is shown as "Factory T-xxxx"
 * until the buyer's company opens its passport. Which factories are open comes
 * from the server, with the signed-in profile (/api/auth/me).
 *
 * The catalog and the map do not use this: the server sends them no hidden
 * names in the first place (see server/factories.ts).
 */
import { useAuth } from "./store/auth";
import { useRoute } from "./route";

export function useFactoryAccess() {
  const { role } = useRoute();
  const unlocked = useAuth((s) => s.me?.unlocked);
  const isOpen = (id: string) => role !== "buyer" || Boolean(unlocked?.includes(id));
  return {
    /** True when the current panel may see the factory's identity and contacts. */
    isOpen,
    /** Display name respecting buyer anonymity. */
    name: (f: { id: string; name: string }) => (isOpen(f.id) ? f.name : `Factory ${f.id}`),
  };
}
