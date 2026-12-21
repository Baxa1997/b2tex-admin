"use client";
/**
 * States of a screen that waits for backend data: a skeleton while it loads,
 * and could-not-load with a retry.
 *
 * <Loading /> draws grey shapes where the content will be, so the page does
 * not jump when the data arrives:
 *   kind="list"   a list screen: toolbar and table rows
 *   kind="dash"   a dashboard: figures on top, cards below
 *   kind="page"   any other page: cards with lines
 *   kind="route"  a page whose code is still loading: header and cards
 *   kind="block"  a part of a page or a dialog: a few lines
 * Without `kind` it is "page" when it stands directly in the page and "block"
 * anywhere else. Whatever takes the skeleton's place fades in.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { messageOf, type ApiError } from "@/core/api";
import { fade } from "./motion";

type Kind = "list" | "dash" | "page" | "route" | "block";

const Bar = ({ w, h = 12, r, style }: { w: number | string; h?: number; r?: number | string; style?: CSSProperties }) => <i className="sk" style={{ width: w, height: h, borderRadius: r, ...style }} />;

/** A card with a title and some lines of text. */
const Lines = ({ n = 4, title = true }: { n?: number; title?: boolean }) => (
  <div className="card skc">
    {title ? <Bar w="38%" h={16} /> : null}
    {Array.from({ length: n }, (_, i) => (
      <Bar key={i} w={`${[92, 78, 86, 64, 72, 54][i % 6]}%`} />
    ))}
  </div>
);

const Cards = () => (
  <>
    <div className="skg2">
      <Lines n={4} />
      <Lines n={4} />
    </div>
    <Lines n={5} />
  </>
);

const Rows = () => (
  <>
    <div className="lbar">
      <Bar w="min(260px,100%)" h={40} r={10} />
      <Bar w={64} />
      <div className="ltools">
        <Bar w={84} h={40} r={10} />
        <Bar w={84} h={40} r={10} />
      </div>
    </div>
    <div className="card p0 skt">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="skr">
          <Bar w={`${[34, 26, 30, 22][i % 4]}%`} h={i ? 12 : 10} />
          <Bar w="14%" h={i ? 12 : 10} />
          <Bar w="18%" h={i ? 12 : 10} />
          <Bar w={i ? 76 : 56} h={i ? 22 : 10} r={i ? 11 : undefined} />
        </div>
      ))}
    </div>
  </>
);

const Dash = () => (
  <>
    <div className="skg4">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="card skc">
          <Bar w="56%" h={10} />
          <Bar w="42%" h={30} />
          <Bar w="68%" h={10} />
        </div>
      ))}
    </div>
    <div className="skg2">
      <Lines n={5} />
      <Lines n={5} />
    </div>
  </>
);

const Header = () => (
  <div className="ph skh">
    <div>
      <Bar w={96} h={10} />
      <Bar w="min(260px,70%)" h={30} r={9} />
      <Bar w="min(480px,90%)" h={11} />
    </div>
  </div>
);

export function Loading({ kind }: { kind?: Kind }) {
  const root = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<Kind>("block");

  useLayoutEffect(() => {
    const parent = root.current?.parentElement;
    if (!parent) return;
    const top = parent.id === "main"; // stands directly in the page
    setFound(top ? "page" : "block");
    return () => {
      // What React puts in this place fades in. (When the page itself changes, ViewOutlet animates it.)
      const before = new Set(parent.children);
      queueMicrotask(() => {
        if (!parent.isConnected) return;
        for (const el of parent.children) if (!before.has(el)) fade(el);
      });
    };
  }, []);

  const k = kind ?? found;
  return (
    <div ref={root} className={k === "block" ? "skl skb" : "skl"} role="status">
      <span className="vh">Loading…</span>
      {k === "route" ? <Header /> : null}
      {k === "list" ? <Rows /> : k === "dash" ? <Dash /> : k === "block" ? [70, 94, 82, 48].map((w) => <Bar key={w} w={`${w}%`} />) : <Cards />}
    </div>
  );
}

export function LoadError({ error, reload }: { error: ApiError; reload: () => void }) {
  const retry = error.code !== "not_found" && error.code !== "forbidden";
  return (
    <div className="card empty" role="alert">
      <p>{messageOf(error)}</p>
      {retry ? (
        <button type="button" className="btn s" style={{ marginTop: 10 }} onClick={reload}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
