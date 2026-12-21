"use client";
/**
 * Admin → Manufacturers (/admin/manufacturers, /admin/manufacturers/{code}):
 * every factory on B2Tex (Kanban by status by default) and its card: the
 * passport in its sections, the edits waiting for moderation, photos and
 * documents to check, the audit standard, verification requests and users.
 *
 * Data: /api/admin/manufacturers (ucode table `organisation` and what links to it).
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ADMIN_STATUSES, changeCount, type Manufacturer, type ManufacturerDetails, type VerificationRequest } from "@/data/backend";
import { SECTIONS, type SectionKey } from "@/data/passport";
import { TIER } from "@/data/reference";
import { api, messageOf, useApi } from "@/core/api";
import { navLabel } from "@/core/nav";
import { useRoute } from "@/core/route";
import { initials } from "@/core/store/auth";
import { openModal, toast } from "@/core/store/ui";
import { ListView, LoadError, Loading, Page, Pill, RecordPage, SimpleTable, StatusSelect, TableCard, TierBadge, type ListConfig } from "@/ui";
import { fmt } from "@/lib/format";
import { ratingText, type CheckValue } from "./AuditTables";
import { PASSPORT_GROUPS, passportTabs } from "./PassportTabs";
import { SectionDiff } from "./SectionTable";
import { StaffLinkButton } from "@/modules/team/links";
import { ADMIN_STATUS_TONE, ChangeTable, CommentDialog, REQUEST_STATUS, askName, day, directionName, regionAfterCity, regionName, tierOf, typed } from "./real";

type List = { manufacturers: Manufacturer[] };
type User = ManufacturerDetails["users"][number];

const statusPill = (x: Manufacturer) => <Pill tone={ADMIN_STATUS_TONE[x.adminStatus]}>{x.adminStatus}</Pill>;

export default function AdminManufacturers() {
  const { rest } = useRoute();
  const { data, error, reload } = useApi<List>("/api/admin/manufacturers");
  const items = data?.manufacturers;
  const config = useMemo<ListConfig<Manufacturer>>(
    () => ({
      key: "amakers",
      items: items ?? [],
      id: (x) => x.code || x.id,
      title: (x) => <bdi data-noi18n>{x.name}</bdi>,
      titleText: (x) => x.name,
      titleTyped: true,
      sub: (x) => [directionName(x), regionName(x)].filter(Boolean).join(" · "),
      status: statusPill,
      tone: (x) => ADMIN_STATUS_TONE[x.adminStatus],
      group: (x) => x.adminStatus,
      groups: [...ADMIN_STATUSES],
      defaultMode: "board",
      date: (x) => x.createdAt.slice(0, 10),
      dateLabel: "Joined",
      cardKv: (x) => [
        ["Passport", <TierBadge key="t" tier={tierOf(x)} />],
        ["Capacity", x.capacity ? <bdi key="c" data-noi18n>{x.capacity}</bdi> : "—"],
      ],
      cols: [
        {
          label: "Manufacturer",
          typed: true,
          hideInDetail: true,
          text: (x) => `${x.name} ${x.code}`,
          render: (x) => (
            <>
              <b data-noi18n>{x.name}</b>
              <div className="sm mut" data-noi18n>
                {x.code}
              </div>
            </>
          ),
        },
        { label: "Direction", render: (x) => directionName(x) || "—" },
        { label: "Region", render: (x) => regionName(x) || "—" },
        { label: "Passport", render: (x) => <TierBadge tier={tierOf(x)} />, text: (x) => TIER[tierOf(x)][0] },
        { label: "Capacity", typed: true, render: (x) => (x.capacity ? <bdi data-noi18n>{x.capacity}</bdi> : "—"), text: (x) => x.capacity },
        { label: "Employees", render: (x) => (x.employees != null ? fmt(x.employees) : "—"), className: "r num" },
        { label: "Status", render: statusPill, text: (x) => x.adminStatus },
      ],
    }),
    [items]
  );

  if (rest[0]) return <ManufacturerPage key={rest[0]} code={rest[0]} list={items ?? []} onChanged={reload} />;
  return (
    <Page
      live
      title="Manufacturers"
      sub="All factories on B2Tex, by status. Open a card for the passport, the edits waiting for moderation, verification requests and users."
    >
      {items ? <ListView config={config} /> : error ? <LoadError error={error} reload={reload} /> : <Loading kind="list" />}
    </Page>
  );
}

function ManufacturerPage({ code, list, onChanged }: { code: string; list: Manufacturer[]; onChanged: () => void }) {
  const { role, view, link } = useRoute();
  const path = `/api/admin/manufacturers/${encodeURIComponent(code)}`;
  const { data, error, reload, setData } = useApi<ManufacturerDetails>(path);
  const [busy, setBusy] = useState(false);
  const back = link("manufacturers");
  const backLabel = navLabel(role, view);

  if (!data)
    return (
      <Page
        eyebrow={
          <Link className="back" href={back}>
            {`← ${backLabel}`}
          </Link>
        }
        title="Manufacturer"
        live
      >
        {error ? <LoadError error={error} reload={reload} /> : <Loading />}
      </Page>
    );

  const { company: c, change, requests, users } = data;
  const i = list.findIndex((x) => x.id === c.id);
  const pager = i > -1 ? { prev: list[i - 1] ? link("manufacturers", list[i - 1].code) : undefined, next: list[i + 1] ? link("manufacturers", list[i + 1].code) : undefined, index: i, total: list.length } : undefined;

  /** Runs a moderator action; the answer is the card's new state. Resolves to "" or the error text. */
  const post = async (body: Record<string, unknown>) => {
    try {
      setData(await api<ManufacturerDetails>(path, { body }));
      onChanged();
      return "";
    } catch (e) {
      return messageOf(e);
    }
  };
  const act = async (body: Record<string, unknown>, done: string) => {
    if (busy) return;
    setBusy(true);
    toast((await post(body)) || done);
    setBusy(false);
  };
  const check: CheckValue = (input) => post({ action: "audit-value", ...input });

  const status = (
    <StatusSelect value={c.adminStatus} options={[...ADMIN_STATUSES]} onChange={(v) => v !== c.adminStatus && void act({ action: "status", status: v }, `${c.name} · ${v}`)} />
  );

  const moderation = change ? (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="ch">
        <div>
          <h3>
            Passport changes waiting for moderation · <span className="num">{changeCount(change)}</span>
          </h3>
          <p className="sm mut" style={{ marginTop: 4 }}>
            {`Sent ${day(change.sentAt)} by `}
            <bdi data-noi18n>{change.submittedBy || "the factory"}</bdi>
          </p>
        </div>
        <div className="acts">
          <button
            type="button"
            className="btn s"
            disabled={busy}
            onClick={() =>
              openModal(<CommentDialog title="Return the changes" label="What the factory must fix" action="Return" onSubmit={(comment) => act({ action: "return-changes", comment }, "Returned to the factory with a comment")} />)
            }
          >
            Return
          </button>
          <button type="button" className="btn m s" disabled={busy} onClick={() => act({ action: "approve-changes" }, "Approved. The passport is updated.")}>
            Approve and publish
          </button>
        </div>
      </div>
      {Object.keys(change.changes).length ? <ChangeTable company={c} changes={change.changes} /> : null}
      {(Object.keys(change.sections) as SectionKey[]).map((k) => (
        <SectionDiff key={k} def={SECTIONS[k]} published={data.sections[k]} proposed={change.sections[k] ?? []} />
      ))}
    </div>
  ) : null;

  const place = [c.city, regionAfterCity(c)].filter(Boolean).join(", ");
  const waiting = data.files.filter((f) => f.status === "pending").length;
  return (
    <RecordPage
      live
      tabKey="amaker"
      back={back}
      backLabel={backLabel}
      pager={pager}
      avatar={<bdi data-noi18n>{initials(c.name)}</bdi>}
      eyebrow={c.code ? `Manufacturer card · ${c.code}` : "Manufacturer card"}
      title={<bdi data-noi18n>{c.name}</bdi>}
      badges={
        <>
          <TierBadge tier={tierOf(c)} /> {waiting ? <Pill tone="wa">{waiting === 1 ? "1 file to check" : `${waiting} files to check`}</Pill> : null}
        </>
      }
      meta={[
        ...(directionName(c) ? ([["factory", directionName(c)]] as [string, ReactNode][]) : []),
        ...(place ? ([["map", <bdi key="p" data-noi18n>{place}</bdi>]] as [string, ReactNode][]) : []),
        ...(c.foundedYear ? ([["event", `Founded ${c.foundedYear}`]] as [string, ReactNode][]) : []),
        ["cal", `Joined ${day(c.createdAt)}`],
      ]}
      stats={[
        ["Capacity", typed(c.capacity)],
        ["Min. order", typed(c.moq)],
        ["Lead time", typed(c.leadTime)],
        ["Employees", c.employees != null ? fmt(c.employees) : "—"],
        ["Trust rating", ratingText(data.audit)],
        ["Users", users.length],
      ]}
      actions={status}
      afterHead={moderation}
      groups={[...PASSPORT_GROUPS, ["Moderation", ["verification", "users"]]]}
      tabs={[
        ...passportTabs(data, { mode: "admin", org: c.id, onCheck: check, onGrade: (letter, grade) => void act({ action: "ieca-grade", module: letter, grade }, `Module ${letter} graded`), onFilesChanged: reload }),
        { id: "verification", label: "Verification", count: requests.length || undefined, content: <RequestsCard requests={requests} href={(r) => link("audit", r.code)} /> },
        { id: "users", label: "Users", count: users.length || undefined, content: <UsersCard users={users} /> },
      ]}
    />
  );
}

function RequestsCard({ requests, href }: { requests: VerificationRequest[]; href: (r: VerificationRequest) => string }) {
  return (
    <TableCard title="Verification requests">
      <SimpleTable<VerificationRequest>
        rows={requests}
        empty="No verification requests yet"
        cols={[
          {
            label: "Request",
            render: (r) => (
              <Link href={href(r)}>
                <b>{r.code}</b>
              </Link>
            ),
          },
          { label: "Asks for", render: (r) => askName(r) },
          { label: "Submitted", render: (r) => day(r.createdAt) },
          { label: "Status", render: (r) => <Pill tone={REQUEST_STATUS[r.status][1]}>{REQUEST_STATUS[r.status][0]}</Pill> },
          { label: "Comment", render: (r) => (r.decisionComment ? <bdi data-noi18n>{r.decisionComment}</bdi> : "—") },
        ]}
      />
    </TableCard>
  );
}

function UsersCard({ users }: { users: User[] }) {
  return (
    <TableCard>
      <SimpleTable<User>
        rows={users}
        empty="No users yet"
        cols={[
          {
            label: "User",
            render: (u) => (
              <>
                <b data-noi18n>{u.name || "—"}</b>
                <div className="sm mut" data-noi18n>
                  {u.email}
                </div>
              </>
            ),
          },
          { label: "Position", render: (u) => (u.position ? <bdi data-noi18n>{u.position}</bdi> : "—") },
          { label: "Role", render: (u) => (u.manager ? "Administrator" : "Member") },
          { label: "", className: "r", render: (u) => <StaffLinkButton userId={u.id} /> },
        ]}
      />
    </TableCard>
  );
}
