/**
 * Sidebar navigation per panel, and the mapping of URL view slugs.
 * URL scheme: /{role}/{view}/{...rest}, e.g. /buyer/tenders/TN-1187.
 *
 * Prototype view key -> slug:
 *   maker: dash→dashboard, track→tracking, certs→certificates (others unchanged)
 *   buyer: bdash→dashboard, catalog→manufacturers, btenders→tenders, brequests→requests,
 *          showroom→stock, btrack→tracking, certdb→certificates, bprofile→company
 *   admin: adash→dashboard, amap→map, achat→chat, amakers→manufacturers, abuyers→buyers,
 *          acheck→audit, atender→tenders, astock→stock, aorders→orders, areq→requests,
 *          acerts→certificates, alogi→logistics, aevents→events, anews→news, ahunt→hunt,
 *          agold→gold, atok→tokens, settings→settings
 *   buyer: tnew→new-tender (not in the menu; only buyers publish tenders)
 */
import type { MakerStatus, Role } from "@/data/types";
import type { IconName } from "@/ui/icons";

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  /** "lock": closed for basic makers; "lockv": closed unless audited. */
  lock?: "lock" | "lockv";
  /** A sample number, for a screen that still runs on sample data. "requests", "tenders" and "tracking" show live counts instead (core/store/counts.ts). */
  badge?: number;
}
export type NavGroup = [string, NavItem[]];

const i = (key: string, label: string, icon: IconName, extra: Partial<NavItem> = {}): NavItem => ({ key, label, icon, ...extra });

export const NAV: Record<Role, NavGroup[]> = {
  maker: [
    ["Overview", [i("dashboard", "Dashboard", "dash"), i("map", "Production map", "map")]],
    [
      "Sales",
      [
        i("tenders", "Tenders", "tender", { lock: "lock" }),
        i("requests", "Buyer requests", "inbox", { lock: "lock" }),
        i("stock", "Stock Place", "box", { lock: "lock" }),
        i("tracking", "Production track", "kanban", { lock: "lock" }),
      ],
    ],
    [
      "Platform",
      [
        i("events", "Exhibitions", "event"),
        i("certificates", "My certificates", "cert"),
        i("logistics", "Logistics", "truck"),
        i("news", "News", "doc"),
        i("hunt", "TexHunter", "users"),
        i("gold", "Gold Base", "gold", { lock: "lockv" }),
        i("help", "Help centre", "help"),
      ],
    ],
    [
      "Account",
      [
        i("profile", "Company & verification", "shield"),
        i("tokens", "Tokens", "token"),
        i("team", "Users & roles", "users"),
        i("audit", "Audit", "shield"),
      ],
    ],
  ],
  buyer: [
    ["Overview", [i("dashboard", "Dashboard", "dash"), i("map", "Production map", "map")]],
    [
      "Sourcing",
      [
        i("manufacturers", "Manufacturers", "grid"),
        i("tenders", "My tenders", "tender"),
        i("requests", "My requests", "inbox"),
        i("stock", "Stock Place", "store"),
        i("tracking", "Order tracking", "kanban"),
      ],
    ],
    [
      "Platform",
      [
        i("certificates", "Certificate base", "cert"),
        i("events", "Exhibitions", "event"),
        i("logistics", "Logistics", "truck"),
        i("news", "News", "doc"),
        i("hunt", "TexHunter", "users"),
      ],
    ],
    [
      "Account",
      [
        i("services", "Extra services", "tool"),
        i("tokens", "Tokens", "token"),
        i("company", "My company", "user"),
        i("team", "Users & roles", "users"),
        i("help", "Help centre", "help"),
      ],
    ],
  ],
  admin: [
    ["Overview", [i("dashboard", "Analytics", "chart"), i("map", "Map overview", "map"), i("chat", "Chat", "inbox", { badge: 1 })]],
    [
      "Participants",
      [
        // Applications from the website; approving one creates the company and its first user.
        i("waitlist", "Waitlist", "list"),
        i("manufacturers", "Manufacturers", "factory"),
        i("buyers", "Buyers", "globe"),
        i("audit", "Audit", "shield"),
        // Certificates that factories sent for a check.
        i("certificates", "Certificates", "cert"),
        // People who pressed "Forgot your password?" and wait for a link.
        i("passwords", "Password requests", "lock"),
      ],
    ],
    [
      "Trade",
      [
        i("tenders", "Tender", "tender"),
        i("stock", "StockPlace", "store"),
        i("orders", "Production track", "kanban"),
        i("requests", "Requests", "inbox"),
      ],
    ],
    [
      "Content",
      [
        i("logistics", "Logistics", "truck"),
        i("events", "Events", "event"),
        i("news", "News", "doc"),
        i("hunt", "TexHunter", "users"),
      ],
    ],
    ["Extra modules", [i("gold", "Gold Base", "gold"), i("tokens", "Tokens", "token")]],
    ["Settings", [i("settings", "Settings", "settings")]],
  ],
};

/** Routes that exist but are not in the menu. */
export const HIDDEN: Record<Role, NavItem[]> = {
  maker: [],
  buyer: [i("new-tender", "New tender", "tender")],
  admin: [],
};

export const ROLE_META: Record<Role, { label: string; icon: IconName }> = {
  maker: { label: "Manufacturer", icon: "factory" },
  buyer: { label: "Buyer", icon: "globe" },
  admin: { label: "Admin", icon: "shield" },
};

export const navItems = (role: Role) => [...NAV[role].flatMap((g) => g[1]), ...HIDDEN[role]];
export const navItem = (role: Role, view: string) => navItems(role).find((x) => x.key === view);
export const navLabel = (role: Role, view: string) => navItem(role, view)?.label ?? "Back";
export const defaultView = (role: Role) => NAV[role][0][1][0].key;

/** Maker sections closed until verification (tenders, requests, stock, tracking) or the audit (gold). */
export const isLocked = (role: Role, view: string, mst: MakerStatus) =>
  role === "maker" && ((["tenders", "requests", "stock", "tracking"].includes(view) && mst === "basic") || (view === "gold" && mst !== "audited"));
