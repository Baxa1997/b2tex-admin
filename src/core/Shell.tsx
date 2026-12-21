"use client";
/**
 * Portal frame: top bar (organisation, search, tokens, notifications, profile
 * menu with language switch and sign-out), market ticker, sidebar, main area,
 * modal + toast hosts and the onboarding tour.
 *
 * It loads the signed-in user from /api/auth/me before showing anything, and
 * sends the visitor to /login when there is no session.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Role } from "@/data/types";
import { PERSON } from "@/data/reference";
import { Icon, Loading, ModalFrame, ModalHost, ToastHost } from "@/ui";
import { LangMenu } from "@/ui/LangMenu";
import { openChangePassword } from "@/modules/team/ChangePassword";
import { NAV, defaultView, isLocked } from "./nav";
import { initials, useAuth } from "./store/auth";
import { useCounts } from "./store/counts";
import { refreshWallet, useWallet } from "./store/wallet";
import { useOrg, useSession } from "./store/session";
import { openModal, toast, useUi } from "./store/ui";
import { useSettingsRows } from "./store/settings";
import { Tour } from "./Tour";
import { RouteProvider } from "./route";

const NOTIFICATIONS: Record<Role, [string, string][]> = {
  admin: [
    ["shield", "4 verification requests waiting"],
    ["wallet", "SP-5517 documents complete · release payment"],
    ["cert", "OEKO-TEX of Bukhara Terry Mill expired"],
  ],
  buyer: [
    ["tender", "4 proposals on TN-1187"],
    ["kanban", "Stage 5 Sewing sent for your review"],
    ["inbox", "Samarkand Basic Wear answered your request"],
  ],
  maker: [
    ["tender", "New tender TN-1210 matches your specialisation"],
    ["cert", "OEKO-TEX expires in 23 days"],
    ["inbox", "Little Ones GmbH sent a request"],
  ],
};

function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

export function Shell({ role, children }: { role: Role; children: ReactNode }) {
  const mounted = useMounted();
  const navOpen = useUi((s) => s.navOpen);
  const setNavOpen = useUi((s) => s.setNavOpen);
  const pathname = usePathname();
  const status = useAuth((s) => s.status);
  const me = useAuth((s) => s.me);
  const load = useAuth((s) => s.load);

  // Who is signed in. The proxy has already checked the cookie; this loads the profile.
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (status === "signed_out") window.location.replace("/login");
  }, [status]);

  // The company's token balance, for the top bar. B2Tex staff have no wallet.
  const hasWallet = me ? me.role !== "admin" : false;
  useEffect(() => {
    if (hasWallet) refreshWallet();
  }, [hasWallet]);

  // The manufacturer's passport status decides which sections are open.
  useEffect(() => {
    const mst = me?.role === "maker" ? me.org?.makerStatus : null;
    if (mst) useSession.setState({ mst });
  }, [me]);

  // Route context for everything in the shell, including dialogs (ModalHost)
  // and the top bar, which render outside the page's own <ViewOutlet>.
  const route = useMemo(() => {
    const parts = pathname.split("/").filter(Boolean);
    const dec = (x: string) => {
      try {
        return decodeURIComponent(x);
      } catch {
        return x;
      }
    };
    return { role, view: parts[1] || defaultView(role), rest: parts.slice(2).map(dec) };
  }, [pathname, role]);

  useEffect(() => {
    document.body.classList.toggle("nav-open", navOpen);
  }, [navOpen]);

  // Close the mobile menu and scroll to top on navigation.
  useEffect(() => {
    setNavOpen(false);
    window.scrollTo(0, 0);
  }, [pathname, setNavOpen]);

  // Mobile stacked tables: copy each column header into data-l of its cells.
  useEffect(() => {
    const label = () => {
      for (const c of document.querySelectorAll<HTMLTableCellElement>(".stack td:not([data-l])")) {
        let i = 0;
        let p: Element | null = c;
        while ((p = p.previousElementSibling)) i += (p as HTMLTableCellElement).colSpan;
        c.dataset.l = c.closest("table")?.rows[0]?.cells[i]?.textContent || "";
      }
    };
    const ob = new MutationObserver(label);
    ob.observe(document.body, { childList: true, subtree: true });
    return () => ob.disconnect();
  }, []);

  if (!mounted || status === "loading" || status === "signed_out") return <ShellSkeleton role={role} />;

  if (status === "error" || !me) {
    return (
      <div className="login">
        <div className="card login-card">
          <h1>Could not load your account</h1>
          <p className="mut">The server did not answer. Check your connection and try again.</p>
          <button className="btn m" type="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <RouteProvider value={route}>
      <header className="top">
        <TopBar role={role} />
        <Ticker />
      </header>
      <div className="app">
        <Sidebar role={role} />
        <main className="main" id="main" tabIndex={-1} onClick={() => navOpen && setNavOpen(false)}>
          {children}
        </main>
      </div>
      <ModalHost />
      <ToastHost />
      <Tour role={role} />
    </RouteProvider>
  );
}

/**
 * The frame's outline while the signed-in user loads. It has the real frame's
 * bars and widths, so nothing moves when the user arrives, and no text that
 * would first show in English.
 */
function ShellSkeleton({ role }: { role: Role }) {
  const line = (w: number, h = 11) => <i className="sk" style={{ width: w, height: h }} />;
  return (
    <>
      <header className="top" aria-hidden="true">
        <div className="bar">
          <span className="ib burger" />
          <span className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/b2tex-logo.png" alt="" />
            <div data-noi18n>
              <b>b2tex</b>
            </div>
          </span>
          <i className="sk skorg" />
          <div className="sp"></div>
          <i className="sk sksrch" />
          {role !== "admin" ? <i className="sk sktok" /> : null}
          <i className="sk" style={{ width: 40, height: 40, borderRadius: 10 }} />
          <i className="sk" style={{ width: 38, height: 38, borderRadius: "50%" }} />
        </div>
        <div className="tick"></div>
      </header>
      <div className="app">
        <aside className="side" aria-hidden="true">
          {NAV[role].map(([g, items], gi) => (
            <Fragment key={g}>
              <div className="grp">{line(72, 8)}</div>
              <nav className="nav">
                {items.map((it, i) => (
                  <span key={it.key} className="sknav">
                    <i className="sk" style={{ width: 18, height: 18, borderRadius: 6 }} />
                    {line(74 + ((i * 37 + gi * 23) % 72))}
                  </span>
                ))}
              </nav>
            </Fragment>
          ))}
        </aside>
        <main className="main" id="main">
          <Loading kind="route" />
        </main>
      </div>
    </>
  );
}

function TopBar({ role }: { role: Role }) {
  const router = useRouter();
  const balance = useWallet((s) => s.wallet?.balance);
  const me = useAuth((s) => s.me);
  const signOut = useAuth((s) => s.signOut);
  const navOpen = useUi((s) => s.navOpen);
  const setNavOpen = useUi((s) => s.setNavOpen);
  const setTour = useUi((s) => s.setTour);
  const setGlobalQuery = useUi((s) => s.setGlobalQuery);
  const [open, setOpen] = useState<"" | "org" | "me">("");
  const bar = useRef<HTMLDivElement>(null);
  const o = useOrg(role);
  // [name, position, initials] of the signed-in user
  const p: [string, string, string] = me ? [me.user.name || me.user.email, me.user.position, initials(me.user.name || me.user.email)] : PERSON[role];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Element;
      if (!t.closest(".menu") && !t.closest(".dd > button")) setOpen("");
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen("");
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const notifications = () =>
    openModal(
      <ModalFrame title="Notifications">
        <div className="list">
          {NOTIFICATIONS[role].map((n) => (
            <div key={n[1]} className="li">
              <div className="ico">
                <Icon name={n[0]} />
              </div>
              <div className="tx">
                <b>{n[1]}</b>
                <span>Today</span>
              </div>
            </div>
          ))}
        </div>
      </ModalFrame>
    );

  return (
    <div className="bar" ref={bar}>
      <button className="ib burger" type="button" aria-label="Open menu" onClick={() => setNavOpen(!navOpen)}>
        <svg className="i" viewBox="0 0 24 24">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <Link className="brand" href={`/${role}/${defaultView(role)}`} aria-label="B2Tex portal home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/b2tex-logo.png" alt="" />
        <div>
          <b>b2tex</b>
          <small>The new standard of textile</small>
        </div>
      </Link>
      <div className={open === "org" ? "dd open" : "dd"}>
        <button className="org" type="button" aria-haspopup="true" aria-expanded={open === "org"} aria-label="Organisation" onClick={() => setOpen(open === "org" ? "" : "org")}>
          <span className="oav" data-noi18n>
            {o.av}
          </span>
          <span className="ot">
            <b data-noi18n>{o.n}</b>
            <small>{o.sub}</small>
          </span>
          <svg className="i" viewBox="0 0 24 24">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <div className="menu" role="menu">
          <div className="mlab">Organisations</div>
          {/* A user belongs to one organisation; more can be requested below. */}
          <button type="button" className="mi on" role="menuitemradio" aria-checked onClick={() => setOpen("")}>
            <span className="oav" data-noi18n>
              {o.av}
            </span>
            <span>
              <b style={{ display: "block" }} data-noi18n>
                {o.n}
              </b>
              <span className="sm mut">{o.sub}</span>
            </span>
            <span className="ck">
              <Icon name="check2" />
            </span>
          </button>
          <div className="msep"></div>
          <button className="mi" type="button" onClick={() => toast("Request to add an organisation sent to the B2Tex team")}>
            <Icon name="plus" /> Add organisation
          </button>
        </div>
      </div>
      <div className="sp"></div>
      <label className="srch">
        <Icon name="search" />
        <input
          placeholder="Search factories, tenders, HS codes"
          aria-label="Search"
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const v = e.currentTarget.value.trim();
            if (!v) return;
            setGlobalQuery(v);
            router.push(role === "admin" ? "/admin/manufacturers" : `/${role}/map`);
          }}
        />
      </label>
      {role !== "admin" && (
        <button className="tok" type="button" aria-label="Token balance" onClick={() => router.push(`/${role}/tokens`)}>
          <Icon name="token" />
          <span className="num">{balance ?? "…"}</span>
        </button>
      )}
      <button className="ib" type="button" aria-label="Notifications" onClick={notifications}>
        <svg className="i" viewBox="0 0 24 24">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        <i className="dot"></i>
      </button>
      <div className={open === "me" ? "dd open" : "dd"}>
        <button className="av meb" type="button" aria-haspopup="true" aria-expanded={open === "me"} aria-label="Profile" onClick={() => setOpen(open === "me" ? "" : "me")} data-noi18n>
          {p[2]}
        </button>
        <div className="menu r" role="menu">
          <div className="mhd">
            <div className="av" data-noi18n>
              {p[2]}
            </div>
            <div>
              <b style={{ display: "block" }} data-noi18n>
                {p[0]}
              </b>
              <span className="sm mut" data-noi18n>
                {[p[1], o.n].filter(Boolean).join(" · ")}
              </span>
            </div>
          </div>
          <div className="msep"></div>
          {role !== "admin" ? (
            <>
              <Link className="mi" href={`/${role}/${role === "maker" ? "profile" : "company"}`} onClick={() => setOpen("")}>
                <Icon name="user" /> My profile
              </Link>
              <Link className="mi" href={`/${role}/tokens`} onClick={() => setOpen("")}>
                <Icon name="token" /> {balance == null ? "Tokens" : `Tokens · ${balance}`}
              </Link>
              <button
                className="mi"
                type="button"
                onClick={() => {
                  setOpen("");
                  setTour(0);
                }}
              >
                <Icon name="map" /> Take the tour
              </button>
              <Link className="mi" href={`/${role}/help`} onClick={() => setOpen("")}>
                <Icon name="help" /> Help centre
              </Link>
            </>
          ) : (
            <Link className="mi" href="/admin/settings/auditlog" onClick={() => setOpen("")}>
              <Icon name="log" /> Audit log
            </Link>
          )}
          <button
            className="mi"
            type="button"
            onClick={() => {
              setOpen("");
              openChangePassword();
            }}
          >
            <Icon name="lock" /> Change password
          </button>
          <div className="msep"></div>
          <div className="mlab">Language</div>
          <div className="mlangf">
            <LangMenu
              variant="field"
              onChange={() => {
                setOpen("");
                toast("Language changed");
              }}
            />
          </div>
          <div className="msep"></div>
          <button
            className="mi"
            type="button"
            onClick={() => {
              setOpen("");
              void signOut();
            }}
          >
            <Icon name="arrow" /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

function Ticker() {
  const rows = useSettingsRows("tickers").filter((t) => t.on === "Yes");
  const all = [...rows, ...rows];
  return (
    <div className="tick" aria-label="Market prices">
      <div className="lab">Market</div>
      <div className="tr">
        {all.map((t, i) => {
          const ch = Number(t.ch);
          return (
            <span key={i}>
              <b>{String(t.n)}</b>
              {String(t.v)}{" "}
              <i className={ch >= 0 ? "up" : "dn"} style={{ fontStyle: "normal" }}>
                {`${ch >= 0 ? "▲" : "▼"} ${Math.abs(ch).toFixed(1)}%`}
              </i>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Sidebar({ role }: { role: Role }) {
  const pathname = usePathname();
  const mst = useSession((s) => s.mst);
  const view = pathname.split("/")[2] || defaultView(role);
  // Requests and tenders are on the backend: their badges are the real numbers waiting for this user.
  const waiting = useCounts((s) => s.requests);
  const tenders = useCounts((s) => s.tenders);
  const orders = useCounts((s) => s.orders);
  const passwords = useCounts((s) => s.passwords);
  const certificates = useCounts((s) => s.certificates);
  const stands = useCounts((s) => s.stands);
  const applications = useCounts((s) => s.waitlist);
  const signedIn = useAuth((s) => s.status === "ready");
  useEffect(() => {
    if (!signedIn) return;
    const refresh = () => void useCounts.getState().refresh();
    refresh();
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 60_000);
    return () => clearInterval(timer);
  }, [signedIn, role]);
  const badgeOf = (key: string, sample: number | undefined) => (key === "requests" ? (waiting ?? 0) : key === "tenders" ? (tenders ?? 0) : key === "tracking" || key === "orders" ? (orders ?? 0) : key === "team" || key === "passwords" ? (passwords ?? 0) : key === "certificates" && role !== "buyer" ? (certificates ?? 0) : key === "events" && role === "admin" ? (stands ?? 0) : key === "waitlist" ? (applications ?? 0) : (sample ?? 0));
  return (
    <aside className="side" id="side">
      {NAV[role].map(([g, items]) => (
        <Fragment key={g}>
          <div className="grp">{items.length === 1 && items[0].label === g ? null : g}</div>
          <nav className="nav">
            {items.map((it) => (
              <Link key={it.key} href={`/${role}/${it.key}`} data-nav={it.key} className={it.key === view ? "on" : undefined}>
                <Icon name={it.icon} />
                {it.label}
                {isLocked(role, it.key, mst) ? (
                  <span className="lk">
                    <Icon name="lock" />
                  </span>
                ) : badgeOf(it.key, it.badge) ? (
                  <span className="bd">{badgeOf(it.key, it.badge)}</span>
                ) : null}
              </Link>
            ))}
          </nav>
        </Fragment>
      ))}
    </aside>
  );
}
