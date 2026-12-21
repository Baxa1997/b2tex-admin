"use client";
/**
 * Maker → My certificates (/maker/certificates): the factory's certificates
 * with their state, a page per certificate, and the form to add or change one.
 *
 * A certificate is a draft until the factory sends it to B2Tex. A moderator
 * confirms it or returns it with a note. The confirmed ones are the
 * certificate list of the factory's passport, and the valid ones among them
 * count for tenders that ask for a certificate.
 *
 * Data: GET /api/certificates; POST and DELETE /api/certificates/{code}.
 */
import { useMemo } from "react";
import { CERTIFICATE_RULES, CERTIFICATE_STATE, CERTIFICATE_STATES, missingToSend, needingAttention, stateOf, type Certificate, type CertificateList } from "@/data/certificates";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { DetailPage, Icon, ListView, LoadError, Loading, ModalFrame, Note, Page, type ListConfig } from "@/ui";
import { typed } from "@/modules/companies/real";
import { CertificateDialog } from "./CertificateDialog";
import { FileCard, HistoryCard, StatePill, detailRows, stateName, validUntil } from "./parts";

/** What the factory is told above a certificate's details. */
function StateNote({ c }: { c: Certificate }) {
  const state = stateOf(c);
  if (state === "returned")
    return (
      <Note>
        <b>B2Tex returned this certificate for correction.</b>
        {c.note ? (
          <p style={{ marginTop: 4, whiteSpace: "pre-line" }}>
            <bdi data-noi18n>{c.note}</bdi>
          </p>
        ) : null}
      </Note>
    );
  if (state === "draft") return <Note>This is a draft: only your company sees it. Send it to moderation when it is complete.</Note>;
  if (state === "pending") return <Note>B2Tex is checking this certificate against the issuer’s registry. To change it, take it back first.</Note>;
  if (state === "expired") return <Note>This certificate has expired. It is marked as expired on your passport and no longer counts for tenders. Add the renewed one.</Note>;
  if (state === "expiring") return <Note>This certificate expires soon. Add the renewed one in time, so your passport is never without it.</Note>;
  return null;
}

function DeleteDialog({ c, onDelete }: { c: Certificate; onDelete: () => void }) {
  return (
    <ModalFrame
      title="Delete certificate"
      footer={
        <>
          <button type="button" className="btn" onClick={closeModal}>
            Cancel
          </button>
          <button
            type="button"
            className="btn r"
            onClick={() => {
              closeModal();
              onDelete();
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p>
        <b data-noi18n>{c.name}</b>
        {c.number ? (
          <>
            {" · "}
            <bdi data-noi18n>{c.number}</bdi>
          </>
        ) : null}
      </p>
      <p className="mut sm" style={{ marginTop: 8 }}>
        {c.status === "confirmed" ? "The certificate and its file are removed, and it leaves your passport at once." : "The certificate and its file are removed."}
      </p>
    </ModalFrame>
  );
}

export default function MakerCertificates() {
  const { rest, go } = useRoute();
  const { data, error, reload, setData } = useApi<CertificateList>("/api/certificates");
  const items = data?.certificates;

  const config = useMemo<ListConfig<Certificate>>(() => {
    const update = (certificates: Certificate[]) => {
      setData({ certificates });
      refreshCounts();
    };
    /** Sends an action for one certificate and shows the list as it is afterwards. */
    const act = async (c: Certificate, action: "send" | "take_back", done: string) => {
      try {
        update((await api<CertificateList>(`/api/certificates/${c.code}`, { body: { action } })).certificates);
        toast(done);
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const remove = async (c: Certificate) => {
      try {
        const list = (await api<CertificateList>(`/api/certificates/${c.code}`, { method: "DELETE" })).certificates;
        go("certificates");
        update(list);
        toast("Certificate deleted");
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const edit = (c: Certificate) => openModal(<CertificateDialog certificate={c} onDone={update} />, { wide: true });
    const renew = (c: Certificate) =>
      openModal(
        <CertificateDialog
          renewOf={c}
          onDone={(list, code) => {
            update(list);
            if (code) go("certificates", code);
          }}
        />,
        { wide: true }
      );
    const name = (x: Certificate) => <bdi data-noi18n>{x.name}</bdi>;

    return {
      key: "certs",
      items: items ?? [],
      id: (x) => x.code,
      title: name,
      titleText: (x) => x.name,
      titleTyped: true,
      sub: (x) => (x.issuer ? <bdi data-noi18n>{x.issuer}</bdi> : null),
      status: (x) => <StatePill c={x} />,
      tone: (x) => CERTIFICATE_STATE[stateOf(x)][1],
      group: stateName,
      groups: CERTIFICATE_STATES.map((s) => CERTIFICATE_STATE[s][0]),
      date: (x) => x.expiresOn || undefined,
      start: (x) => x.issuedOn || undefined,
      dateLabel: "Expiry",
      empty: "No certificates yet. Add the first one with its file.",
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
        { label: "Certificate no.", typed: true, text: (x) => x.number, render: (x) => typed(x.number), className: "num" },
        { label: "Issued by", typed: true, text: (x) => x.issuer, render: (x) => typed(x.issuer) },
        { label: "Valid until", render: validUntil, className: "num" },
        { label: "Status", render: (x) => <StatePill c={x} />, text: stateName },
      ],
      detail: {
        title: name,
        kv: detailRows,
        top: (x) => <StateNote c={x} />,
        extra: (x) => <FileCard c={x} />,
        side: (x) => <HistoryCard c={x} />,
        noActivity: true,
        actions: (x) => {
          const editable = x.status === "draft" || x.status === "returned";
          return (
            <>
              {editable ? (
                <button className="btn" type="button" onClick={() => edit(x)}>
                  <Icon name="edit" /> Edit
                </button>
              ) : null}
              {editable && !missingToSend(x).length ? (
                <button className="btn m" type="button" onClick={() => act(x, "send", "Certificate sent to moderation")}>
                  Send to moderation
                </button>
              ) : null}
              {x.status === "pending" ? (
                <button className="btn" type="button" onClick={() => act(x, "take_back", "Taken back. You can edit it now.")}>
                  Take back to edit
                </button>
              ) : null}
              {x.status === "confirmed" ? (
                <button className="btn m" type="button" onClick={() => renew(x)}>
                  Add renewed certificate
                </button>
              ) : null}
              <button className="btn r" type="button" onClick={() => openModal(<DeleteDialog c={x} onDelete={() => void remove(x)} />)}>
                Delete
              </button>
            </>
          );
        },
      },
    };
  }, [items, setData, reload, go]);

  if (!items)
    return (
      <Page live title="My certificates">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={config} id={rest[0]} />;

  const attention = needingAttention(items);
  const full = items.length >= CERTIFICATE_RULES.max;
  const add = () =>
    openModal(
      <CertificateDialog
        onDone={(certificates) => {
          setData({ certificates });
          refreshCounts();
        }}
      />,
      { wide: true }
    );
  return (
    <Page
      live
      title="My certificates"
      sub="Add each certificate with its file. B2Tex checks it against the issuer’s registry; once confirmed it is shown on your passport and counts for tenders that ask for it."
      actions={
        full ? null : (
          <button className="btn m" type="button" onClick={add}>
            <Icon name="plus" /> Add certificate
          </button>
        )
      }
    >
      {attention.length ? (
        <Note style={{ marginBottom: 14 }}>
          {attention.length === 1 ? "One certificate needs your attention: it was returned for correction, has expired or expires soon." : `${attention.length} certificates need your attention: returned for correction, expired or expiring soon.`}
        </Note>
      ) : null}
      <ListView config={config} />
    </Page>
  );
}
