"use client";
/** Admin → Requests (/admin/requests): every request, read-only. See RequestsScreen. */
import { RequestsScreen } from "./RequestsScreen";

export default function AdminRequests() {
  return <RequestsScreen mode="admin" />;
}
