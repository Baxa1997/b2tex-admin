"use client";
/** Pieces the manufacturer's and the moderator's certificate screens share. */
import type { ReactNode } from "react";
import { CERTIFICATE_STATE, EVENT_NAME, certificateFileUrl, stateOf, type Certificate } from "@/data/certificates";
import { fileSize } from "@/data/passport";
import { Icon, Pill } from "@/ui";
import { ExternalLink, day, typed } from "@/modules/companies/real";

/** The state as its pill: the status, and for a confirmed certificate how close its last day is. */
export function StatePill({ c }: { c: Certificate }) {
  const [label, tone] = CERTIFICATE_STATE[stateOf(c)];
  return <Pill tone={tone}>{label}</Pill>;
}

export const stateName = (c: Certificate) => CERTIFICATE_STATE[stateOf(c)][0];

/** "30 Jun 2027", or the words for a certificate that never expires. */
export const validUntil = (c: Certificate): ReactNode => (c.expiresOn ? day(c.expiresOn) : "No end date");

/** The details card of a certificate. */
export const detailRows = (c: Certificate): [string, ReactNode][] => [
  ["Certificate no.", typed(c.number)],
  ["Issued by", typed(c.issuer)],
  ["Production site", typed(c.site)],
  ["Issue date", c.issuedOn ? day(c.issuedOn) : "—"],
  ["Valid until", validUntil(c)],
  ["Issuer’s registry", c.registryUrl ? <ExternalLink url={c.registryUrl} /> : "—"],
];

/** The file of a certificate: its name, and the ways to open it. An image is shown as it is. */
export function FileCard({ c }: { c: Certificate }) {
  const f = c.file;
  return (
    <div className="card">
      <div className="ch">
        <h3>File</h3>
        {f ? (
          <span className="ctacts">
            <a className="btn s" href={certificateFileUrl(c)} target="_blank" rel="noopener noreferrer">
              Open file
            </a>
            <a className="btn s" href={certificateFileUrl(c, true)}>
              Download
            </a>
          </span>
        ) : null}
      </div>
      {f ? (
        <>
          <p className="sm" style={{ marginTop: 8 }}>
            <Icon name="doc" /> <bdi data-noi18n>{`${f.name} · ${fileSize(f.size)}`}</bdi>
          </p>
          {f.mime.startsWith("image/") ? (
            <img src={certificateFileUrl(c)} alt="" style={{ display: "block", maxWidth: "100%", maxHeight: 520, marginTop: 12, borderRadius: 10 }} />
          ) : null}
        </>
      ) : (
        <p className="mut sm" style={{ marginTop: 8 }}>
          No file attached yet.
        </p>
      )}
    </div>
  );
}

/** What happened to the certificate, newest first. */
export function HistoryCard({ c }: { c: Certificate }) {
  const lines = [...c.history].reverse();
  return (
    <div className="card">
      <h3 style={{ marginBottom: 14 }}>History</h3>
      {lines.length ? (
        <div className="tline">
          {lines.map((e, i) => (
            <div key={i} className="tli">
              <div>
                <b>{EVENT_NAME[e.what]}</b>
                <div className="sm mut">
                  {day(e.at)}
                  {e.by ? (
                    <>
                      {" · "}
                      <bdi data-noi18n>{e.by}</bdi>
                    </>
                  ) : null}
                </div>
                {e.note ? (
                  <p className="sm" style={{ marginTop: 4, whiteSpace: "pre-line" }}>
                    <bdi data-noi18n>{e.note}</bdi>
                  </p>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mut sm">Nothing recorded yet.</p>
      )}
    </div>
  );
}
