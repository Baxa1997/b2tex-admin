import { notFound } from "next/navigation";
import { isRole } from "@/data/types";
import { ViewOutlet } from "@/core/ViewOutlet";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export default async function ViewPage({ params }: { params: Promise<{ role: string; view: string; rest?: string[] }> }) {
  const { role, view, rest } = await params;
  if (!isRole(role)) notFound();
  return <ViewOutlet role={role} view={view} rest={(rest || []).map(decode)} />;
}
