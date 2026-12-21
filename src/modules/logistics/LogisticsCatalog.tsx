"use client";
/**
 * Logistics (/maker/logistics, /buyer/logistics): free catalog of moderated
 * logistics companies with a detail page per company. Ported from the
 * prototype's V.logistics with the L.logistics list config.
 */
import { DetailPage, KvCard, ListView, Note, Page, Pill, type ListConfig } from "@/ui";
import { sameId, useRoute } from "@/core/route";
import { navLabel } from "@/core/nav";
import type { Tone } from "@/data/types";
import LOGI_SEED from "@/data/seed/LOGI.json";
import { fd, sl } from "@/lib/format";

/** Logistics company of the catalog (LOGI). */
export interface LogisticsCompany {
  id: string;
  n: string;
  /** Routes / geography */
  geo: string;
  /** Transport modes, main one first */
  mode: string[];
  /** Works internationally */
  intl: number;
  cargo: string;
  cap: string;
  /** Own fleet (1/0) */
  own: number;
  extra: string;
  upd: string;
  /** Updated, YYYY-MM-DD */
  d: string;
  /** Listing paid until, YYYY-MM-DD */
  until: string;
  st: string;
  c: Tone;
}

// ucode: GET /v2/items/logistics_companies (published only)
const LOGI = LOGI_SEED as LogisticsCompany[];

const CONFIG: ListConfig<LogisticsCompany> = {
  key: "logi",
  dateLabel: "Updated",
  items: LOGI,
  title: (x) => x.n,
  sub: (x) => x.geo,
  status: () => <Pill tone="ok">Moderated</Pill>,
  tone: () => "ok",
  group: (x) => x.mode[0],
  groups: ["Truck", "Rail", "Air"],
  defaultMode: "board",
  cardKv: (x) => [
    ["Transport", x.mode.join(", ")],
    ["Capacity", x.cap],
  ],
  cols: [
    { label: "Company", render: (x) => <b>{x.n}</b>, hideInDetail: true },
    { label: "Routes", render: (x) => x.geo },
    { label: "Transport", render: (x) => x.mode.join(", ") },
    { label: "Cargo", render: (x) => x.cargo },
    { label: "Capacity", render: (x) => x.cap },
    { label: "Own fleet", render: (x) => (x.own ? "Yes" : "No") },
    { label: "Updated", render: (x) => fd(x.d) },
  ],
  detail: {
    extra: (x) => (
      <>
        <KvCard
          title="Contacts, open for free"
          rows={[
            ["Phone", <span data-noi18n>+998 71 200 00 00</span>],
            ["Messengers", "Telegram, WhatsApp"],
            ["Website", <span data-noi18n>{`${sl(x.n)}.uz`}</span>],
          ]}
        />
        <Note>Price, route, documents, insurance and payment are agreed directly with the company. B2Tex does not take part in the deal.</Note>
      </>
    ),
  },
};

export default function LogisticsCatalog() {
  const { role, view, rest } = useRoute();
  const id = rest[0];
  if (id) {
    const found = LOGI.some((x) => sameId(id, x.id));
    return <DetailPage config={CONFIG} id={id} backLabel={found ? undefined : navLabel(role, view)} />;
  }
  return (
    <Page
      title="Logistics"
      sub="A free catalog of moderated logistics companies. You contact them directly; price, route, insurance and payment are agreed outside B2Tex."
    >
      <ListView config={CONFIG} />
    </Page>
  );
}
