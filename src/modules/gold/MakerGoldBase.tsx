"use client";
/**
 * Maker · Gold Base (/maker/gold): the buyer contacts B2Tex keeps for audited
 * factories. The list shows what kind of buyer each one is; the company and
 * how to reach it come from the server only once the factory has opened the
 * contact, which costs tokens and holds for the whole company.
 *
 * Data: GET /api/gold; POST /api/gold/{code} { action: "open" } (the server
 * takes the tokens and records the opening in one step).
 */
import { useMemo } from "react";
import { DetailPage, Icon, KvCard, ListView, LoadError, Loading, Page, Pill, type ListConfig } from "@/ui";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { toast } from "@/core/store/ui";
import { refreshWallet } from "@/core/store/wallet";
import { notEnough } from "@/core/tokens";
import type { GoldContact, GoldList } from "@/data/gold";
import { ExternalLink, day, typed } from "@/modules/companies/real";

const HIDDEN = "Hidden company";
const stateName = (x: GoldContact) => (x.opened ? "Contact open" : "Not opened");
const hidden = <span className="blur">Hidden</span>;

export default function MakerGoldBase() {
  const { rest } = useRoute();
  const { data, error, reload, setData } = useApi<GoldList>("/api/gold");
  const items = data?.contacts;
  const price = data?.price ?? 0;

  const config = useMemo<ListConfig<GoldContact>>(() => {
    const open = async (x: GoldContact) => {
      try {
        setData(await api<GoldList>(`/api/gold/${x.code}`, { body: { action: "open" } }));
        // The balance in the header and on the Tokens page.
        refreshWallet();
        toast("Contact opened");
      } catch (e) {
        if (!notEnough(e)) toast(messageOf(e));
        void reload();
      }
    };
    const name = (x: GoldContact) => (x.company === null ? HIDDEN : <bdi data-noi18n>{x.company}</bdi>);
    const countries = [...new Set((items ?? []).map((x) => x.country).filter(Boolean))].sort((a, b) => a.localeCompare(b));

    return {
      key: "gold",
      items: items ?? [],
      id: (x) => x.code,
      title: name,
      titleText: (x) => x.company ?? HIDDEN,
      sub: (x) => <bdi data-noi18n>{x.buyerType}</bdi>,
      status: (x) => (x.opened ? <Pill tone="ok">Contact open</Pill> : <Pill tone="wa">{`${price} tokens`}</Pill>),
      tone: (x) => (x.opened ? "ok" : "wa"),
      group: stateName,
      groups: ["Not opened", "Contact open"],
      date: (x) => x.checkedOn || undefined,
      dateLabel: "Last verified",
      modes: ["table", "board"],
      empty: "The Gold Base has no contacts yet. B2Tex adds them as it finds buyers.",
      filters: countries.length > 1 ? [{ k: "country", label: "Country", options: countries, typed: true, get: (x) => x.country }] : undefined,
      cardKv: (x) => [
        ["Country", typed(x.country)],
        ["Looks for", typed(x.looksFor)],
      ],
      cols: [
        {
          label: "Buyer",
          text: (x) => `${x.company ?? ""} ${x.buyerType}`,
          render: (x) => (
            <>
              <b className={x.company === null ? "blur" : undefined}>{name(x)}</b>
              <div className="sm mut" data-noi18n>
                {x.buyerType}
              </div>
            </>
          ),
        },
        { label: "Country", typed: true, text: (x) => x.country, render: (x) => typed(x.country) },
        { label: "Looks for", typed: true, text: (x) => x.looksFor, render: (x) => typed(x.looksFor) },
        { label: "Annual volume", text: (x) => x.volume, render: (x) => typed(x.volume), className: "r num" },
        { label: "Last verified", render: (x) => day(x.checkedOn), className: "num" },
      ],
      detail: {
        title: name,
        kv: (x) => [
          ["Buyer type", typed(x.buyerType)],
          ["Country", typed(x.country)],
          ["Looks for", typed(x.looksFor)],
          ["Annual volume", typed(x.volume)],
          ["Last verified", day(x.checkedOn)],
        ],
        extra: (x) => (
          <>
            <KvCard
              title="Contact"
              rows={
                x.opened
                  ? [
                      ["Company", typed(x.company)],
                      ["Contact person", typed(x.person)],
                      ["Job title", typed(x.title)],
                      [
                        "Email",
                        x.email ? (
                          <a href={`mailto:${x.email}`} data-noi18n>
                            {x.email}
                          </a>
                        ) : (
                          "—"
                        ),
                      ],
                      [
                        "Phone",
                        x.phone ? (
                          <a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`} data-noi18n>
                            {x.phone}
                          </a>
                        ) : (
                          "—"
                        ),
                      ],
                      ["Website", x.website ? <ExternalLink url={x.website} /> : "—"],
                    ]
                  : [
                      ["Company", hidden],
                      ["Contact person", hidden],
                      ["Email", hidden],
                      ["Phone", hidden],
                    ]
              }
            />
            <p className="sm mut">
              {x.opened ? (
                <>
                  <span>Opened</span> <span className="num">{day(x.openedAt ?? "")}</span>
                  {x.openedBy ? " · " : null}
                  {x.openedBy ? <bdi data-noi18n>{x.openedBy}</bdi> : null}
                  <br />
                  <span>The contact stays open for your whole company.</span>
                </>
              ) : (
                `Opening the contact shows the company and how to reach it. It costs ${price} tokens once and stays open for your whole company.`
              )}
            </p>
          </>
        ),
        noActivity: true,
        actions: (x) =>
          x.opened ? null : (
            <button className="btn gd" type="button" onClick={() => open(x)}>
              {/* Separate pieces: the translator would read "Open contact · 5" as "Open" plus a name. */}
              <Icon name="token" /> <span>Open contact</span>
              {" · "}
              <span className="num">{price}</span>
            </button>
          ),
      },
    };
  }, [items, price, setData, reload]);

  if (!items)
    return (
      <Page live title="Gold Base">
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );
  if (rest[0]) return <DetailPage live config={config} id={rest[0]} />;
  return (
    <Page
      live
      title="Gold Base"
      sub={
        // Two pieces: a number next to "B2Tex" in one string is not found in the dictionary (the "2" counts as a number too).
        <>
          {"Buyers outside the portal whom B2Tex has found and checked. Visible only to audited factories, never to buyers."} {`Opening a contact costs ${price} tokens.`}
        </>
      }
    >
      <ListView config={config} />
    </Page>
  );
}
