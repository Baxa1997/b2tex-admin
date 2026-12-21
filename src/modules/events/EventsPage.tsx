"use client";
/**
 * Exhibitions for the maker and buyer panels (/maker/events, /buyer/events):
 * the calendar B2Tex staff keep. The next partner exhibition with a countdown,
 * filters, month chips, the list, a month calendar, directions and the user's
 * own exhibitions. /{role}/events/{code} shows one event.
 *
 * On a partner event a manufacturer asks for a stand (a B2Tex manager confirms
 * or declines it) and a buyer registers as a guest. Of everyone else the page
 * shows numbers only: stands left, manufacturers taking part.
 *
 * Data: GET /api/exhibitions; POST /api/exhibitions/{code}
 * { ask_stand | register | cancel_entry | bookmark }.
 */
import { useCallback, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { DetailPage, Dropdown, Icon, LoadError, Loading, Page, Pill, type ListConfig } from "@/ui";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { openModal, toast } from "@/core/store/ui";
import { KIND_NAME, daysUntil, isActive, lengthOf, phaseOf, placeOf, takesEntries, type Exhibition, type ExhibitionList } from "@/data/exhibitions";
import { today } from "@/data/orders";
import type { Role } from "@/data/types";
import { MONTHS, cx, fd, hsh } from "@/lib/format";
import { ConfirmDialog, ExternalLink, typed } from "@/modules/companies/real";
import { GuestDialog, MyEntriesDialog, StandDialog } from "./dialogs";
import { AboutCard, EntryPill, ProgrammeCard, WhenTag, area, initialsOf, range } from "./parts";
import { useEvents, type EvFilterKey, type EvFilters } from "./store";

/** Sends an action on an event and shows the calendar as it is after; answers the error text, "" when it went through. */
type Act = (code: string, body: Record<string, unknown>, done?: string) => Promise<string>;

export default function EventsPage() {
  const { rest } = useRoute();
  const { data, error, reload, setData } = useApi<ExhibitionList>("/api/exhibitions");
  const act = useCallback<Act>(
    async (code, body, done) => {
      try {
        setData(await api<ExhibitionList>(`/api/exhibitions/${code}`, { body }));
        if (done) toast(done);
        return "";
      } catch (e) {
        void reload();
        return messageOf(e);
      }
    },
    [setData, reload]
  );
  if (!data)
    return (
      <Page live title="Exhibitions">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <EventDetail id={rest[0]} items={data.exhibitions} act={act} />;
  return <EventsHome items={data.exhibitions} act={act} />;
}

/* ---------- shared bits ---------- */

/** An action pressed on the page itself: a problem is shown as a toast. */
const press = (act: Act, code: string, body: Record<string, unknown>, done: string) => void act(code, body, done).then((problem) => problem && toast(problem));

const toggleSave = (act: Act, x: Exhibition) => press(act, x.code, { action: "bookmark", on: !x.saved }, x.saved ? "Removed from my exhibitions" : "Saved to my exhibitions");

function SaveButton({ x, act, small }: { x: Exhibition; act: Act; small?: boolean }) {
  return (
    <button className={cx("btn", small && "s", x.saved && "on")} type="button" aria-pressed={x.saved} onClick={() => toggleSave(act, x)}>
      <Icon name="star" />
      <span>{x.saved ? "Saved" : "Save"}</span>
    </button>
  );
}

const SORTS: [string, string][] = [
  ["near", "Nearest date"],
  ["asc", "Date · earliest first"],
  ["desc", "Date · latest first"],
  ["name", "Name · A to Z"],
];

/** Filtered and sorted exhibitions. "Nearest" puts what is over or cancelled last. */
function filterEvents(items: Exhibition[], f: EvFilters, day: string) {
  const q = (f.q || "").toLowerCase().trim();
  const it = items.filter(
    (e) =>
      (!q || `${e.name} ${e.city} ${e.country} ${e.venue} ${e.direction}`.toLowerCase().includes(q)) &&
      (!f.dir || e.direction === f.dir) &&
      (!f.city || e.city === f.city) &&
      (f.m == null || f.m === "" || Number(e.startsOn.slice(5, 7)) - 1 === +f.m) &&
      (!f.y || e.startsOn.slice(0, 4) === f.y) &&
      (!f.saved || e.saved)
  );
  const s = f.s || "near";
  const over = (e: Exhibition) => Number(e.endsOn < day || e.status === "cancelled");
  return it.sort((a, b) =>
    s === "near"
      ? over(a) - over(b) || Math.abs(daysUntil(a, day)) - Math.abs(daysUntil(b, day))
      : s === "asc"
        ? a.startsOn.localeCompare(b.startsOn)
        : s === "desc"
          ? b.startsOn.localeCompare(a.startsOn)
          : a.name.localeCompare(b.name)
  );
}

/* ---------- list page ---------- */

const ACTIVE_KEYS: EvFilterKey[] = ["q", "dir", "city", "m", "y", "saved"];

function EventsHome({ items, act }: { items: Exhibition[]; act: Act }) {
  const { role, link } = useRoute();
  const mk = role === "maker";
  const day = today();
  const f = useEvents((s) => s.f);
  const filtersOpen = useEvents((s) => s.filtersOpen);
  const allDirs = useEvents((s) => s.allDirs);
  const setFilter = useEvents((s) => s.setFilter);
  const resetFilters = useEvents((s) => s.resetFilters);
  const toggleFiltersOpen = useEvents((s) => s.toggleFiltersOpen);
  const toggleAllDirs = useEvents((s) => s.toggleAllDirs);

  // The next partner exhibition that has not ended.
  const feat = items.filter((e) => takesEntries(e, day)).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  const na = ACTIVE_KEYS.filter((k) => f[k] != null && f[k] !== "").length;
  const dcount = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of items) if (e.direction) n.set(e.direction, (n.get(e.direction) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);
  const cities = useMemo(() => [...new Set(items.map((e) => e.city))].sort((a, b) => a.localeCompare(b)), [items]);
  const years = useMemo(() => [...new Set(items.map((e) => e.startsOn.slice(0, 4)))].sort(), [items]);
  const savedCount = items.filter((e) => e.saved).length;
  const mine = items.filter((e) => isActive(e.mine)).length;
  const ahead = items.filter((e) => e.status === "published" && e.endsOn >= day);

  const sel = (k: EvFilterKey, label: string, opts: [string, string][], typedOptions = false) => {
    const v = f[k] ?? "";
    return (
      <Dropdown label={label} active={v !== ""} value={v} onChange={(nv) => setFilter(k, nv)} options={[{ value: "", label: "All" }, ...opts.map(([value, n]) => ({ value, label: n, typed: typedOptions }))]} />
    );
  };

  return (
    <Page live title="Exhibitions">
      {feat ? <Hero feat={feat} role={role} href={link("events", feat.code)} act={act} /> : null}
      <section className="card evfil" style={feat ? undefined : { marginTop: 0 }}>
        <div className="evfr">
          <label className="lsrch" style={{ flex: 1 }}>
            <span>
              <Icon name="search" />
            </span>
            <input placeholder="Search exhibitions, cities, directions" value={f.q || ""} aria-label="Search exhibitions" onChange={(e) => setFilter("q", e.target.value)} />
          </label>
          <button className={cx("btn s ltb", filtersOpen && "on")} type="button" aria-pressed={filtersOpen} onClick={toggleFiltersOpen}>
            <Icon name="filter" />
            <span>{filtersOpen ? "Hide filters" : "Show filters"}</span>
            {na ? <i className="lbd">{na}</i> : null}
          </button>
          {na ? (
            <button className="btn s" type="button" onClick={resetFilters}>
              Reset
            </button>
          ) : null}
        </div>
        <div className="lfrow" hidden={!filtersOpen}>
          {sel(
            "dir",
            "Direction",
            dcount.map(([d]) => [d, d])
          )}
          {sel(
            "city",
            "City",
            cities.map((c) => [c, c]),
            true
          )}
          {sel(
            "m",
            "Month",
            MONTHS.map((m, i) => [String(i), m])
          )}
          {sel(
            "y",
            "Year",
            years.map((y) => [y, y]),
            true
          )}
        </div>
      </section>
      <div className="chips evmon">
        <button className={cx("chip", (f.m == null || f.m === "") && "on")} type="button" onClick={() => setFilter("m", "")}>
          All exhibitions
        </button>
        {MONTHS.map((m, i) => (
          <button key={m} className={cx("chip", f.m === String(i) && "on")} type="button" onClick={() => setFilter("m", String(i))}>
            {m}
          </button>
        ))}
      </div>
      <div className="evgrid">
        <aside className="evl">
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Quick access</h3>
            <div className="evdl">
              <button type="button" className={f.saved ? "on" : undefined} aria-pressed={Boolean(f.saved)} onClick={() => setFilter("saved", f.saved ? "" : "1")}>
                <Icon name="star" />
                <span>My exhibitions</span>
                <b className="num">{savedCount}</b>
              </button>
              <button type="button" onClick={() => openModal(<MyEntriesDialog items={items} maker={mk} hrefOf={(code) => link("events", code)} />)}>
                <Icon name="inbox" />
                <span>{mk ? "My stand requests" : "My registrations"}</span>
                <b className="num">{mine}</b>
              </button>
            </div>
          </div>
          <div className="card">
            <div className="ch">
              <h3>Directions</h3>
              {dcount.length > 5 ? (
                <button className="lnk" type="button" onClick={toggleAllDirs}>
                  {allDirs ? "Show less" : "Show all"}
                </button>
              ) : null}
            </div>
            <div className="evdl">
              {dcount.slice(0, allDirs ? 99 : 5).map(([d, n]) => (
                <button key={d} type="button" className={f.dir === d ? "on" : undefined} onClick={() => setFilter("dir", f.dir === d ? "" : d)}>
                  <span>{d}</span>
                  <b className="num">{n}</b>
                </button>
              ))}
            </div>
          </div>
        </aside>
        <div className="evc0" id="evlist">
          <EventList items={items} f={f} act={act} />
        </div>
        <aside className="evr">
          <EventCalendar items={items} />
          <div className="card evsvc">
            <div className="eb">Partner exhibitions</div>
            <h3>{mk ? "Take a stand through B2Tex" : "Visit as a guest of B2Tex"}</h3>
            <p className="sm mut">
              {mk
                ? "On a partner exhibition you request a stand here. A B2Tex manager confirms it and gives you the stand number."
                : "On a partner exhibition you register as a guest here, and B2Tex puts your company on the guest list."}
            </p>
          </div>
        </aside>
      </div>
      <section className="card evstat">
        {(
          [
            ["Exhibitions in calendar", items.length],
            ["Manufacturers taking part", ahead.reduce((a, e) => a + e.exhibitors, 0)],
            ["Countries", new Set(items.map((e) => e.country)).size],
            ["Partner exhibitions", items.filter((e) => e.partner).length],
          ] as [string, number][]
        ).map(([l, v]) => (
          <div key={l}>
            <b className="num">{v}</b>
            <span>{l}</span>
          </div>
        ))}
      </section>
    </Page>
  );
}

/** The next partner exhibition, with a countdown to its first day in Tashkent. */
function Hero({ feat, role, href, act }: { feat: Exhibition; role: Role; href: string; act: Act }) {
  const [now] = useState(() => Date.now());
  const ms = Math.max(0, Date.parse(`${feat.startsOn}T00:00:00+05:00`) - now);
  const cd: [string, number][] = [
    ["days", Math.floor(ms / 864e5)],
    ["hours", Math.floor(ms / 36e5) % 24],
    ["minutes", Math.floor(ms / 6e4) % 60],
  ];
  const days = lengthOf(feat);
  return (
    <section className="card evhero">
      <div className="evhl">
        <div className="eb">Featured partner exhibition</div>
        <h2 data-noi18n>{feat.name}</h2>
        <p className="mut">{role === "maker" ? "Request a stand through B2Tex and meet international buyers." : "Register as a guest and meet verified factories."}</p>
        {ms > 0 ? (
          <div className="evcount" aria-label="Time left">
            {cd.map(([l, v]) => (
              <div key={l}>
                <b className="num">{String(v).padStart(2, "0")}</b>
                <span>{l}</span>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: "18px 0" }}>
            <Pill tone="ok">On now</Pill>
          </p>
        )}
        <div className="acts">
          <Link className="btn m" href={href}>
            Details
          </Link>
          <SaveButton x={feat} act={act} />
        </div>
      </div>
      <div className="evhs">
        <div>
          <span>Manufacturers taking part</span>
          <b className="num">{feat.exhibitors}</b>
        </div>
        <div>
          <span>Dates</span>
          <b className="num" style={{ whiteSpace: "normal" }}>
            {range(feat)}
          </b>
        </div>
        <div>
          <span>Place</span>
          <b data-noi18n>{placeOf(feat)}</b>
        </div>
        <div>
          <span>Duration, days</span>
          <b className="num">{days}</b>
        </div>
      </div>
    </section>
  );
}

function EventList({ items, f, act }: { items: Exhibition[]; f: EvFilters; act: Act }) {
  const setFilter = useEvents((s) => s.setFilter);
  const it = filterEvents(items, f, today());
  return (
    <>
      <div className="evlh">
        <b>
          {f.y ? <span data-noi18n>{f.y}</span> : "All years"}{" "}
          <span className="mut">
            · found: <span className="num">{it.length}</span>
          </span>
        </b>
        <Dropdown label="Sort" align="right" value={f.s || "near"} onChange={(v) => setFilter("s", v)} options={SORTS.map(([value, label]) => ({ value, label }))} />
      </div>
      {it.length ? it.map((e) => <EventCard key={e.code} e={e} act={act} />) : <div className="card empty">{items.length ? "No exhibitions match the filters" : "No exhibitions in the calendar yet"}</div>}
    </>
  );
}

function EventCard({ e, act }: { e: Exhibition; act: Act }) {
  const { link } = useRoute();
  const href = link("events", e.code);
  const phase = phaseOf(e, today());
  return (
    <article className={cx("card evc", (phase === "ended" || phase === "cancelled") && "past")}>
      <Link className="evlogo" href={href} style={{ "--h": hsh(e.code) % 360 } as CSSProperties} aria-hidden="true" tabIndex={-1} data-noi18n>
        {initialsOf(e.name)}
      </Link>
      <div className="evb">
        <div className="evtag">
          <span>{e.direction}</span>
          <i></i>
          <span>{e.partner ? "B2Tex partner" : "International"}</span>
        </div>
        <h3>
          <Link href={href} data-noi18n>
            {e.name}
          </Link>
        </h3>
        <div className="evmeta">
          <span>
            <Icon name="event" />
            <span className="num">{range(e)}</span>
          </span>
          <span>
            <Icon name="map" />
            <bdi data-noi18n>{placeOf(e)}</bdi>
          </span>
          {e.mine && e.mine.status !== "cancelled" ? <EntryPill e={e.mine} /> : null}
        </div>
      </div>
      <div className="eva">
        <WhenTag x={e} />
        <div className="evbtn">
          <SaveButton x={e} act={act} small />
          <Link className="btn m s" href={href}>
            Details
          </Link>
        </div>
      </div>
    </article>
  );
}

const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** Month calendar; a day with exhibitions links to the first one. Opens on the month of the next exhibition. */
function EventCalendar({ items }: { items: Exhibition[] }) {
  const { link } = useRoute();
  const shift = useEvents((s) => s.calShift);
  const shiftCal = useEvents((s) => s.shiftCal);
  const day = today();
  const shown = items.filter((e) => e.status === "published");
  const next = shown.filter((e) => e.endsOn >= day).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  const [y0, mo0] = (next && next.startsOn > day ? next.startsOn : day).split("-").map(Number);
  const m0 = new Date(Date.UTC(y0, mo0 - 1 + shift, 1));
  const lead = (m0.getUTCDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth(), 1 - lead + i));
    const iso = d.toISOString().slice(0, 10);
    const inm = d.getUTCMonth() === m0.getUTCMonth();
    const es = inm ? shown.filter((e) => e.startsOn <= iso && iso <= e.endsOn) : [];
    const t = iso === day;
    return es.length ? (
      <Link key={i} href={link("events", es[0].code)} className={cx("on", t && "t")} title={es.map((e) => e.name).join(", ")} data-noi18n>
        {d.getUTCDate()}
      </Link>
    ) : (
      <span key={i} className={cx(!inm && "o", t && "t") || undefined}>
        {d.getUTCDate()}
      </span>
    );
  });
  return (
    <div className="card evcal">
      <div className="ch">
        <b>{m0.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</b>
        <div className="acts">
          <button className="ib" type="button" aria-label="Previous month" onClick={() => shiftCal(-1)}>
            ‹
          </button>
          <button className="ib" type="button" aria-label="Next month" onClick={() => shiftCal(1)}>
            ›
          </button>
        </div>
      </div>
      <div className="mcal">
        {WEEK.map((d) => (
          <i key={d}>{d}</i>
        ))}
        {cells}
      </div>
    </div>
  );
}

/* ---------- exhibition page ---------- */

/** The dates and, for a manufacturer, the stands left. The name, the place and "in N days" stand in the page's header. */
function EventTop({ x, role }: { x: Exhibition; role: Role }) {
  return (
    <div className="card" style={{ background: "linear-gradient(135deg,#0e4744,#012624)" }}>
      <div className="eb">{x.partner ? "Partner exhibition" : "International exhibition"}</div>
      <h2 className="num" style={{ marginTop: 8 }}>
        {range(x)}
      </h2>
      {role === "maker" && x.partner && x.stands > 0 ? (
        <div style={{ marginTop: 12 }}>
          <div className="sm mut" style={{ marginBottom: 6 }}>{`${x.standsLeft} of ${x.stands} stands left`}</div>
          <div className="meter">
            <i style={{ width: `${100 - (x.standsLeft / x.stands) * 100}%` }}></i>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** What the company has on this event, and how taking part works. */
function TakingPart({ x, role }: { x: Exhibition; role: Role }) {
  const mk = role === "maker";
  const e = x.mine;
  const phase = phaseOf(x, today());
  return (
    <div className="card">
      <h3 style={{ marginBottom: 10 }}>Taking part</h3>
      {phase === "cancelled" ? (
        <p className="mut">This event is cancelled.</p>
      ) : !x.partner ? (
        <p className="mut">Organised outside B2Tex. Registration and stand booking happen on the organiser’s site.</p>
      ) : (
        <>
          {e && e.status !== "cancelled" ? (
            <div style={{ marginBottom: 12 }}>
              <EntryPill e={e} />
              <div className="kv" style={{ marginTop: 10 }}>
                {e.kind === "stand" ? (
                  <div>
                    <span>Stand area</span>
                    <b>{area(e)}</b>
                  </div>
                ) : (
                  <div>
                    <span>People coming</span>
                    <b className="num">{e.people}</b>
                  </div>
                )}
                <div>
                  <span>Sent</span>
                  <b className="num">{e.askedAt ? fd(e.askedAt.slice(0, 10)) : "—"}</b>
                </div>
              </div>
              {e.reply ? (
                <p className="sm" style={{ marginTop: 10, whiteSpace: "pre-line" }}>
                  <span className="mut">{"B2Tex wrote:"}</span> <bdi data-noi18n>{e.reply}</bdi>
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="sm mut">
            {phase === "ended"
              ? "This event is over."
              : mk
                ? "Request a stand here. A B2Tex manager confirms it and gives you the stand number, or writes back why not."
                : "Register as a guest here, and B2Tex puts your company on the guest list."}
          </p>
          <div className="list" style={{ marginTop: 10 }}>
            <div className="li">
              <div className="tx">
                <b>Manufacturers taking part</b>
              </div>
              <b className="num">{x.exhibitors}</b>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** The header's main action: a stand for a manufacturer, guest registration for a buyer, the organiser's site otherwise. */
function EventActions({ x, role, act }: { x: Exhibition; role: Role; act: Act }) {
  const save = <SaveButton x={x} act={act} />;
  if (!x.partner)
    return (
      <>
        {save}
        {x.url && x.status !== "cancelled" ? (
          <a className="btn m" href={x.url} target="_blank" rel="noopener noreferrer">
            Organiser site
          </a>
        ) : null}
      </>
    );
  if (!takesEntries(x, today())) return save;
  const active = isActive(x.mine);
  const send = (done: string) => (body: Record<string, unknown>) => act(x.code, body, done);
  const cancel = (done: string) => press(act, x.code, { action: "cancel_entry" }, done);
  const main =
    role === "buyer" ? (
      active ? (
        <button className="btn" type="button" onClick={() => cancel("Registration cancelled")}>
          Cancel registration
        </button>
      ) : (
        <button className="btn m" type="button" onClick={() => openModal(<GuestDialog x={x} send={send("You are registered as a guest")} />)}>
          Register as guest
        </button>
      )
    ) : x.mine?.status === "confirmed" ? (
      <button
        className="btn"
        type="button"
        onClick={() =>
          openModal(
            <ConfirmDialog title="Give up the stand" action="Give up the stand" onConfirm={() => cancel("Stand given up")}>
              Your stand becomes free for another manufacturer. You can ask for one again while there are stands left.
            </ConfirmDialog>
          )
        }
      >
        Give up the stand
      </button>
    ) : active ? (
      <button className="btn" type="button" onClick={() => cancel("Request cancelled")}>
        Cancel request
      </button>
    ) : !x.stands ? null : !x.standsLeft ? (
      <Pill tone="nt">No stands left</Pill>
    ) : (
      <button className="btn m" type="button" onClick={() => openModal(<StandDialog x={x} send={send("Stand request sent")} />)}>
        Request a stand
      </button>
    );
  return (
    <>
      {save}
      {main}
    </>
  );
}

function EventDetail({ id, items, act }: { id: string; items: Exhibition[]; act: Act }) {
  const { role } = useRoute();
  const config = useMemo<ListConfig<Exhibition>>(
    () => ({
      key: "events",
      items,
      id: (x) => x.code,
      title: (x) => <bdi data-noi18n>{x.name}</bdi>,
      titleText: (x) => x.name,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{placeOf(x)}</bdi>,
      status: (x) => <WhenTag x={x} />,
      date: (x) => x.endsOn,
      start: (x) => x.startsOn,
      cols: [
        { label: "Exhibition", render: (x) => <b data-noi18n>{x.name}</b> },
        { label: "Dates", render: (x) => <span className="num">{range(x)}</span> },
      ],
      detail: {
        kv: (x) => [
          ["Type", KIND_NAME[x.kind]],
          ["Direction", x.direction || "—"],
          ["Dates", <span key="d" className="num">{range(x)}</span>],
          ["City", typed(x.city)],
          ["Country", typed(x.country)],
          ["Venue", typed(x.venue)],
          ["Organiser", typed(x.organiser)],
          ["Website", x.url ? <ExternalLink key="u" url={x.url} /> : "—"],
        ],
        top: (x) => <EventTop x={x} role={role} />,
        extra: (x) => (
          <>
            <AboutCard x={x} />
            <ProgrammeCard x={x} />
          </>
        ),
        side: (x) => <TakingPart x={x} role={role} />,
        noActivity: true,
        actions: (x) => <EventActions x={x} role={role} act={act} />,
      },
    }),
    [items, role, act]
  );
  return <DetailPage live config={config} id={id} />;
}
