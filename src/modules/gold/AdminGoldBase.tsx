"use client";
/**
 * Admin → Gold Base (/admin/gold): the buyer contacts B2Tex keeps for audited
 * factories. Staff add a contact by hand or import a CSV file, change it, show
 * it to factories or hide it, and see which factories have opened it.
 * /admin/gold/{code} shows one contact.
 *
 * Data: GET and POST /api/gold; POST and DELETE /api/gold/{code}; POST /api/gold/import.
 */
import { useMemo } from "react";
import Link from "next/link";
import { SOURCE_NAME, type GoldContact, type GoldList, type GoldOpen } from "@/data/gold";
import { api, messageOf, useApi } from "@/core/api";
import { href, useRoute } from "@/core/route";
import { openModal, toast } from "@/core/store/ui";
import { DetailPage, Icon, ListView, LoadError, Loading, Note, Page, Pill, SimpleTable, TableCard, type ListConfig, type SimpleColumn } from "@/ui";
import { ConfirmDialog, ExternalLink, day, typed } from "@/modules/companies/real";
import { StatTiles } from "@/modules/cms/StatTiles";
import { GoldContactDialog } from "./GoldContactDialog";
import { GoldImportDialog } from "./GoldImportDialog";

const stateName = (x: GoldContact) => (x.shown ? "Shown" : "Hidden");
const StatePill = ({ x }: { x: GoldContact }) => <Pill tone={x.shown ? "ok" : "nt"}>{stateName(x)}</Pill>;
const opens = (x: GoldContact) => x.opens?.length ?? 0;

const OPEN_COLS: SimpleColumn<GoldOpen>[] = [
  {
    label: "Factory",
    render: (o) =>
      o.factory.code ? (
        <Link href={href("admin", "manufacturers", o.factory.code)} data-noi18n>
          {o.factory.name}
        </Link>
      ) : (
        "—"
      ),
  },
  { label: "Opened by", render: (o) => typed(o.by) },
  { label: "Date", render: (o) => day(o.at), className: "num" },
];

export default function AdminGoldBase() {
  const { rest, go } = useRoute();
  const { data, error, reload, setData } = useApi<GoldList>("/api/gold");
  const items = data?.contacts;
  const price = data?.price ?? 0;

  const config = useMemo<ListConfig<GoldContact>>(() => {
    const act = async (x: GoldContact, action: "show" | "hide", done: string) => {
      try {
        setData(await api<GoldList>(`/api/gold/${x.code}`, { body: { action } }));
        toast(done);
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const remove = async (x: GoldContact) => {
      try {
        const answer = await api<GoldList>(`/api/gold/${x.code}`, { method: "DELETE" });
        go("gold");
        setData(answer);
        toast("Contact deleted");
      } catch (e) {
        toast(messageOf(e));
        void reload();
      }
    };
    const name = (x: GoldContact) => <bdi data-noi18n>{x.company}</bdi>;

    return {
      key: "agold",
      items: items ?? [],
      id: (x) => x.code,
      title: name,
      titleText: (x) => x.company ?? "",
      titleTyped: true,
      sub: (x) => <bdi data-noi18n>{[x.person, x.title].filter(Boolean).join(" · ") || x.buyerType}</bdi>,
      status: (x) => <StatePill x={x} />,
      tone: (x) => (x.shown ? "ok" : "nt"),
      group: stateName,
      groups: ["Shown", "Hidden"],
      date: (x) => x.checkedOn || undefined,
      dateLabel: "Last verified",
      modes: ["table", "board"],
      empty: "The Gold Base is empty. Add a contact or import a file.",
      cardKv: (x) => [
        ["Country", typed(x.country)],
        ["Opened by factories", opens(x)],
      ],
      cols: [
        {
          label: "Company",
          typed: true,
          text: (x) => x.company ?? "",
          render: (x) => (
            <>
              <b data-noi18n>{x.company}</b>
              <div className="sm mut" data-noi18n>
                {x.code}
              </div>
            </>
          ),
        },
        { label: "Contact person", typed: true, text: (x) => x.person ?? "", render: (x) => typed(x.person) },
        { label: "Country", typed: true, text: (x) => x.country, render: (x) => typed(x.country) },
        { label: "Buyer type", typed: true, text: (x) => x.buyerType, render: (x) => typed(x.buyerType) },
        { label: "Looks for", typed: true, text: (x) => x.looksFor, render: (x) => typed(x.looksFor) },
        { label: "Opened by factories", text: (x) => String(opens(x)), render: (x) => opens(x) || "—", className: "r num" },
        { label: "Last verified", render: (x) => day(x.checkedOn), className: "num" },
        { label: "Status", render: (x) => <StatePill x={x} />, text: stateName },
      ],
      detail: {
        title: name,
        kv: (x) => [
          ["Buyer type", typed(x.buyerType)],
          ["Country", typed(x.country)],
          ["Looks for", typed(x.looksFor)],
          ["Annual volume", typed(x.volume)],
          ["Last verified", day(x.checkedOn)],
          ["Source", x.source ? SOURCE_NAME[x.source] : "—"],
          ["Company", typed(x.company)],
          ["Contact person", typed(x.person)],
          ["Job title", typed(x.title)],
          ["Email", typed(x.email)],
          ["Phone", typed(x.phone)],
          ["Website", x.website ? <ExternalLink key="w" url={x.website} /> : "—"],
          ["Added by", typed(x.addedBy)],
          ["Last changed by", typed(x.changedBy)],
          ["Imported from", typed(x.importFile)],
        ],
        top: (x) => (x.shown ? null : <Note>This contact is hidden: factories that have not opened it do not see it. Press “Show to factories” once it is checked.</Note>),
        extra: (x) => (
          <TableCard title="Opened by factories">
            <SimpleTable rows={x.opens ?? []} cols={OPEN_COLS} empty="No factory has opened this contact yet." />
          </TableCard>
        ),
        side: (x) =>
          x.note ? (
            <div className="card">
              <h3 style={{ marginBottom: 8 }}>Internal note</h3>
              <p className="mut" data-noi18n style={{ whiteSpace: "pre-line" }}>
                {x.note}
              </p>
            </div>
          ) : null,
        noActivity: true,
        actions: (x) => (
          <>
            <button className="btn" type="button" onClick={() => openModal(<GoldContactDialog contact={x} onDone={(list) => setData(list)} />)}>
              <Icon name="edit" /> Edit
            </button>
            {x.shown ? (
              <button className="btn" type="button" onClick={() => act(x, "hide", "Contact hidden")}>
                Hide
              </button>
            ) : (
              <button className="btn m" type="button" onClick={() => act(x, "show", "Contact shown to factories")}>
                Show to factories
              </button>
            )}
            <button
              className="btn r"
              type="button"
              onClick={() =>
                openModal(
                  <ConfirmDialog title="Delete contact" action="Delete" onConfirm={() => void remove(x)}>
                    The contact is deleted for good. A contact that a factory has opened cannot be deleted: hide it instead.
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
  }, [items, setData, reload, go]);

  const head = { title: "Gold Base" };
  if (!items)
    return (
      <Page live {...head}>
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={config} id={rest[0]} />;
  return (
    <Page
      live
      {...head}
      sub={`Buyers outside the portal, kept for audited factories. A factory sees the buyer type, country and what it looks for; it opens the company and the contact details for ${price} tokens.`}
      actions={
        <>
          <button className="btn" type="button" onClick={() => openModal(<GoldImportDialog onDone={(list) => setData({ contacts: list.contacts, price: list.price })} />, { wide: true })}>
            <Icon name="upload" /> Import
          </button>
          <button
            className="btn m"
            type="button"
            onClick={() =>
              openModal(
                <GoldContactDialog
                  onDone={(list, code) => {
                    setData(list);
                    if (code) go("gold", code);
                  }}
                />
              )
            }
          >
            <Icon name="plus" /> New contact
          </button>
        </>
      }
    >
      <StatTiles
        items={[
          ["Contacts", items.length],
          ["Shown to factories", items.filter((x) => x.shown).length],
          ["Countries", new Set(items.map((x) => x.country)).size],
          ["Opened by factories", items.reduce((a, x) => a + opens(x), 0)],
        ]}
      />
      <ListView config={config} />
    </Page>
  );
}
