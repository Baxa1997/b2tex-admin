"use client";
/**
 * Buyer → Certificate base (/buyer/certificates): the listed factories that
 * hold a valid certificate, to be found by the kind of certificate, and a page
 * per factory with its certificates.
 *
 * Every certificate here was confirmed by a B2Tex moderator. A factory stays
 * "Factory T-xxxx" until the buyer's company opens its passport (Buyer →
 * Manufacturers); until then its certificates come without number, issuer and
 * last day. That is kept on the server: for a factory that is not opened the
 * answer does not hold them, so nothing here hides them.
 *
 * Data: GET /api/factories/certificates.
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import type { BaseCertificate, CertificateBase as Base, CertifiedFactory } from "@/data/certificates";
import { factoryName } from "@/data/factories";
import { DIRS, TIER, TIER_OF_STATUS } from "@/data/reference";
import { useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { DetailPage, ListView, LoadError, Loading, Page, Pill, SimpleTable, TierBadge, type ListConfig } from "@/ui";
import { cx } from "@/lib/format";
import { FactoryName, day, directionName, regionAfterCity, regionName, typed } from "@/modules/companies/real";

const tierOf = (f: CertifiedFactory) => TIER_OF_STATUS[f.makerStatus];
const kindsOf = (f: CertifiedFactory) => [...new Set(f.certificates.map((c) => c.name))];
/** The latest day B2Tex checked one of the factory's certificates. */
const lastChecked = (f: CertifiedFactory) => f.certificates.map((c) => c.checkedOn).sort().pop() ?? "";

/** Something the server did not send because the passport is not opened: a blurred word in its place. */
const hidden = (
  <i className="blur" style={{ fontStyle: "normal" }}>
    hidden
  </i>
);
const orHidden = (v: string | null, shown: (v: string) => ReactNode): ReactNode => (v === null ? hidden : shown(v));

/** City and region: the city is shown as the factory wrote it, the region comes from a list and is translated. */
function Place({ f }: { f: CertifiedFactory }) {
  const region = regionAfterCity(f);
  if (!f.city && !region) return <>—</>;
  return (
    <>
      {f.city ? <bdi data-noi18n>{f.city}</bdi> : null}
      {f.city && region ? ", " : null}
      {region || null}
    </>
  );
}

function config(items: CertifiedFactory[], link: (view: string, ...rest: string[]) => string, empty: string): ListConfig<CertifiedFactory> {
  const page = (x: CertifiedFactory) => (
    <Link className="btn m" href={link("manufacturers", x.code)}>
      {x.unlocked ? "Open passport" : "Open factory page"}
    </Link>
  );
  return {
    key: "certdb",
    items,
    id: (x) => x.code,
    title: (x) => <FactoryName f={x} />,
    // Search and sorting use the name shown, so a hidden factory cannot be found by its real name.
    titleText: (x) => factoryName(x),
    sub: (x) => [directionName(x), regionName(x)].filter(Boolean).join(" · "),
    status: (x) => <TierBadge tier={tierOf(x)} />,
    tone: (x) => (x.makerStatus === "audited" ? "ok" : ""),
    group: (x) => `${TIER[tierOf(x)][0]} · ${TIER[tierOf(x)][1]}`,
    modes: ["table", "board"],
    empty,
    filters: [{ k: "dir", label: "Direction", options: DIRS.map((d) => d[1]), get: (x) => directionName(x) }],
    cardKv: (x) => [
      ["Certificates", typed(kindsOf(x).join(", "))],
      ["Checked", day(lastChecked(x))],
    ],
    cols: [
      {
        label: "Factory",
        hideInDetail: true,
        text: (x) => `${factoryName(x)} ${x.code}`,
        render: (x) => (
          <>
            <b>
              <FactoryName f={x} />
            </b>
            <div className="sm mut">{directionName(x)}</div>
          </>
        ),
      },
      { label: "Region", render: (x) => regionName(x) || "—" },
      {
        label: "Certificates",
        typed: true,
        text: (x) => kindsOf(x).join(", "),
        render: (x) => (
          <div className="clogos" data-noi18n>
            {kindsOf(x).map((k) => (
              <span key={k}>{k}</span>
            ))}
          </div>
        ),
      },
      { label: "Count", render: (x) => x.certificates.length, className: "r num" },
      { label: "Checked", render: (x) => day(lastChecked(x)), className: "num" },
      { label: "Passport", render: (x) => <TierBadge tier={tierOf(x)} />, text: (x) => TIER[tierOf(x)][0] },
    ],
    detail: {
      title: (x) => <FactoryName f={x} />,
      kv: (x): [string, ReactNode][] => [
        ["Location", <Place key="p" f={x} />],
        ["Direction", directionName(x) || "—"],
        ["Valid certificates", x.certificates.length],
      ],
      actions: page,
      extra: (x) => (
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Certificates</h3>
          <SimpleTable<BaseCertificate>
            rows={x.certificates}
            cols={[
              { label: "Certificate", render: (c) => <b data-noi18n>{c.name}</b> },
              { label: "Certificate no.", className: "num", render: (c) => orHidden(c.number, typed) },
              { label: "Issued by", render: (c) => orHidden(c.issuer, typed) },
              { label: "Valid until", className: "num", render: (c) => orHidden(c.expiresOn, (d) => (d ? day(d) : "No end date")) },
              { label: "Checked", className: "num", render: (c) => day(c.checkedOn) },
              { label: "Status", render: (c) => (c.state === "expiring" ? <Pill tone="wa">Expires soon</Pill> : <Pill tone="ok">Valid</Pill>) },
            ]}
          />
        </div>
      ),
      side: (x) =>
        x.unlocked ? (
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Checked by B2Tex</h3>
            <p className="mut">A moderator looked each certificate up in the issuer’s registry before confirming it. With the number you can do the same yourself.</p>
          </div>
        ) : (
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>Numbers open with the passport</h3>
            <p className="mut">The factory’s name and each certificate’s number, issuer and last day are shown once your company has opened this factory’s passport.</p>
            <p className="sm mut" style={{ margin: "10px 0 14px" }}>
              Every certificate here is valid today and was confirmed by a B2Tex moderator against the issuer’s registry.
            </p>
            {page(x)}
          </div>
        ),
      noActivity: true,
    },
  };
}

export default function CertificateBase() {
  const { rest, link } = useRoute();
  const { data, error, reload } = useApi<Base>("/api/factories/certificates");
  const [kind, setKind] = useState("");
  const all = data?.factories;
  // The chosen kind narrows the list; a factory's own page is found whatever is chosen.
  const shown = useMemo(() => (all ?? []).filter((f) => !kind || f.certificates.some((c) => c.name === kind)), [all, kind]);
  const listConfig = useMemo(() => config(shown, link, kind ? "No listed factory holds a valid certificate of this kind." : "No listed factory holds a valid certificate yet."), [shown, link, kind]);
  const pageConfig = useMemo(() => config(all ?? [], link, ""), [all, link]);

  if (!data)
    return (
      <Page live title="Certificate base">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={pageConfig} id={rest[0]} />;
  return (
    <Page
      live
      title="Certificate base"
      sub="Find factories by valid international certificates. A B2Tex moderator checks every certificate against the issuer’s registry before it is shown here."
    >
      <div className="chips" style={{ marginBottom: 16 }}>
        <button type="button" className={cx("chip", !kind && "on")} aria-pressed={!kind} onClick={() => setKind("")}>
          All certificates <span className="mut num">{data.factories.length}</span>
        </button>
        {data.kinds.map(([k, n]) => (
          <button key={k} type="button" className={cx("chip", kind === k && "on")} aria-pressed={kind === k} disabled={!n && kind !== k} style={!n && kind !== k ? { opacity: 0.45, cursor: "default" } : undefined} onClick={() => setKind(kind === k ? "" : k)}>
            <bdi data-noi18n>{k}</bdi> <span className="mut num">{n}</span>
          </button>
        ))}
      </div>
      <ListView config={listConfig} />
    </Page>
  );
}
