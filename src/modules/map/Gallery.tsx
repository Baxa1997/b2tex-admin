"use client";
/**
 * Full-screen viewer for a factory's published photos (the prototype's tgOpen /
 * tgDraw / tgGo / tgClose), with thumbnails, arrows, keyboard (← → Esc) and swipe.
 *   openGallery({ name, photos }, 0)   // the photo to start with
 *   <GalleryViewer />                   // mounted once by the page that opens it
 *
 * The pictures come from /api/files/{id}, which serves a photo only to those
 * who may see it.
 */
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import type { FactoryPhoto } from "@/data/factories";
import { fileUrl } from "@/data/passport";
import { initials } from "@/core/store/auth";
import { Icon } from "@/ui";
import { fd } from "@/lib/format";

interface GalleryState {
  /** Whose photos: the name the viewer may see. null = closed. */
  owner: string | null;
  photos: FactoryPhoto[];
  i: number;
}

const useGallery = create<GalleryState>()(() => ({ owner: null, photos: [], i: 0 }));

/** Opens the viewer on photo `i`. `name` is the name the panel may see (buyer anonymity). */
export function openGallery(f: { name: string; photos: FactoryPhoto[] }, i = 0) {
  if (f.photos.length) useGallery.setState({ owner: f.name, photos: f.photos, i: Math.min(Math.max(i, 0), f.photos.length - 1) });
}

const go = (d: number) => {
  const { i, photos } = useGallery.getState();
  const j = i + d;
  if (j >= 0 && j < photos.length) useGallery.setState({ i: j });
};
const closeGallery = () => useGallery.setState({ owner: null });

export function GalleryViewer() {
  const { owner, photos, i } = useGallery();
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const sx = useRef<number | null>(null);

  // Close when the page that hosts the viewer goes away.
  useEffect(() => closeGallery, []);

  useEffect(() => {
    if (owner === null) return;
    // Capture phase, so Esc closes only the viewer and not a dialog under it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
        closeGallery();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    const t = setTimeout(() => closeBtn.current?.focus(), 30);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      clearTimeout(t);
    };
  }, [owner]);

  useEffect(() => {
    root.current?.querySelector(".tgth .on")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [i, owner]);

  const it = photos[i];
  if (owner === null || !it) return null;
  const n = photos.length;

  return createPortal(
    <div
      ref={root}
      className="tgv show"
      role="dialog"
      aria-modal="true"
      aria-label="Factory photos"
      onClick={(e) => {
        const t = e.target as Element;
        if (t === e.currentTarget || t.classList.contains("tgm")) closeGallery();
      }}
      onPointerDown={(e) => {
        sx.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (sx.current != null && Math.abs(e.clientX - sx.current) > 50) go(e.clientX < sx.current ? 1 : -1);
        sx.current = null;
      }}
    >
      <div className="tgt">
        <div className="tga" data-noi18n>
          {initials(owner)}
        </div>
        <div className="tgw">
          <b data-noi18n>{owner}</b>
          <span>{`Photo ${i + 1} of ${n} · ${fd(it.createdAt.slice(0, 10))}`}</span>
        </div>
        <a className="tgb" href={fileUrl(it, { download: true })} aria-label="Download">
          <Icon name="download" />
        </a>
        <button ref={closeBtn} className="tgb" type="button" aria-label="Close" onClick={closeGallery}>
          <Icon name="x" />
        </button>
      </div>
      <button className="tgn l" type="button" aria-label="Previous" disabled={!i} onClick={() => go(-1)}>
        ‹
      </button>
      <div className="tgm">
        <div className="tgmed">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind the session, not a public asset */}
          <img key={it.id} src={fileUrl(it)} alt="" />
        </div>
      </div>
      <button className="tgn r" type="button" aria-label="Next" disabled={i >= n - 1} onClick={() => go(1)}>
        ›
      </button>
      <div className="tgc">
        <p>{it.title ? <bdi data-noi18n>{it.title}</bdi> : null}</p>
        <div className="tgth">
          {photos.map((x, j) => (
            <button key={x.id} type="button" className={j === i ? "on" : undefined} aria-label={`Photo ${j + 1}`} onClick={() => useGallery.setState({ i: j })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
              <img src={fileUrl(x, { thumb: true })} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
