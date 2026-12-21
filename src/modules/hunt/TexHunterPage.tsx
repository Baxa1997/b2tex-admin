"use client";
/**
 * TexHunter for the maker and buyer panels (/maker/hunt, /buyer/hunt):
 * vacancies and CVs from the shared CMS collections, with vacancy and CV
 * pages at /{role}/hunt/{id}. Makers post vacancies (sent to moderation),
 * share them and invite candidates; buyers apply.
 * The prototype's V.hunt + VD.hunt + L.cvac + L.ccv.
 */
import {useMemo} from "react";
import Link from "next/link";
import {Icon, KvCard, ListView, Page, Pill, Tabs, type ListConfig} from "@/ui";
import {sameId, useRoute} from "@/core/route";
import {useCmsItems} from "@/core/store/cms";
import {toast, useTab} from "@/core/store/ui";
import {fd} from "@/lib/format";
import {asCv, asVacancy, type Cv, type Vacancy} from "./data";
import {openPostVacancy} from "./PostVacancyDialog";

const vacTone = (x: Vacancy) => (x.st === "Open" ? "ok" : "nt");
const cvTone = (x: Cv) => (x.st === "Active" ? "ok" : "nt");

/** Initials avatar. */
function Av({name}: {name: string}) {
  return (
    <span className="nav0" data-noi18n>
      {name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)}
    </span>
  );
}

export default function TexHunterPage() {
  const {rest} = useRoute();
  const vacItems = useCmsItems("hunt");
  const cvItems = useCmsItems("cvs");
  const vacancies = useMemo(() => vacItems.map(asVacancy), [vacItems]);
  const cvs = useMemo(() => cvItems.map(asCv), [cvItems]);

  if (rest[0]) {
    const v = vacancies.find((x) => sameId(rest[0], x.id));
    if (v) return <VacancyPage v={v} cvs={cvs} />;
    const cv = cvs.find((x) => sameId(rest[0], x.id));
    if (cv) return <CvPage cv={cv} />;
  }
  return <HuntHome vacancies={vacancies} cvs={cvs} />;
}

function HuntHome({vacancies, cvs}: {vacancies: Vacancy[]; cvs: Cv[]}) {
  const {role} = useRoute();
  const mk = role === "maker";
  const [t, setT] = useTab("hunt", "vac", ["vac", "cv"]);

  const vacCfg = useMemo<ListConfig<Vacancy>>(
    () => ({
      key: "cvac",
      items: vacancies.filter((x) => x.st !== "On moderation"),
      modes: ["table", "board"],
      dateLabel: "Closes",
      date: (x) => x.until,
      start: (x) => x.d0,
      title: (x) => x.t,
      titleText: (x) => x.t,
      sub: (x) => `${x.co} · ${x.city}`,
      status: (x) => <Pill tone={vacTone(x)}>{x.st}</Pill>,
      tone: (x) => (x.st === "Open" ? "ok" : ""),
      group: (x) => x.type,
      cardKv: (x) => [
        ["Salary", x.sal],
        ["Experience", x.exp],
      ],
      cols: [
        {label: "Position", render: (x) => <b>{x.t}</b>, hideInDetail: true},
        {label: "Company", render: (x) => x.co},
        {label: "City", render: (x) => x.city},
        {label: "Employment", render: (x) => x.type},
        {label: "Salary", render: (x) => x.sal},
        {label: "Experience", render: (x) => x.exp},
        {label: "Status", render: (x) => <Pill tone={vacTone(x)}>{x.st}</Pill>},
        {label: "Closes", render: (x) => fd(x.until), className: "num"},
      ],
    }),
    [vacancies],
  );

  const cvCfg = useMemo<ListConfig<Cv>>(
    () => ({
      key: "ccv",
      items: cvs.filter((x) => x.st !== "On moderation" && x.st !== "Hidden"),
      modes: ["table", "board"],
      dateLabel: "Updated",
      date: (x) => x.d,
      title: (x) => x.n,
      titleText: (x) => x.n,
      sub: (x) => `${x.pos} · ${x.city}`,
      status: (x) => <Pill tone={cvTone(x)}>{x.st}</Pill>,
      tone: (x) => (x.st === "Active" ? "ok" : ""),
      group: (x) => x.pos,
      cardKv: (x) => [
        ["Experience", `${x.yrs} years`],
        ["Salary", x.sal],
      ],
      cols: [
        {label: "Candidate", render: (x) => <b>{x.n}</b>, hideInDetail: true},
        {label: "Desired position", render: (x) => x.pos},
        {label: "City", render: (x) => x.city},
        {
          label: "Experience",
          render: (x) => `${x.yrs} years`,
          className: "num",
        },
        {label: "Expected salary", render: (x) => x.sal},
        {
          label: "Skills",
          render: (x) => <span className="sm">{x.skills}</span>,
        },
        {label: "Status", render: (x) => <Pill tone={cvTone(x)}>{x.st}</Pill>},
        {label: "Updated", render: (x) => fd(x.d), className: "num"},
      ],
    }),
    [cvs],
  );

  return (
    <Page
      title="TexHunter"
      sub={
        mk
          ? "Post vacancies for your factory and find workers from the CV base. Vacancies go live after moderation."
          : "Jobs and CVs in Uzbekistan’s textile industry."
      }
      actions={
        mk ? (
          <button className="btn m" type="button" onClick={openPostVacancy}>
            <Icon name="plus" /> Post a vacancy
          </button>
        ) : undefined
      }>
      <Tabs
        value={t}
        onChange={setT}
        tabs={[
          {
            id: "vac",
            label: (
              <>
                Vacancies <span className="mut num">{vacCfg.items.length}</span>
              </>
            ),
          },
          {
            id: "cv",
            label: (
              <>
                CVs <span className="mut num">{cvCfg.items.length}</span>
              </>
            ),
          },
        ]}
      />
      {t === "cv" ? (
        <ListView key="ccv" config={cvCfg} />
      ) : (
        <ListView key="cvac" config={vacCfg} />
      )}
    </Page>
  );
}

function BackToHunt() {
  const {link} = useRoute();
  return (
    <Link className="btn s" href={link("hunt")}>
      <Icon name="arrow" /> TexHunter
    </Link>
  );
}

function VacancyPage({v, cvs}: {v: Vacancy; cvs: Cv[]}) {
  const {role, link} = useRoute();
  const mk = role === "maker";
  const req: [string, string][] = [
    ["Experience on industrial machines", "Mandatory"],
    [
      "Readiness for shift work",
      v.type === "Shift work" ? "Mandatory" : "Preferred",
    ],
    ["Basic Russian or Uzbek", "Mandatory"],
  ];
  const matching = cvs.filter((c) => c.pos.split(" ")[0] === v.t.split(" ")[0]);
  return (
    <Page
      eyebrow="TexHunter · Vacancy"
      title={v.t}
      sub={`${v.co} · ${v.city}`}
      actions={
        <>
          <BackToHunt />
          {v.st === "Open" ? (
            <button
              className="btn m"
              type="button"
              // ucode: POST /v2/items/vacancy_applications (buyer) / notify matching candidates (maker)
              onClick={() =>
                toast(
                  mk
                    ? "Shared with matching candidates"
                    : `Application sent to ${v.co}`,
                )
              }>
              {mk ? "Share with candidates" : "Apply"}
            </button>
          ) : null}
        </>
      }>
      <div className="g g-73" style={{alignItems: "start"}}>
        <div className="g">
          <KvCard
            title="Vacancy"
            rows={[
              ["Company", v.co],
              ["City", v.city],
              ["Employment", v.type],
              ["Salary", v.sal],
              ["Experience", v.exp],
              [
                "Status",
                <Pill key="st" tone={vacTone(v)}>
                  {v.st}
                </Pill>,
              ],
              ["Posted", fd(v.d0)],
              ["Closes", fd(v.until)],
            ]}
          />
          <div className="card">
            <h3 style={{marginBottom: 10}}>Requirements</h3>
            <div className="list">
              {req.map((r) => (
                <div key={r[0]} className="li">
                  <div className="ico">
                    <Icon name="check" />
                  </div>
                  <div className="tx">
                    <b>{r[0]}</b>
                  </div>
                  <span className="pill">{r[1]}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <aside className="g">
          <div className="card">
            <h3 style={{marginBottom: 10}}>Matching CVs</h3>
            <div className="list">
              {matching.length ? (
                matching.map((c) => (
                  <Link key={c.id} className="li" href={link("hunt", c.id)}>
                    <div className="ico">
                      <Av name={c.n} />
                    </div>
                    <div className="tx">
                      <b>{c.n}</b>
                      <span>{`${c.yrs} years · ${c.city}`}</span>
                    </div>
                  </Link>
                ))
              ) : (
                <p className="sm mut">No matching CVs yet.</p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </Page>
  );
}

function CvPage({cv}: {cv: Cv}) {
  const {role} = useRoute();
  const mk = role === "maker";
  return (
    <Page
      eyebrow="TexHunter · CV"
      title={cv.n}
      sub={`${cv.pos} · ${cv.city}`}
      actions={
        <>
          <BackToHunt />
          {mk ? (
            // ucode: POST /v2/items/interview_invitations
            <button
              className="btn m"
              type="button"
              onClick={() => toast(`Invitation sent to ${cv.n}`)}>
              Invite to interview
            </button>
          ) : null}
        </>
      }>
      <div className="g g-73" style={{alignItems: "start"}}>
        <div className="g">
          <KvCard
            title="Candidate"
            rows={[
              ["Desired position", cv.pos],
              ["City", cv.city],
              ["Experience", `${cv.yrs} years`],
              ["Expected salary", cv.sal],
              ["Skills", cv.skills],
              ["Updated", fd(cv.d)],
            ]}
          />
          <div className="card">
            <h3 style={{marginBottom: 10}}>Work experience</h3>
            <div className="li">
              <div className="tx">
                <b>Fergana Valley Garments</b>
                <span>{`${cv.pos} · ${2026 - cv.yrs} – now`}</span>
              </div>
            </div>
          </div>
          <div className="card">
            <h3 style={{marginBottom: 10}}>Education</h3>
            <div className="li">
              <div className="tx">
                <b>Tashkent Institute of Textile and Light Industry</b>
                <span>{`Garment technology · ${2026 - cv.yrs - 1}`}</span>
              </div>
            </div>
          </div>
        </div>
        <aside className="g">
          <div className="note i">
            Contacts open after the candidate accepts your invitation.
          </div>
        </aside>
      </div>
    </Page>
  );
}
