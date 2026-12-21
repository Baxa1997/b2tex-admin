import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { isRole } from "@/data/types";
import { Shell } from "@/core/Shell";

export default async function RoleLayout({ children, params }: { children: ReactNode; params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  return <Shell role={role}>{children}</Shell>;
}
