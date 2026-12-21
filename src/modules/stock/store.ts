"use client";
/**
 * Stock Place state: the maker's stock cards and the escrow deals shared by
 * the maker ("Incoming purchase requests") and the buyer ("My Stock Place orders").
 *
 * ucode: tables `stock_cards` and `escrow_deals`; stage changes and document
 * uploads become server actions.
 */
import { create } from "zustand";
import type { Tone } from "@/data/types";
import seed from "@/data/seed/state.json";
import ESC_SEED from "@/data/seed/ESC.json";
import SHOW_SEED from "@/data/seed/SHOW.json";
import { dt } from "@/lib/format";
import type { EscrowDeal, Showroom, StockCard, StockStatus } from "./types";

/** Escrow stages, in order. */
export const ESC = ESC_SEED as string[];
export const escTone = (st: number): Tone => (st >= 3 ? "ok" : "wa");

/** Showroom shelf for buyers. */
export const SHOW = SHOW_SEED as unknown as Showroom;

export const STOCK_GROUPS: StockStatus[] = ["Photos on moderation", "Published", "Unpublished"];
const STOCK_TONE: Record<StockStatus, Tone> = { "Photos on moderation": "wa", Published: "ok", Unpublished: "nt" };

/** Signed-in buyer company (the prototype's buyer profile). */
export const BUYER_COMPANY = "Novatex Sp. z o.o.";

export interface NewStockCard {
  n: string;
  qty: string;
  unit: string;
  price: string;
  moq: string;
  cat: string;
}

export interface NewPurchase {
  item: string;
  f: string;
  amt: number;
  qty: number;
  addr: string;
}

interface StockState {
  cards: StockCard[];
  deals: EscrowDeal[];
  addCard: (c: NewStockCard) => StockCard;
  setCardStatus: (id: string, st: StockStatus) => void;
  unpublish: (id: string) => void;
  requestPurchase: (r: NewPurchase) => EscrowDeal;
  setDealStage: (id: string, st: number) => void;
  /** Factory uploaded the shipping documents (stage 1 -> 2). */
  ship: (id: string) => void;
  /** Buyer uploaded the acceptance act and photos (stage 2 -> 3). */
  confirmReceipt: (id: string) => void;
}

/** Next number of an id series like ST-301, never below `base`. */
const nextNum = (ids: string[], base: number) => Math.max(base, ...ids.map((i) => Number(i.split("-").pop()) || 0)) + 1;

export const useStock = create<StockState>()((set, get) => ({
  cards: seed.stock as unknown as StockCard[],
  // The prototype lists the first two deals as the buyer's own orders.
  deals: (seed.escrow as EscrowDeal[]).map((x, i) => ({ ...x, own: i < 2 })),

  addCard: ({ n, qty, unit, price, moq, cat }) => {
    const card: StockCard = {
      id: `ST-${nextNum(get().cards.map((x) => x.id), 300)}`,
      d: dt(0),
      cat,
      views: 0,
      n,
      q: `${qty || "0"} ${unit}`,
      p: `$${price || "0"} / ${unit}`,
      moq: `${moq || "—"} ${unit}`,
      st: "Photos on moderation",
      c: "wa",
    };
    set((s) => ({ cards: [card, ...s.cards] })); // ucode: POST /v2/items/stock_cards (photos go to moderation)
    return card;
  },

  setCardStatus: (id, st) =>
    set((s) => ({ cards: s.cards.map((x) => (x.id === id ? { ...x, st, c: STOCK_TONE[st] } : x)) })), // ucode: PUT /v2/items/stock_cards/{id}

  unpublish: (id) => get().setCardStatus(id, "Unpublished"),

  requestPurchase: ({ item, f, amt, qty, addr }) => {
    const id = `SP-${nextNum(get().deals.map((x) => x.id), 5500)}`;
    const deal: EscrowDeal = { id, item, f, b: BUYER_COMPANY, amt, st: 0, d0: dt(0), d: dt(14), own: true, chat: `stock-${id}`, qty, addr };
    set((s) => ({ deals: [deal, ...s.deals] })); // ucode: POST /v2/items/escrow_deals
    return deal;
  },

  setDealStage: (id, st) => set((s) => ({ deals: s.deals.map((x) => (x.id === id ? { ...x, st } : x)) })), // ucode: PUT /v2/items/escrow_deals/{id}

  ship: (id) => get().setDealStage(id, 2), // ucode: POST /v2/items/escrow_documents (shipping docs), then stage 2

  confirmReceipt: (id) => get().setDealStage(id, 3), // ucode: POST /v2/items/escrow_documents (acceptance act + photos), then stage 3
}));
