"use client";
/**
 * Admin → Events (/admin/events): the calendar B2Tex staff keep. Staff add an
 * event, publish it for manufacturers and buyers, cancel or delete it.
 * /admin/events/{code} shows one event with the stand requests of
 * manufacturers (a manager confirms a stand and gives it a number, or declines
 * with a note) and the buyers registered as guests.
 *
 * Data: GET and POST /api/exhibitions; POST and DELETE /api/exhibitions/{code}.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { CONTENT_LANGS, LANG_NAME, type ContentLang } from "@/data/content";
import { EXHIBITION_RULES, KIND_NAME, PHASE, PHASES, phaseOf, placeOf, waitingOf, type Entry, type Exhibition, type ExhibitionList } from "@/data/exhibitions";
import { today } from "@/data/orders";
import { api, messageOf, useApi } from "@/core/api";
import { href, useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { DetailPage, Icon, ListView, LoadError, Loading, ModalFrame, Note, Page, SimpleTable, TableCard, Tabs, type ListConfig, type SimpleColumn } from "@/ui";
import { CommentDialog, ConfirmDialog, ExternalLink, day, typed } from "@/modules/companies/real";
import { useScreenLang } from "@/modules/news/parts";
import { ExhibitionDialog } from "./ExhibitionDialog";
import { EntryPill, PhasePill, ProgrammeCard, area, phaseName, range } from "./parts";

const stands = (x: Exhibition) => (x.partner && x.stands ? `${x.exhibitors} / ${x.stands}` : "—");
const guests = (x: Exhibition) => (x.entries ?? []).filter((e) => e.kind === "guest" && e.status === "confirmed").reduce((a, e) => a + e.people, 0);

/** The company of an entry, linked to its card, with what it wrote under its name. */
const Company = ({ e }: { e: Entry }) => (
  <>
    {e.company?.code ? (
      <Link href={href("admin", e.company.kind === "buyer" ? "buyers" : "manufacturers", e.company.code)} data-noi18n>
        {e.company.name}
      </Link>
    ) : (
      "—"
    )}
    {e.note ? (
      <div className="sm mut" data-noi18n style={{ whiteSpace: "pre-line", marginTop: 4 }}>
        {e.note}
      </div>
    ) : null}
  </>
);

/** The text about the event in every language it is written in. */
function AboutAll({ x }: { x: Exhibition }) {
  const lang = useScreenLang();
  const written = CONTENT_LANGS.filter((l) => x.about[l]);
  const [tab, setTab] = useState<ContentLang | "">("");
  const shown = tab && x.about[tab] ? tab : (written.find((l) => l === lang) ?? written[0]);
  return (
    <div className="card">
      <h3 style={{ marginBottom: 10 }}>About the event</h3>
      {written.length > 1 ? <Tabs value={shown ?? ""} onChange={(v) => setTab(CONTENT_LANGS.find((l) => l === v) ?? "")} tabs={written.map((l) => ({ id: l as string, label: LANG_NAME[l] }))} /> : null}
      {shown ? (
        <p className="mut" data-noi18n style={{ whiteSpace: "pre-line" }}>
          {x.about[shown]}
        </p>
      ) : (
        <p className="mut">Nothing is written yet.</p>
      )}
    </div>
  );
}

/** Confirming a stand: its number (when known) and a word to the manufacturer. */
function ConfirmStand({ e, onSubmit }: { e: Entry; onSubmit: (standNo: string, note: string) => void }) {
  const [standNo, setStandNo] = useState("");
  const [note, setNote] = useState("");
  return (
    <ModalFrame
      title="Confirm the stand"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn m"
            type="button"
            onClick={() => {
              closeModal();
              onSubmit(standNo.trim(), note.trim());
            }}
          >
            Confirm
          </button>
        </>
      }
    >
      <p className="mut" style={{ marginBottom: 12 }}>
        <bdi data-noi18n>{e.company?.name}</bdi>
        {" · "}
        {area(e)}
      </p>
      <div className="form">
        <div className="fld">
          <label htmlFor="cs-no">Stand no.</label>
          <input className="in" id="cs-no" maxLength={EXHIBITION_RULES.standNo} placeholder="B-14" value={standNo} onChange={(ev) => setStandNo(ev.target.value)} />
        </div>
        <div className="fld w">
          <label htmlFor="cs-note">Note for the manufacturer</label>
          <textarea className="in" id="cs-note" rows={3} maxLength={EXHIBITION_RULES.note} placeholder="The price, how to pay, when to set up" value={note} onChange={(ev) => setNote(ev.target.value)} />
        </div>
      </div>
    </ModalFrame>
  );
}

export default function AdminEvents() {
  const { rest, go } = useRoute();
  const lang = useScreenLang();
  const { data, error, reload, setData } = useApi<ExhibitionList>("/api/exhibitions");
  const items = data?.exhibitions;

  const config = useMemo<ListConfig<Exhibition>>(() => {
    const act = async (x: Exhibition, body: Record<string, unknown>, done: string) => {
      try {
        setData(await api<ExhibitionList>(`/api/exhibitions/${x.code}`, { body }));
        refreshCounts();
        toast(done);
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const remove = async (x: Exhibition) => {
      try {
        const answer = await api<ExhibitionList>(`/api/exhibitions/${x.code}`, { method: "DELETE" });
        go("events");
        setData(answer);
        toast("Event deleted");
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const name = (x: Exhibition) => <bdi data-noi18n>{x.name}</bdi>;
    const phase = (x: Exhibition) => phaseOf(x, today());

    const standCols = (x: Exhibition): SimpleColumn<Entry>[] => [
      { label: "Company", render: (e) => <Company e={e} /> },
      { label: "Stand area", render: (e) => area(e), className: "num" },
      { label: "Sent", render: (e) => day(e.askedAt), className: "num" },
      { label: "Status", render: (e) => <EntryPill e={e} /> },
      {
        label: "",
        className: "r",
        render: (e) =>
          e.status === "requested" ? (
            // One above the other: side by side they push the table wider than its card.
            <span style={{ display: "inline-grid", gap: 6 }}>
              <button
                className="btn m s"
                type="button"
                onClick={() => openModal(<ConfirmStand e={e} onSubmit={(standNo, note) => void act(x, { action: "decide", entry: e.code, decision: "confirm", standNo, note }, "Stand confirmed")} />)}
              >
                Confirm
              </button>
              <button
                className="btn s"
                type="button"
                onClick={() =>
                  openModal(
                    <CommentDialog title="Decline the stand request" label="What the manufacturer should know" action="Decline" onSubmit={(note) => void act(x, { action: "decide", entry: e.code, decision: "decline", note }, "Stand request declined")} />
                  )
                }
              >
                Decline
              </button>
            </span>
          ) : e.status === "confirmed" ? (
            <button
              className="btn s"
              type="button"
              onClick={() =>
                openModal(<CommentDialog title="Take the stand back" label="Why the manufacturer loses the stand" action="Take back" onSubmit={(note) => void act(x, { action: "decide", entry: e.code, decision: "decline", note }, "Stand taken back")} />)
              }
            >
              Take back
            </button>
          ) : null,
      },
    ];
    const guestCols: SimpleColumn<Entry>[] = [
      { label: "Company", render: (e) => <Company e={e} /> },
      { label: "Country", render: (e) => typed(e.company?.country) },
      { label: "People", render: (e) => e.people, className: "num" },
      { label: "Sent", render: (e) => day(e.askedAt), className: "num" },
      { label: "Status", render: (e) => <EntryPill e={e} /> },
    ];

    return {
      key: "aevents",
      items: items ?? [],
      id: (x) => x.code,
      title: name,
      titleText: (x) => x.name,
      titleTyped: true,
      sub: (x) => (
        <>
          {KIND_NAME[x.kind]}
          {" · "}
          <bdi data-noi18n>{placeOf(x)}</bdi>
        </>
      ),
      status: (x) => <PhasePill x={x} />,
      tone: (x) => PHASE[phase(x)][1],
      group: phaseName,
      groups: PHASES.map((p) => PHASE[p][0]),
      date: (x) => x.endsOn || undefined,
      start: (x) => x.startsOn || undefined,
      calDate: (x) => x.startsOn || undefined,
      dateLabel: "Ends",
      defaultMode: "table",
      empty: "No events yet. Add the first one.",
      cardKv: (x) => [
        ["Dates", <span key="d" className="num">{range(x)}</span>],
        ["Stands", stands(x)],
      ],
      cols: [
        {
          label: "Event name",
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
        { label: "Type", render: (x) => KIND_NAME[x.kind] },
        { label: "Place", typed: true, text: placeOf, render: (x) => <bdi data-noi18n>{placeOf(x)}</bdi> },
        { label: "Starts", render: (x) => day(x.startsOn), className: "num" },
        { label: "Ends", render: (x) => day(x.endsOn), className: "num" },
        { label: "Partner", render: (x) => (x.partner ? "Yes" : "No") },
        { label: "Stands", render: stands, className: "r num" },
        { label: "Requests waiting", render: (x) => waitingOf(x) || "—", text: (x) => String(waitingOf(x)), className: "r num" },
        { label: "Status", render: (x) => <PhasePill x={x} />, text: phaseName },
      ],
      detail: {
        title: name,
        kv: (x) => [
          ["Type", KIND_NAME[x.kind]],
          ["Direction", x.direction || "—"],
          ["Dates", <span key="d" className="num">{range(x)}</span>],
          ["City", typed(x.city)],
          ["Country", typed(x.country)],
          ["Venue", typed(x.venue)],
          ["Organiser", typed(x.organiser)],
          ["Website", x.url ? <ExternalLink key="u" url={x.url} /> : "—"],
          ["B2Tex partner", x.partner ? "Yes" : "No"],
          ["Stands", stands(x)],
          ["Guests", x.partner ? guests(x) : "—"],
          ["Last changed by", typed(x.changedBy)],
        ],
        top: (x) =>
          x.status === "draft" ? (
            <Note>This is a draft: only B2Tex staff see it. Publish it to put it in the calendar of manufacturers and buyers.</Note>
          ) : x.status === "cancelled" ? (
            <Note>This event is cancelled. It stays in the calendar, marked as cancelled, and takes no stand requests or guests.</Note>
          ) : null,
        extra: (x) => {
          const all = x.entries ?? [];
          const standRows = all.filter((e) => e.kind === "stand");
          const guestRows = all.filter((e) => e.kind === "guest");
          return (
            <>
              {x.partner ? (
                <>
                  <TableCard title="Stand requests">
                    <SimpleTable rows={standRows} cols={standCols(x)} empty="No manufacturer has asked for a stand yet." />
                  </TableCard>
                  <TableCard title="Guests">
                    <SimpleTable rows={guestRows} cols={guestCols} empty="No buyer has registered yet." />
                  </TableCard>
                </>
              ) : null}
            </>
          );
        },
        // Beside the tables, which need the width of the main column.
        side: (x) => (
          <>
            <AboutAll x={x} />
            <ProgrammeCard x={x} />
          </>
        ),
        noActivity: true,
        actions: (x) => (
          <>
            <button className="btn" type="button" onClick={() => openModal(<ExhibitionDialog exhibition={x} lang={lang} onDone={(list) => setData({ exhibitions: list })} />, { wide: true })}>
              <Icon name="edit" /> Edit
            </button>
            {x.status === "draft" ? (
              <button className="btn m" type="button" onClick={() => act(x, { action: "publish" }, "Event published")}>
                Publish
              </button>
            ) : x.status === "published" ? (
              <>
                <button className="btn" type="button" onClick={() => act(x, { action: "unpublish" }, "Back to draft")}>
                  Unpublish
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={() =>
                    openModal(
                      <ConfirmDialog title="Cancel the event" action="Cancel the event" onConfirm={() => void act(x, { action: "cancel" }, "Event cancelled")}>
                        The event stays in the calendar, marked as cancelled. It takes no more stand requests or guests. You can restore it later.
                      </ConfirmDialog>
                    )
                  }
                >
                  Cancel the event
                </button>
              </>
            ) : (
              <button className="btn m" type="button" onClick={() => act(x, { action: "restore" }, "Event restored")}>
                Restore
              </button>
            )}
            <button
              className="btn r"
              type="button"
              onClick={() =>
                openModal(
                  <ConfirmDialog title="Delete event" action="Delete" onConfirm={() => void remove(x)}>
                    The event is deleted for good. An event that companies take part in cannot be deleted: cancel it instead.
                  </ConfirmDialog>
                )
              }
            >
              Delete
            </button>
          </>
        ),
      },
    };
  }, [items, lang, setData, reload, go]);

  if (!items)
    return (
      <Page live title="Events">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={config} id={rest[0]} />;
  return (
    <Page
      live
      title="Events"
      sub="The calendar of exhibitions for manufacturers and buyers. A draft is seen by staff only. On a partner event you confirm the stands manufacturers ask for and see the buyers registered as guests."
      actions={
        <button
          className="btn m"
          type="button"
          onClick={() =>
            openModal(
              <ExhibitionDialog
                lang={lang}
                onDone={(list, code) => {
                  setData({ exhibitions: list });
                  if (code) go("events", code);
                }}
              />,
              { wide: true }
            )
          }
        >
          <Icon name="plus" /> New event
        </button>
      }
    >
      <ListView config={config} />
    </Page>
  );
}
