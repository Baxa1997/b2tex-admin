"use client";
/** Admin → Logistics (the prototype's V.alogi): logistics companies, CMS "logi". */
import { useRoute } from "@/core/route";
import { Page } from "@/ui";
import { CmsList, CmsNewButton } from "./CmsList";
import { CmsDetail } from "./CmsRecordPage";

export default function AdminLogistics() {
  const { rest } = useRoute();
  if (rest[0]) return <CmsDetail keys={["logi"]} id={rest[0]} />;
  return (
    <Page
      title="Logistics"
      actions={<CmsNewButton cmsKey="logi" />}
    >
      <CmsList cmsKey="logi" />
    </Page>
  );
}
