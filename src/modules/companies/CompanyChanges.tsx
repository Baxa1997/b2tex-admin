"use client";
/**
 * The history of a buyer company's profile: every save with what changed, by
 * whom and why. Shown to the company (Buyer → My company) and to B2Tex staff
 * (Admin → Buyers → a company → Profile).
 */
import { Fragment, type ReactNode } from "react";
import { buyingNames, profileLabel, type CompanyChange, type ProfileField } from "@/data/company";
import { day } from "./real";

/** A value as it is read: lists of the portal are translated, what a person typed is shown as typed. */
function shown(field: ProfileField, value: string): ReactNode {
  if (!value) return "—";
  if (field === "buying") return buyingNames(value.split(",")).join(", ") || "—";
  if (field === "buyerType") return value;
  return <bdi data-noi18n>{value}</bdi>;
}

export function CompanyChanges({ changes, empty }: { changes: CompanyChange[]; empty: string }) {
  return (
    <div className="card">
      <h3 style={{ marginBottom: changes.length ? 4 : 10 }}>Profile changes</h3>
      {changes.length ? (
        <div className="list">
          {changes.map((c) => (
            <div key={c.id} className="li" style={{ alignItems: "flex-start" }}>
              <div className="tx">
                <b>
                  {day(c.at)}
                  {c.by ? " · " : null}
                  {c.by ? <bdi data-noi18n>{c.by}</bdi> : null}
                </b>
                {c.changes.map((x) => (
                  <div key={x.field} className="sm" style={{ marginTop: 4, overflowWrap: "anywhere" }}>
                    <i className="mut" style={{ fontStyle: "normal" }}>
                      {profileLabel(x.field)}
                    </i>
                    {": "}
                    {shown(x.field, x.from)}
                    {" → "}
                    {shown(x.field, x.to)}
                  </div>
                ))}
                {c.reason ? (
                  <div className="sm mut" style={{ marginTop: 4, overflowWrap: "anywhere" }}>
                    {"Reason: "}
                    <bdi data-noi18n>{c.reason}</bdi>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="sm mut">{empty}</p>
      )}
    </div>
  );
}

/** "Basic knitwear, Bed linen" for a profile, or "—". */
export const BuyingList = ({ keys }: { keys: string[] }) => <Fragment>{buyingNames(keys).join(", ") || "—"}</Fragment>;
