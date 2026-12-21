"use client";
/**
 * Admin → Password requests (/admin/passwords): people who pressed "Forgot
 * your password?" on the sign-in page and still wait for a link.
 *
 * Staff make the link and send it to the person's email themselves (the portal
 * sends none), or put the request aside. An administrator of the person's own
 * company sees the same request in Users & roles and can answer it first.
 *
 * Data: GET /api/admin/passwords; POST /api/admin/passwords/{id}.
 */
import Link from "next/link";
import type { PasswordRequest } from "@/data/team";
import { api, messageOf, useApi } from "@/core/api";
import { useRoute } from "@/core/route";
import { refreshCounts } from "@/core/store/counts";
import { toast } from "@/core/store/ui";
import { LoadError, Loading, Page, Pill, SimpleTable } from "@/ui";
import { day, daysSince } from "@/modules/companies/real";
import { StaffLinkButton } from "./links";

type Answer = { requests: PasswordRequest[] };
const PANEL: Record<string, string> = { maker: "Manufacturer", buyer: "Buyer", admin: "B2Tex staff" };

export default function AdminPasswords() {
  const { link } = useRoute();
  const { data, error, reload, setData } = useApi<Answer>("/api/admin/passwords");

  const dismiss = async (r: PasswordRequest) => {
    try {
      setData(await api<Answer>(`/api/admin/passwords/${r.id}`, { body: { action: "dismiss" } }));
      refreshCounts();
      toast("Request put aside");
    } catch (e) {
      toast(messageOf(e));
    }
  };

  return (
    <Page
      live
      title="Password requests"
      sub="People who pressed “Forgot your password?” on the sign-in page. Make a link and send it to the person’s email. An administrator of their company sees the same request and can answer it first."
    >
      {!data ? (
        error ? (
          <LoadError error={error} reload={reload} />
        ) : (
          <Loading kind="list" />
        )
      ) : (
        <div className="card p0">
          <SimpleTable<PasswordRequest>
            rows={data.requests}
            empty="Nobody waits for a password link."
            cols={[
              {
                label: "Person",
                render: (r) => (
                  <>
                    <b data-noi18n>{r.name || r.email}</b>
                    <div className="sm mut" data-noi18n>
                      {r.email}
                    </div>
                  </>
                ),
              },
              {
                label: "Company",
                render: (r) =>
                  !r.company ? (
                    "—"
                  ) : r.company.kind === "maker" || r.company.kind === "buyer" ? (
                    <Link href={link(r.company.kind === "maker" ? "manufacturers" : "buyers", r.company.code)} data-noi18n>
                      {r.company.name}
                    </Link>
                  ) : (
                    <bdi data-noi18n>{r.company.name}</bdi>
                  ),
              },
              { label: "Panel", render: (r) => PANEL[r.panel ?? ""] ?? "—" },
              {
                label: "Asked",
                render: (r) => (
                  <>
                    {day(r.askedAt)}
                    {daysSince(r.askedAt) ? <div className="sm mut">{daysSince(r.askedAt) === 1 ? "Yesterday" : `${daysSince(r.askedAt)} days ago`}</div> : null}
                  </>
                ),
              },
              { label: "Password", render: (r) => (r.invited ? <Pill tone="wa">Not set yet</Pill> : <Pill>Forgotten</Pill>) },
              {
                label: "",
                className: "r",
                render: (r) => (
                  <span className="ctacts">
                    <StaffLinkButton userId={r.id} className="btn s m" onDone={(requests) => setData({ requests })} />
                    <button type="button" className="btn s" onClick={() => dismiss(r)}>
                      Put aside
                    </button>
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}
    </Page>
  );
}
