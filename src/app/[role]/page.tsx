import { redirect } from "next/navigation";
import { defaultView } from "@/core/nav";
import { isRole } from "@/data/types";

export default async function RoleHome({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  redirect(isRole(role) ? `/${role}/${defaultView(role)}` : "/login");
}
