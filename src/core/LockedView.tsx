"use client";
import Link from "next/link";
import { Icon, Page } from "@/ui";
import { navLabel } from "./nav";

/** Shown instead of a maker section that needs verification (or the audit for Gold Base). */
export function LockedView({ view }: { view: string }) {
  const gold = view === "gold";
  return (
    <Page eyebrow="Locked" title={navLabel("maker", view)}>
      <div className="card lock">
        <div className="ico">
          <Icon name="lock" />
        </div>
        <h2>{gold ? "Gold Base opens after the B2Tex audit" : "Pass verification to unlock this section"}</h2>
        <p className="mut" style={{ maxWidth: "52ch" }}>
          {gold
            ? "Gold Base is visible only to audited (emerald) factories. It is never shown to buyers."
            : "While your company is on basic registration you can fill in your profile and upload documents. Tenders, Stock Place and buyer requests open once a moderator verifies your capacity."}
        </p>
        <div className="acts" style={{ justifyContent: "center" }}>
          <Link className="btn m" href="/maker/profile#verification">
            {gold ? "Apply for audit" : "Apply for verification"}
          </Link>
        </div>
      </div>
    </Page>
  );
}
