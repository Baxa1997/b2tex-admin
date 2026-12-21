"use client";
/**
 * Buyer · Extra services (/buyer/services): order a production tour, a factory
 * inspection or a legal consultation; requests are listed below with a detail
 * page each. Ported from the prototype's V.services with L.svc.
 */
import { useState } from "react";
import { DetailPage, Icon, ListView, ModalFrame, Page, Pill, Steps, type IconName, type ListConfig } from "@/ui";
import { sameId, useRoute } from "@/core/route";
import { navLabel } from "@/core/nav";
import { useFactoryAccess } from "@/core/factory";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { FACTORIES, factoryById } from "@/data/reference";
import { fd } from "@/lib/format";
import { useServices, type ServiceRequest } from "./store";

/** [icon, service, description, price] */
const SERVICES: [IconName, string, string, string][] = [
  ["factory", "Production tour", "Visit the factory in person or take an extended virtual tour.", "From $250"],
  ["shield", "Factory inspection", "Independent inspection before a large order. The report is published in your cabinet.", "From $400"],
  ["doc", "Legal consultation", "Export contract, specification, Incoterms and payment terms.", "From $80 / hour"],
];
const STEPS = ["Requested", "Agreeing with factory", "Scheduled", "Report ready"];
/** Factories a service can be ordered for (verified or audited). */
const SERVICE_FACTORIES = FACTORIES.filter((f) => f.tier !== "gr");

type Access = ReturnType<typeof useFactoryAccess>;

/**
 * Order dialog. It renders in the modal host, outside the route context, so the
 * page passes the anonymity-aware `name` in.
 */
function ServiceDialog({ k, name }: { k: string; name: Access["name"] }) {
  const order = useServices((s) => s.order);
  const [fid, setFid] = useState(SERVICE_FACTORIES[0].id);
  const [dd, setDd] = useState("");
  const [contact, setContact] = useState("Anna Kowalska");
  const [comment, setComment] = useState("");

  const send = () => {
    const f = factoryById(fid);
    order({ k, fid, f: f ? f.name : "Selected factory", dd: dd.trim(), contact: contact.trim(), comment: comment.trim() });
    closeModal();
    toast("Request sent · a manager will contact you");
  };

  return (
    <ModalFrame
      title={`Order: ${k}`}
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" onClick={send}>
            Send to B2Tex
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="svf">Factory</label>
          <select className="in" id="svf" value={fid} onChange={(e) => setFid(e.target.value)}>
            {SERVICE_FACTORIES.map((f) => (
              <option key={f.id} value={f.id}>
                {name(f)}
              </option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="svd">Preferred dates</label>
          <input className="in" id="svd" placeholder="e.g. 10–14 February" value={dd} onChange={(e) => setDd(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="svp">Contact person</label>
          <input className="in" id="svp" value={contact} onChange={(e) => setContact(e.target.value)} data-noi18n />
        </div>
        <div className="fld w">
          <label htmlFor="svm">Comment</label>
          <textarea className="in" id="svm" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      </div>
    </ModalFrame>
  );
}

function svcConfig(items: ServiceRequest[], { name }: Access): ListConfig<ServiceRequest> {
  /** Factory of a request: picked ones respect buyer anonymity. */
  const factory = (x: ServiceRequest) => {
    const f = x.fid ? factoryById(x.fid) : undefined;
    return f ? name(f) : x.f;
  };
  return {
    key: "svc",
    head: "My service requests",
    dateLabel: "Date",
    items,
    title: (x) => x.k,
    sub: (x) => `${x.id} · ${factory(x)}`,
    group: (x) => x.st,
    cols: [
      { label: "Request", render: (x) => <b>{x.id}</b> },
      { label: "Service", render: (x) => x.k, hideInDetail: true },
      { label: "Factory", render: (x) => factory(x) },
      { label: "Dates", render: (x) => (x.d0 && x.d ? fd(x.d) : x.dd || "To agree") },
      { label: "Status", render: (x) => <Pill tone={x.c}>{x.st}</Pill> },
    ],
    detail: {
      top: (x) => (
        <div className="card">
          <h3 style={{ marginBottom: 12 }}>Progress</h3>
          <Steps items={STEPS} current={x.st === "Report ready" ? 4 : x.st === "New" ? 0 : 1} />
        </div>
      ),
      actions: (x) =>
        x.st === "Report ready" ? (
          <button className="btn m" type="button" onClick={() => toast("Inspection report opened")}>
            Open report
          </button>
        ) : null,
    },
  };
}

export default function ExtraServices() {
  const { role, view, rest } = useRoute();
  const items = useServices((s) => s.items);
  const access = useFactoryAccess();
  const cfg = svcConfig(items, access);

  const id = rest[0];
  if (id) {
    const found = items.some((x) => sameId(id, x.id));
    return <DetailPage config={cfg} id={id} backLabel={found ? undefined : navLabel(role, view)} />;
  }
  return (
    <Page title="Extra services" sub="Ask the B2Tex team to organise a factory visit, an independent inspection or a legal consultation.">
      <div className="g g3" style={{ marginBottom: 22 }}>
        {SERVICES.map((s) => (
          <div key={s[1]} className="card fc">
            <div className="ico">
              <Icon name={s[0]} />
            </div>
            <h3>{s[1]}</h3>
            <p className="mut sm">{s[2]}</p>
            <b className="num">{s[3]}</b>
            <button className="btn m s" type="button" onClick={() => openModal(<ServiceDialog k={s[1]} name={access.name} />)}>
              Order
            </button>
          </div>
        ))}
      </div>
      <ListView config={cfg} />
    </Page>
  );
}
