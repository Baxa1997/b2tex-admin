"use client";
/**
 * Manufacturer passport pop-up opened from a factory pin or the map list (the
 * prototype's passport(id)): the factory's published figures, the note on its
 * passport colour and where to go next from the current panel.
 *
 * It shows the summary the server gave for the factory. A buyer whose company
 * has opened the factory's passport also gets its published photos and the
 * link to its 360° tour.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { buyerRatingText, type FactoryDetails } from "@/data/factories";
import { fileUrl } from "@/data/passport";
import { DIRN } from "@/data/reference";
import { useApi } from "@/core/api";
import { href, useRoute } from "@/core/route";
import { closeModal, openModal } from "@/core/store/ui";
import { Icon, ModalFrame } from "@/ui";
import { fd, fmt, hsh } from "@/lib/format";
import { FactoryName } from "@/modules/companies/real";
import { openSendRequest } from "@/modules/requests/SendRequestDialog";
import { PPT, routeUrl, type MapFactory } from "./data";
import { useRegionTree } from "./regions";
import { openGallery } from "./Gallery";
import { Scene } from "./Scene";

/** Opens the passport of a factory on the map. */
export function openPassport(f: MapFactory) {
  // The passport uses the narrow dialog style (.md.ppm).
  openModal(<Passport f={f} />, { className: "ppm" });
}

/** Text a person typed in: shown as it is. */
const typed = (v: string) => <bdi data-noi18n>{v}</bdi>;
const date = (iso: string) => fd(iso.slice(0, 10));

function Passport({ f }: { f: MapFactory }) {
  const { role } = useRoute();
  const tree = useRegionTree();
  const s = f.summary;
  const t = f.tier;
  const P = PPT[t];
  // Photos and the tour belong to the full passport: only a buyer who has opened it gets them here.
  const { data } = useApi<FactoryDetails>(role === "buyer" && s.unlocked ? `/api/factories/${encodeURIComponent(s.code)}` : null);
  const photos = data?.passport?.photos ?? [];
  const tourUrl = data?.passport?.company.tourUrl ?? "";

  /** A value someone typed. null when there is none ("—" alone counts as none). */
  const said = (v: string): ReactNode => (v.trim().replace(/^[—–-]+$/, "") ? typed(v) : null);
  /** A figure the factory gave itself and nobody has confirmed yet (grey passport). */
  const declared = (v: string): ReactNode =>
    said(v) && t === "gr" ? (
      <>
        {typed(v)} <em className="ppd">declared</em>
      </>
    ) : (
      said(v)
    );
  // A row is shown when there is something to say in it; the first four always are.
  const all: [string, ReactNode][] = [
    ["Profile", s.direction ? DIRN[s.direction] : "—"],
    ["Capacity per month", declared(s.capacity) ?? "—"],
    ["Minimum order", declared(s.moq) ?? "—"],
    ["Lead time", declared(s.leadTime) ?? "—"],
    ["Export experience", s.exportCountries === null ? "Opens with the passport" : s.exportCountries.length ? typed(s.exportCountries.join(", ")) : null],
    ["Certificates", s.certificates.length ? typed(s.certificates.join(", ")) : "None yet"],
    ["Free capacity", t === "gr" ? null : said(s.capacityReserve)],
    ["Production lines", s.productionLines != null ? String(s.productionLines) : null],
    ["Employees", s.employees != null ? fmt(s.employees) : null],
    ["Languages", said(s.languages)],
    ["Trust rating", s.rating != null ? `${s.rating} / 100` : null],
    ["Buyers’ rating", buyerRatingText(s)],
    // The dates come from B2Tex's decisions on the factory's requests; a status set by hand has none.
    ["Audit date (B2Tex)", s.auditedAt ? date(s.auditedAt) : t === "em" ? null : "Not audited"],
    ["Capacity confirmed on", s.verifiedAt ? date(s.verifiedAt) : t === "gr" ? "Not confirmed" : null],
  ];
  const rows = all.filter((r): r is [string, ReactNode] => r[1] !== null);
  // A city named like its region ("Samarkand") is not said twice.
  const place = [tree.name(f.reg) ? `${tree.name(f.reg)} region` : "", f.dist.toLowerCase() === tree.name(f.reg).toLowerCase() ? "" : f.dist].filter(Boolean);

  return (
    <ModalFrame
      title="Manufacturer passport"
      footer={
        <>
          {role === "admin" ? (
            <Link className="btn" href={href("admin", "manufacturers", s.code)} onClick={() => closeModal()}>
              Open manufacturer card
            </Link>
          ) : role === "buyer" ? (
            <Link className="btn" href={href("buyer", "manufacturers", s.code)} onClick={() => closeModal()}>
              {s.unlocked ? "Open full passport" : "Open in the catalog"}
            </Link>
          ) : null}
          <button className="btn m" type="button" onClick={closeModal}>
            Close
          </button>
        </>
      }
    >
      <div className={`pp t-${t}`}>
        <div className="pph">
          {photos.length ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private file behind the session, not a public asset
            <img src={fileUrl(photos[0])} alt="" />
          ) : (
            <Scene k={f.dir === "fabrics" ? 2 : 5} hue={hsh(f.id) % 360} />
          )}
          {photos.length ? <button className="ppimg" type="button" aria-label="Open factory photos" onClick={() => openGallery({ name: f.name, photos })}></button> : null}
          {photos.length || tourUrl ? (
            <div className="ppbt">
              {tourUrl ? (
                <a className="btn s" href={tourUrl} target="_blank" rel="noopener noreferrer">
                  <Icon name="globe" /> Virtual tour 360°
                </a>
              ) : null}
              {photos.length ? (
                <button className="btn s" type="button" onClick={() => openGallery({ name: f.name, photos })}>
                  <Icon name="image" /> {`Factory photos · ${photos.length}`}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="ppn">
          <div>
            <h3>
              <FactoryName f={s} />
            </h3>
            <span className="sm mut">
              {place.map((x, i) => (
                // The region's name is translated; the city is shown as the factory wrote it.
                <span key={i}>
                  {i ? " · " : null}
                  {i ? <bdi data-noi18n>{x}</bdi> : x}
                </span>
              ))}
            </span>
          </div>
          <span className="ppbadge">{P[0]}</span>
        </div>
        <dl className="ppr">
          {rows.map((r) => (
            <div key={r[0]}>
              <dt>{r[0]}</dt>
              <dd>{r[1]}</dd>
            </div>
          ))}
        </dl>
        <div className="ppst">
          <Icon name={t === "em" ? "check2" : "shield"} />
          <div>
            <b>{P[2]}</b>
            <span>{P[3]}</span>
          </div>
        </div>
        <div className="ppcta">
          <div className="ppok">
            {t === "gr" ? null : (
              <span>
                <Icon name="check2" /> Receives requests
              </span>
            )}
            {t === "em" ? (
              <span>
                <Icon name="check2" /> Tender access
              </span>
            ) : null}
            {/* A buyer writes to a factory once its passport is opened. The dialog takes this pop-up's place. */}
            {role === "buyer" && s.unlocked ? (
              <button className="btn m s" type="button" onClick={() => openSendRequest({ code: s.code, name: f.name }, "map")}>
                <Icon name="send" /> Send request
              </button>
            ) : null}
            <a className="btn s" href={routeUrl(f)} target="_blank" rel="noopener noreferrer">
              <Icon name="route" /> Route
            </a>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}
