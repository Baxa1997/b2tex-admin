"use client";
/**
 * Extra services: the buyer's service requests (production tour, factory
 * inspection, legal consultation). Moderators move them through the stages.
 *
 * ucode: a `service_requests` table (buyer, factory, service, dates, status).
 */
import { create } from "zustand";
import type { Tone } from "@/data/types";
import seed from "@/data/seed/state.json";
import { dt } from "@/lib/format";

export interface ServiceRequest {
  id: string;
  /** Service name, e.g. "Production tour" */
  k: string;
  /** Factory name as entered (seed data) */
  f: string;
  /** Factory id, when picked from the catalog (the name is then shown with buyer anonymity) */
  fid?: string;
  /** Requested, YYYY-MM-DD */
  d0?: string;
  /** Scheduled / due, YYYY-MM-DD */
  d?: string;
  /** Preferred dates as typed by the buyer */
  dd?: string;
  contact?: string;
  comment?: string;
  st: string;
  c: Tone;
}

export interface NewServiceRequest {
  k: string;
  f: string;
  fid: string;
  dd: string;
  contact: string;
  comment: string;
}

interface ServicesState {
  items: ServiceRequest[];
  order: (r: NewServiceRequest) => ServiceRequest;
  setStatus: (id: string, st: string) => void;
}

export const useServices = create<ServicesState>()((set, get) => ({
  items: seed.svc as unknown as ServiceRequest[],

  order: (r) => {
    const items = get().items;
    let n = 130 + items.length;
    while (items.some((x) => x.id === `SR-${n}`)) n++;
    const x: ServiceRequest = { id: `SR-${n}`, ...r, d0: dt(0), d: dt(21), st: "New", c: "" };
    set((s) => ({ items: [x, ...s.items] })); // ucode: POST /v2/items/service_requests
    return x;
  },

  setStatus: (id, st) =>
    set((s) => ({ items: s.items.map((x) => (x.id === id ? { ...x, st, c: st === "Report ready" ? "ok" : "wa" } : x)) })), // ucode: PUT /v2/items/service_requests/{id}
}));
