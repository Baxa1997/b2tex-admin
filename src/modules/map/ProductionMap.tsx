"use client";
/**
 * Production map for all three panels (/maker/map, /buyer/map, /admin/map),
 * port of the prototype's V.amap + mountFmap. Full-width SVG map of
 * Uzbekistan:
 *   level 1  regions with the number of factories in each;
 *   level 2  cities and districts of a region plus factory pins coloured by passport.
 * Drag to pan, wheel / buttons to zoom, the globe button flies back to the
 * whole country. The side panel filters by name, direction, region, city and
 * passport colour and lists up to 40 factories; a pin or a list row opens the
 * manufacturer passport. The top-bar search lands here with its query.
 *
 * The factories come from GET /api/factories: buyers and manufacturers see the
 * listed ones (capacity confirmed), B2Tex staff also the grey ones. A buyer
 * sees "Factory T-xxxx" until its company opens the passport; the server does
 * not send the hidden names. Cities and districts of a region come from
 * Settings → Directories → Regions.
 */
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { FactoryList } from "@/data/factories";
import { messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { toast, useUi } from "@/core/store/ui";
import { DIRS, TIER } from "@/data/reference";
import { Icon, Page } from "@/ui";
import { cx, fmt } from "@/lib/format";
import { FactoryName } from "@/modules/companies/real";
import { FULLB, LABEL_OFFSET, MAP, TIERS, placeXY, rbox, regionPaths, toMapFactories, type Box, type MapFactory, type ViewBox } from "./data";
import { useRegionTree } from "./regions";
import { filterFactories, useMapStore } from "./store";
import { openPassport } from "./Passport";
import { GalleryViewer } from "./Gallery";

const LIST_MAX = 40;

export default function ProductionMap() {
  const { role } = useRoute();
  const { data, error, reload } = useApi<FactoryList>("/api/factories");
  const all = useMemo(() => toMapFactories(data?.factories ?? []), [data]);
  // Grey factories are not listed: only B2Tex staff get them, so only staff get the grey filter.
  const tiersShown = role === "admin" ? TIERS : TIERS.filter((t) => t !== "gr");
  const tree = useRegionTree();
  const st = useMapStore();
  const { lvl, reg, city, q, dir, freg, fcity, tiers, open, sel, patch } = st;
  const globalQuery = useUi((s) => s.globalQuery);

  const svgRef = useRef<SVGSVGElement>(null);
  const vbRef = useRef<ViewBox | null>(null);
  const [vb, setVbState] = useState<ViewBox | null>(null);
  const [width, setWidth] = useState(1000);
  const raf = useRef(0);
  const drag = useRef<{ x: number; y: number; vb: ViewBox } | null>(null);
  const moved = useRef(false);
  const passportTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const shown = filterFactories(all, st);

  /* ---------- view box: fit, fly, pan, zoom ---------- */

  const setVb = useCallback((v: ViewBox) => {
    vbRef.current = v;
    setVbState(v);
  }, []);

  /** View box that shows box `b`, leaving room for the side panel (the prototype's fmFit). */
  const fit = useCallback((b: Box, pad = 46): ViewBox => {
    const svg = svgRef.current;
    const W = svg?.clientWidth || 1000;
    const H = svg?.clientHeight || 640;
    const panel = useMapStore.getState().open;
    const L = W > 900 && panel ? 372 : 0;
    const T = W <= 900 ? (panel ? 0 : 64) : 0;
    const bw = Math.max(b[2] - b[0], 8);
    const bh = Math.max(b[3] - b[1], 8);
    const s = Math.max(bw / Math.max(W - L - pad * 2, 100), bh / Math.max(H - T - pad * 2, 100));
    const cx0 = (b[0] + b[2]) / 2;
    const cy0 = (b[1] + b[3]) / 2;
    return [cx0 - (L + (W - L) / 2) * s, cy0 - (T + (H - T) / 2) * s, W * s, H * s];
  }, []);

  /** Animated move to a view box (ease in-out). */
  const fly = useCallback(
    (to: ViewBox, ms = 520) => {
      const from = vbRef.current ? vbRef.current.slice() : to;
      const t0 = performance.now();
      cancelAnimationFrame(raf.current);
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        setVb(from.map((v, i) => v + (to[i] - v) * e) as ViewBox);
        if (p < 1) raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    },
    [setVb]
  );

  /** View of the current level (used on mount and resize). */
  const levelView = useCallback(() => {
    const s = useMapStore.getState();
    return s.lvl === 2 && s.reg ? fit(rbox(s.reg)) : fit(FULLB);
  }, [fit]);

  // Mount: close the panel when the map opens on a narrow screen, then frame the current level.
  useLayoutEffect(() => {
    const s = useMapStore.getState();
    const w = window.innerWidth;
    s.patch(w <= 900 && (s.lastW || 9999) > 900 ? { open: false, lastW: w } : { lastW: w });
    setWidth(svgRef.current?.clientWidth || 1000);
    setVb(levelView());
    return () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(passportTimer.current);
    };
  }, [levelView, setVb]);

  // Window resize: reframe the current level.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (!svgRef.current) return;
        setWidth(svgRef.current.clientWidth || 1000);
        cancelAnimationFrame(raf.current);
        setVb(levelView());
      }, 120);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      clearTimeout(t);
    };
  }, [levelView, setVb]);

  // Wheel zoom around the pointer (native listener: React's wheel listener is passive).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = vbRef.current;
      if (!v) return;
      cancelAnimationFrame(raf.current);
      const r = svg.getBoundingClientRect();
      const s = v[2] / r.width;
      const mx = v[0] + (e.clientX - r.left) * s;
      const my = v[1] + (e.clientY - r.top) * s;
      const k = e.deltaY > 0 ? 1.18 : 1 / 1.18;
      const w = Math.min(Math.max(v[2] * k, 40), MAP.W * 2.4);
      const f = w / v[2];
      setVb([mx - (mx - v[0]) * f, my - (my - v[1]) * f, w, v[3] * f]);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [setVb]);

  /* ---------- navigation (fmAll / fmRegion / fmCity) ---------- */

  const goAll = () => {
    patch({ lvl: 1, reg: "", city: "" });
    fly(fit(FULLB));
  };
  const goRegion = (k: string) => {
    patch({ lvl: 2, reg: k, city: "", freg: k, fcity: "" });
    fly(fit(rbox(k)));
  };
  const goCity = (n: string, k = useMapStore.getState().reg) => {
    const [x, y] = placeXY(n, k);
    patch({ city: n });
    fly(fit([x - 14, y - 10, x + 14, y + 10]));
  };
  const backToRegion = () => {
    const k = useMapStore.getState().reg;
    patch({ city: "" });
    fly(fit(rbox(k)));
  };
  const zoom = (dirn: "in" | "out") => {
    const v = vbRef.current;
    if (!v) return;
    const f = dirn === "in" ? 0.7 : 1 / 0.7;
    const cx0 = v[0] + v[2] / 2;
    const cy0 = v[1] + v[3] / 2;
    const w = Math.min(Math.max(v[2] * f, 40), MAP.W * 2.4);
    const h = (v[3] * w) / v[2];
    fly([cx0 - w / 2, cy0 - h / 2, w, h], 260);
  };
  const closePanelOnPhone = () => {
    if (window.innerWidth <= 900) patch({ open: false });
  };

  /** Fly to the filtered factories (the prototype's fmapply). */
  const apply = () => {
    const s = useMapStore.getState();
    const fs = filterFactories(all, s);
    if (!fs.length) {
      toast("No factories match these filters");
      return;
    }
    const regs = [...new Set(fs.map((f) => f.reg))];
    if (s.fcity) {
      patch({ lvl: 2, reg: s.freg });
      goCity(s.fcity, s.freg);
    } else if (regs.length === 1) goRegion(regs[0]);
    else goAll();
    closePanelOnPhone();
    toast(`${fs.length} ${fs.length === 1 ? "factory" : "factories"} on the map`);
  };

  const reset = () => {
    st.resetFilters();
    goAll();
  };

  /** List row: zoom to the factory, then open its passport. */
  const pick = (f: MapFactory) => {
    patch({ sel: f.id, lvl: 2, reg: f.reg, city: f.dist });
    fly(fit([f.x - 12, f.y - 9, f.x + 12, f.y + 9]));
    clearTimeout(passportTimer.current);
    passportTimer.current = setTimeout(() => openPassport(f), 540);
    closePanelOnPhone();
  };

  // Top-bar search (maker / buyer land here; admin search goes to Manufacturers):
  // start from its query with the other filters cleared and show the matches.
  const search = useEffectEvent((query: string) => {
    st.resetFilters();
    patch({ q: query });
    apply();
  });
  const loaded = Boolean(data);
  useEffect(() => {
    const gq = useUi.getState().globalQuery;
    // Wait for the factories: a search over an empty list would say "nothing matches".
    if (!gq || role === "admin" || !loaded) return;
    useUi.getState().setGlobalQuery("");
    search(gq);
  }, [globalQuery, role, loaded]);

  /* ---------- map clicks (pins, places, region labels, outlines) ---------- */

  const hit = (target: Element) => {
    if (moved.current) {
      moved.current = false;
      return;
    }
    const k = target.closest<SVGElement>("[data-fk]")?.dataset.fk;
    const picked = k ? all.find((f) => f.id === k) : undefined;
    if (picked) {
      patch({ sel: picked.id });
      openPassport(picked);
      return;
    }
    const c = target.closest<SVGElement>("[data-fc]")?.dataset.fc;
    if (c) return goCity(c);
    const l = target.closest<SVGElement>("[data-fr]")?.dataset.fr;
    if (l) return goRegion(l);
    const r = target.closest<SVGElement>("#fmreg path")?.dataset.r;
    if (!r) return;
    const s = useMapStore.getState();
    if (s.lvl === 2 && r === s.reg && s.city) return backToRegion();
    if (!(s.lvl === 2 && r === s.reg)) goRegion(r);
  };

  /* ---------- render ---------- */

  const scale = vb ? vb[2] / width : 1;
  const at = (x: number, y: number) => `translate(${x} ${y}) scale(${scale})`;

  const paths = useMemo(
    () =>
      regionPaths(all.reduce<Record<string, number>>((n, f) => ({ ...n, [f.reg]: (n[f.reg] ?? 0) + 1 }), {})).map((p) => (
        <path
          key={p.k}
          data-r={p.r}
          d={p.d}
          className={cx(lvl === 2 && p.r === reg && "on", lvl === 2 && p.r !== reg && "dim") || undefined}
          style={{ "--a": p.a } as CSSProperties}
        ></path>
      )),
    [lvl, reg, all]
  );

  let overlay: ReactNode = null;
  if (vb && lvl === 1) {
    overlay = tree.regs
      .filter((r) => r.key && MAP.pins[r.key])
      .map((r) => {
        const k = r.key as string;
        const o = LABEL_OFFSET[k] || [0, 0];
        const x = MAP.pins[k][0] + o[0];
        const y = MAP.pins[k][1] + o[1];
        const n = shown.filter((f) => f.reg === k).length;
        const w = Math.max(34, fmt(n).length * 9 + 20);
        return (
          <g key={k} className="fmrl" data-fr={k} transform={at(x, y)} tabIndex={0} role="button" aria-label={`${r.n}: ${n}`}>
            <rect x={-w / 2} y="-14" width={w} height="28" rx="14" />
            <text y="5" textAnchor="middle" className="num no">
              {fmt(n)}
            </text>
            <text y={k === "jizzakh" ? -20 : 30} textAnchor="middle" className="nm">
              {r.n}
            </text>
          </g>
        );
      });
  } else if (vb) {
    overlay = (
      <>
        {tree.places(reg).map((p, i) => {
          const [x, y] = placeXY(p.n, reg);
          const c = shown.filter((f) => f.reg === reg && f.dist === p.n).length;
          const isCity = p.t === "City";
          return (
            <g key={i} className={`fmpl ${isCity ? "c" : "d"}${city === p.n ? " on" : ""}`} data-fc={p.n} transform={at(x, y)} tabIndex={0} role="button" aria-label={p.n}>
              <circle r={isCity ? 5 : 3.5} />
              {isCity || city === p.city || scale < 0.05 ? (
                <text x={isCity ? 9 : 7} y={isCity ? -8 : -6}>
                  {`${p.n}${isCity && c ? ` · ${c}` : ""}`}
                </text>
              ) : null}
            </g>
          );
        })}
        {shown
          .filter((f) => f.reg === reg)
          .map((f) => (
            // A company's own name is never translated; "Factory T-xxxx" is.
            <g key={f.id} className={`fmk t-${f.tier}${sel === f.id ? " on" : ""}`} data-fk={f.id} data-noi18n={f.summary.name === null ? undefined : ""} transform={at(f.x, f.y)} tabIndex={0} role="button" aria-label={f.name}>
              <path d="M0 0c-2-6-11-11-11-19a11 11 0 0 1 22 0c0 8-9 13-11 19z" />
              <circle cy="-19" r="4.5" />
              <title>{f.name}</title>
            </g>
          ))}
      </>
    );
  }

  const cityOptions = freg ? tree.places(freg) : [];

  return (
    <Page bare full>
      <div className={cx("fmap", open && "open")} id="fmap">
        <svg
          id="fmsvg"
          ref={svgRef}
          role="group"
          aria-label="Production map of Uzbekistan"
          preserveAspectRatio="xMidYMid meet"
          viewBox={vb ? vb.map((v) => v.toFixed(2)).join(" ") : undefined}
          onPointerDown={(e) => {
            drag.current = vbRef.current ? { x: e.clientX, y: e.clientY, vb: vbRef.current.slice() as ViewBox } : null;
            moved.current = false;
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!moved.current && Math.abs(dx) + Math.abs(dy) > 4) {
              moved.current = true;
              cancelAnimationFrame(raf.current);
            }
            if (!moved.current) return;
            const s = d.vb[2] / (svgRef.current?.clientWidth || 1000);
            setVb([d.vb[0] - dx * s, d.vb[1] - dy * s, d.vb[2], d.vb[3]]);
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerLeave={() => (drag.current = null)}
          onClick={(e) => hit(e.target as Element)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              hit(e.target as Element);
            }
          }}
        >
          <defs>
            <radialGradient id="fmglow" cx="50%" cy="50%" r="60%">
              <stop offset="0" stopColor="#0b4744" />
              <stop offset="1" stopColor="#061F20" />
            </radialGradient>
          </defs>
          <g id="fmreg">{paths}</g>
          <g id="fmov">{overlay}</g>
        </svg>

        <aside className="fmp" id="fmp">
          <div className="fmh">
            <div>
              <div className="eb">{role === "admin" ? "Overview" : "Main screen"}</div>
              <h2>Production map</h2>
            </div>
            <button className="ib" type="button" aria-label="Show or hide filters" onClick={() => patch({ open: !open })}>
              <Icon name="filter" />
            </button>
          </div>
          <div className="fmb">
            <div className="fmf">
              <input
                className="in"
                id="fmq"
                placeholder="Search by company name"
                value={q}
                aria-label="Search by company name"
                onChange={(e) => patch({ q: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && apply()}
              />
              <select className="in" id="fmdir" aria-label="Direction" value={dir} onChange={(e) => patch({ dir: e.target.value })}>
                <option value="">All directions</option>
                {DIRS.map((d) => (
                  <option key={d[0]} value={d[0]}>
                    {d[1]}
                  </option>
                ))}
              </select>
              <select
                className="in"
                id="fmreg-s"
                aria-label="Region"
                value={freg}
                onChange={(e) => {
                  const v = e.target.value;
                  patch({ freg: v, fcity: "" });
                  if (v) goRegion(v);
                  else goAll();
                }}
              >
                <option value="">All regions</option>
                {tree.regs
                  .filter((r) => r.key)
                  .map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.n}
                    </option>
                  ))}
              </select>
              <select
                className="in"
                id="fmcity"
                aria-label="City or district"
                value={fcity}
                disabled={!freg}
                onChange={(e) => {
                  const v = e.target.value;
                  patch({ fcity: v });
                  if (!v) return;
                  const k = useMapStore.getState().freg;
                  patch({ lvl: 2, reg: k });
                  goCity(v, k);
                }}
              >
                <option value="">All cities and districts</option>
                {cityOptions.map((x, i) => (
                  <option key={i} value={x.n}>
                    {`${x.t === "District" ? "— " : ""}${x.n}`}
                  </option>
                ))}
              </select>
              <div className="fmt">
                {tiersShown.map((t) => (
                  <button key={t} type="button" className={cx("chip", tiers[t] && "on")} aria-pressed={tiers[t]} onClick={() => st.toggleTier(t)}>
                    <span className={`tier t-${t}`}>
                      <i></i>
                    </span>
                    {TIER[t][0]}
                  </button>
                ))}
              </div>
              <div className="acts">
                <button className="btn s" type="button" onClick={reset}>
                  Reset
                </button>
                <button className="btn m s" type="button" onClick={apply}>
                  Apply
                </button>
              </div>
            </div>
            <div className="ch" style={{ margin: "14px 0 6px" }}>
              <b id="fmcount">{data ? `${shown.length} ${shown.length === 1 ? "factory" : "factories"}` : error ? "Factories" : "Loading…"}</b>
              <span className="sm mut">Regions from Settings · Directories</span>
            </div>
            <div className="fmres" id="fmres">
              {shown.slice(0, LIST_MAX).map((f) => (
                <button key={f.id} type="button" className="fmi" data-fk={f.id} onClick={() => pick(f)}>
                  <span className={`tier t-${f.tier}`}>
                    <i></i>
                  </span>
                  <span className="tx">
                    <b>
                      <FactoryName f={f.summary} />
                    </b>
                    <span>
                      {/* A city named like its region is not said twice. */}
                      {f.dist && f.dist.toLowerCase() !== tree.name(f.reg).toLowerCase() ? (
                        <>
                          <bdi data-noi18n>{f.dist}</bdi>
                          {" · "}
                        </>
                      ) : null}
                      {tree.name(f.reg)}
                    </span>
                  </span>
                </button>
              ))}
              {shown.length > LIST_MAX ? (
                <p className="sm mut" style={{ padding: "8px 4px" }}>
                  {`Showing ${LIST_MAX} of ${shown.length}. Narrow the filters to see the rest.`}
                </p>
              ) : null}
              {!data && error ? (
                <p className="sm mut" style={{ padding: "8px 4px" }}>
                  {messageOf(error)}{" "}
                  <button type="button" className="btn s" onClick={reload}>
                    Try again
                  </button>
                </p>
              ) : data && !shown.length ? (
                <p className="sm mut" style={{ padding: "8px 4px" }}>
                  {all.length ? "No factories match these filters." : "No factories on the map yet."}
                </p>
              ) : null}
            </div>
          </div>
        </aside>

        <div className="fmcrumb" id="fmcrumb">
          <button type="button" className={lvl === 1 ? "on" : undefined} onClick={goAll}>
            Uzbekistan
          </button>
          {lvl === 2 ? (
            <>
              <i>›</i>
              <button type="button" className={city ? undefined : "on"} onClick={backToRegion}>
                {tree.name(reg)}
              </button>
            </>
          ) : null}
          {city ? (
            <>
              <i>›</i>
              <button type="button" className="on">
                {city}
              </button>
            </>
          ) : null}
          <span className="sm mut">{lvl === 1 ? "Level 1 · regions" : "Level 2 · cities, districts and factories"}</span>
        </div>

        <div className="fmz">
          <button className="ib" type="button" aria-label="Zoom in" onClick={() => zoom("in")}>
            +
          </button>
          <button className="ib" type="button" aria-label="Zoom out" onClick={() => zoom("out")}>
            −
          </button>
          <button className="ib" type="button" aria-label="Show all Uzbekistan" onClick={goAll}>
            <Icon name="globe" />
          </button>
        </div>

        <div className="fmleg">
          {role === "admin" ? (
            <span className="tier t-gr">
              <i></i>Grey · not listed yet
            </span>
          ) : null}
          <span className="tier t-tq">
            <i></i>Turquoise · capacity verified
          </span>
          <span className="tier t-em">
            <i></i>Emerald · B2Tex audited
          </span>
        </div>
      </div>
      <GalleryViewer />
    </Page>
  );
}
