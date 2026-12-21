"use client";
/**
 * Admin → Certificates (/admin/certificates): every certificate a factory has
 * sent to B2Tex. A moderator opens the file, looks the certificate up in the
 * issuer's registry, and confirms it or returns it with a note the factory
 * reads. A confirmed certificate is shown on the factory's passport; its
 * confirmation can be withdrawn (revoked by the issuer, confirmed by mistake).
 *
 * Data: GET /api/certificates; POST /api/certificates/{code}.
 */
import { useMemo } from "react";
import Link from "next/link";
import { CERTIFICATE_STATE, CERTIFICATE_STATES, stateOf, type Certificate, type CertificateList } from "@/data/certificates";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { openModal, toast } from "@/core/store/ui";
import { DetailPage, ListView, LoadError, Loading, Note, Page, type ListConfig } from "@/ui";
import { CommentDialog, day, typed } from "@/modules/companies/real";
import { FileCard, HistoryCard, StatePill, detailRows, stateName, validUntil } from "./parts";

/** Staff never see drafts, so the list has no "Draft" column. */
const STATES = CERTIFICATE_STATES.filter((s) => s !== "draft");
const factoryName = (x: Certificate) => x.factory?.name ?? "";

export default function AdminCertificates() {
  const { rest, link } = useRoute();
  const { data, error, reload, setData } = useApi<CertificateList>("/api/certificates");
  const items = data?.certificates;

  const config = useMemo<ListConfig<Certificate>>(() => {
    const decide = async (c: Certificate, body: Record<string, unknown>, done: string) => {
      try {
        setData(await api<CertificateList>(`/api/certificates/${c.code}`, { body }));
        refreshCounts();
        toast(done);
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const name = (x: Certificate) => <bdi data-noi18n>{x.name}</bdi>;
    const factory = (x: Certificate) =>
      x.factory?.code ? (
        <Link href={link("manufacturers", x.factory.code)} data-noi18n>
          {x.factory.name}
        </Link>
      ) : (
        "—"
      );

    return {
      key: "acerts",
      items: items ?? [],
      id: (x) => x.code,
      title: name,
      titleText: (x) => x.name,
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{factoryName(x)}</bdi>,
      status: (x) => <StatePill c={x} />,
      tone: (x) => CERTIFICATE_STATE[stateOf(x)][1],
      group: stateName,
      groups: STATES.map((s) => CERTIFICATE_STATE[s][0]),
      date: (x) => x.expiresOn || undefined,
      start: (x) => x.issuedOn || undefined,
      dateLabel: "Expiry",
      empty: "No factory has sent a certificate yet.",
      cardKv: (x) => [
        ["Certificate no.", typed(x.number)],
        ["Valid until", validUntil(x)],
      ],
      cols: [
        {
          label: "Certificate",
          typed: true,
          text: (x) => x.name,
          render: (x) => (
            <>
              <b data-noi18n>{x.name}</b>
              <div className="sm mut" data-noi18n>
                {x.code}
              </div>
            </>
          ),
        },
        { label: "Factory", typed: true, text: factoryName, render: (x) => <bdi data-noi18n>{factoryName(x)}</bdi> },
        { label: "Certificate no.", typed: true, text: (x) => x.number, render: (x) => typed(x.number), className: "num" },
        { label: "Issued by", typed: true, text: (x) => x.issuer, render: (x) => typed(x.issuer) },
        { label: "Valid until", render: validUntil, className: "num" },
        { label: "Sent", render: (x) => day(x.sentAt), className: "num" },
        { label: "Status", render: (x) => <StatePill c={x} />, text: stateName },
      ],
      detail: {
        title: name,
        kv: (x) => [["Factory", factory(x)], ...detailRows(x), ["Sent", x.sentAt ? day(x.sentAt) : "—"], ["Added by", typed(x.addedBy)]],
        top: (x) =>
          x.status === "pending" ? (
            <Note>Open the file and look the certificate up in the issuer’s registry: the number, the holder and the dates must match. Once confirmed it is shown on the factory’s passport.</Note>
          ) : x.status === "returned" && x.note ? (
            <Note>
              <b>Returned to the factory with this note:</b>
              <p style={{ marginTop: 4, whiteSpace: "pre-line" }}>
                <bdi data-noi18n>{x.note}</bdi>
              </p>
            </Note>
          ) : null,
        extra: (x) => <FileCard c={x} />,
        side: (x) => <HistoryCard c={x} />,
        noActivity: true,
        actions: (x) =>
          x.status === "pending" ? (
            <>
              <button className="btn m" type="button" onClick={() => decide(x, { action: "confirm", sentAt: x.sentAt }, "Certificate confirmed")}>
                Confirm
              </button>
              <button
                className="btn"
                type="button"
                onClick={() =>
                  openModal(
                    <CommentDialog title="Return for correction" label="What the factory should correct" action="Return" onSubmit={(note) => void decide(x, { action: "return", note }, "Returned to the factory")} />
                  )
                }
              >
                Return for correction
              </button>
            </>
          ) : x.status === "confirmed" ? (
            <button
              className="btn r"
              type="button"
              onClick={() =>
                openModal(
                  <CommentDialog
                    title="Withdraw confirmation"
                    label="Why the certificate no longer counts"
                    action="Withdraw"
                    onSubmit={(note) => void decide(x, { action: "withdraw", note }, "Confirmation withdrawn")}
                  />
                )
              }
            >
              Withdraw confirmation
            </button>
          ) : null,
      },
    };
  }, [items, setData, reload, link]);

  if (!items)
    return (
      <Page live title="Certificates">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={config} id={rest[0]} />;
  return (
    <Page
      live
      title="Certificates"
      sub="Certificates that factories sent for a check. Confirm one after looking it up in the issuer’s registry, or return it with a note. Confirmed certificates are shown on the factory’s passport and count for tenders."
    >
      <ListView config={config} />
    </Page>
  );
}
