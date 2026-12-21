"use client";
/**
 * Tokens in the screens: the balance, and asking B2Tex for a pack.
 *
 * Nothing is spent here. The server takes the tokens as part of the action
 * that costs them (opening a factory's passport, POST /api/factories/{code}).
 * When it answers "not_enough_tokens", the screen calls notEnough(error) and
 * the buyer can ask for a pack on the spot.
 */
import { useState } from "react";
import { TOKEN_PACKS, type WalletAnswer } from "@/data/tokens";
import { ModalFrame } from "@/ui/Modal";
import { ApiError, api, messageOf } from "./api";
import { closeModal, openModal, toast } from "./store/ui";
import { setWallet, useWallet } from "./store/wallet";

/** The company's balance; null until it has loaded. */
export const useBalance = () => useWallet((s) => s.wallet?.balance ?? null);

/** Asks B2Tex for a pack. Resolves to "" or the text of what went wrong. */
export async function requestPack(tokens: number): Promise<string> {
  try {
    setWallet((await api<WalletAnswer>("/api/tokens", { body: { action: "topup", tokens } })).wallet);
    toast("Top-up requested · the tokens are added once B2Tex confirms the payment");
    return "";
  } catch (e) {
    return messageOf(e);
  }
}

/** The packs as buttons. `onDone` runs after a request went through. */
export function PackButtons({ onDone }: { onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const ask = async (tokens: number) => {
    if (busy) return;
    setBusy(true);
    const problem = await requestPack(tokens);
    setBusy(false);
    if (problem) toast(problem);
    else onDone?.();
  };
  return (
    <div className="g g3">
      {TOKEN_PACKS.map((p) => (
        <button key={p.tokens} type="button" className="card" disabled={busy} style={{ background: "var(--deep)", cursor: "pointer", textAlign: "left" }} onClick={() => ask(p.tokens)}>
          <div className="eb">{p.tokens === 30 ? "Popular" : "Pack"}</div>
          <div style={{ font: "700 24px var(--font-inter)", margin: "6px 0" }}>{`${p.tokens} tokens`}</div>
          <div className="mut" data-noi18n>
            {p.price}
          </div>
        </button>
      ))}
    </div>
  );
}

function NotEnough({ need, balance }: { need: number; balance: number }) {
  return (
    <ModalFrame title="Not enough tokens">
      <p className="mut" style={{ marginBottom: 14 }}>{`This costs ${need} tokens and your company has ${balance}. Request a pack: the tokens are added once B2Tex confirms the payment.`}</p>
      <PackButtons onDone={closeModal} />
    </ModalFrame>
  );
}

/**
 * Call with the error of a paid action. Opens the "Not enough tokens" dialog
 * and returns true when that is what the server answered.
 */
export function notEnough(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.code !== "not_enough_tokens") return false;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  openModal(<NotEnough need={n(e.info.price)} balance={n(e.info.balance)} />);
  return true;
}
