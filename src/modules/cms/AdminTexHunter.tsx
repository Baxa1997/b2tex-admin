"use client";
/** Admin → TexHunter (the prototype's V.ahunt): tabs Vacancies (CMS "hunt") and CVs (CMS "cvs"). */
import {useCms} from "@/core/store/cms";
import {useTab} from "@/core/store/ui";
import {useRoute} from "@/core/route";
import {Page, Tabs} from "@/ui";
import {CmsList, CmsNewButton} from "./CmsList";
import {CmsDetail} from "./CmsRecordPage";

export default function AdminTexHunter() {
  const {rest} = useRoute();
  if (rest[0]) return <CmsDetail keys={["hunt", "cvs"]} id={rest[0]} />;
  return <TexHunterLists />;
}

function TexHunterLists() {
  const [t, setT] = useTab("ahunt", "vac", ["vac", "cv"]);
  const nVac = useCms((s) => s.items.hunt.length);
  const nCv = useCms((s) => s.items.cvs.length);
  return (
    <Page
      title="TexHunter"
      actions={<CmsNewButton cmsKey={t === "vac" ? "hunt" : "cvs"} />}>
      <Tabs
        value={t}
        onChange={setT}
        tabs={[
          {id: "vac", label: `Vacancies (${nVac})`},
          {id: "cv", label: `CVs (${nCv})`},
        ]}
      />
      {t === "vac" ? (
        <CmsList key="hunt" cmsKey="hunt" noHead />
      ) : (
        <CmsList key="cvs" cmsKey="cvs" noHead />
      )}
    </Page>
  );
}
