"use client";
/**
 * Tokens (/buyer/tokens, /maker/tokens): the balance of the company's wallet,
 * its history, and the packs with their top-up requests.
 *
 * Data: GET /api/tokens (the ucode tables `token_entry` and `token_topup`).
 * A pack is not paid here: the company asks for it and B2Tex adds the tokens
 * once it has confirmed the payment (no payment provider is connected yet).
 * A manufacturer spends tokens only in the Gold Base, which opens with the
 * audit: until then it gets no packs.
 */
import { useEffect, type ReactNode } from "react";
import { ENTRY_LABEL, TOPUP_STATUS, WELCOME_BONUS, signed, type TokenEntry, type TopUp, type WalletAnswer } from "@/data/tokens";
import { Icon, Loading, Page, Pill } from "@/ui";
import { api, messageOf } from "@/core/api";
import { useRoute } from "@/core/route";
import { useSession } from "@/core/store/session";
import { PackButtons } from "@/core/tokens";
import { GOLD_PRICE } from "@/data/gold";
import { toast } from "@/core/store/ui";
import { refreshWallet, setWallet, useWallet } from "@/core/store/wallet";
import { day } from "@/modules/companies/real";

/** What an entry is about, after its label: a factory's name, a top-up's code, B2Tex's reason. Shown as written. */
export function entryDetail(e: TokenEntry): ReactNode {
  const about = e.kind === "unlock" || e.kind === "contact" ? e.note || e.subject : e.kind === "topup" ? e.subject : e.kind === "adjust" ? e.note : "";
  return about ? (
    <>
      {" · "}
      <bdi data-noi18n>{about}</bdi>
    </>
  ) : null;
}

/** "+10" in green or "−3" in red. */
export const Amount = ({ n }: { n: number }) => (
  <b className="num" data-noi18n style={{ color: n > 0 ? "var(--green)" : "var(--red)" }}>
    {signed(n)}
  </b>
);

export default function TokensPage() {
  const { role } = useRoute();
  const wallet = useWallet((s) => s.wallet);
  const buyer = role === "buyer";
  // A manufacturer buys tokens once it has something to spend them on: the Gold Base, open to audited factories.
  const audited = useSession((s) => s.mst) === "audited";
  const packs = buyer || audited;

  // The Shell loaded the wallet with the page; ask again, in case it changed since.
  useEffect(() => refreshWallet(), []);

  const cancel = async (t: TopUp) => {
    try {
      setWallet((await api<WalletAnswer>("/api/tokens", { body: { action: "cancel", code: t.code } })).wallet);
      toast("Top-up request cancelled");
    } catch (e) {
      toast(messageOf(e));
      refreshWallet();
    }
  };

  return (
    <Page
      live
      title="Tokens"
      sub={
        buyer
          ? `Tokens open the full passports of factories: the company name, contacts and documents. Every company gets ${WELCOME_BONUS} tokens on joining; request a pack to get more.`
          : audited
            ? `Tokens open buyer contacts in the Gold Base: ${GOLD_PRICE} tokens a contact. Every company gets ${WELCOME_BONUS} tokens on joining; request a pack to get more.`
            : "Your company's tokens and their history. Tokens open buyer contacts in the Gold Base, which opens after the B2Tex audit."
      }
    >
      {!wallet ? (
        <Loading />
      ) : (
        <div className="g g-73">
          <div className="g" style={{ alignContent: "start" }}>
            <div className="card">
              <div className="eb">Balance</div>
              <div style={{ font: "700 48px/1.1 var(--font-inter)", color: "var(--gold)", margin: "8px 0" }} className="num">
                {`${wallet.balance} tokens`}
              </div>
              {packs ? (
                <>
                  <div style={{ marginTop: 16 }}>
                    <PackButtons />
                  </div>
                  <p className="sm mut" style={{ marginTop: 12 }}>
                    Choosing a pack sends a request to B2Tex. The tokens are added once B2Tex confirms the payment.
                  </p>
                </>
              ) : null}
            </div>
            {wallet.topUps.length ? (
              <div className="card">
                <h3 style={{ marginBottom: 8 }}>Top-up requests</h3>
                <div className="list">
                  {wallet.topUps.map((t) => (
                    <div key={t.code} className="li">
                      <div className="ico">
                        <Icon name="token" />
                      </div>
                      <div className="tx">
                        <b>
                          {`${t.tokens} tokens`}
                          {" · "}
                          <bdi data-noi18n>{t.price}</bdi>
                        </b>
                        <span>
                          <bdi data-noi18n>{t.code}</bdi>
                          {" · "}
                          {day(t.createdAt)}
                          {t.requestedBy ? " · " : null}
                          {t.requestedBy ? <bdi data-noi18n>{t.requestedBy}</bdi> : null}
                        </span>
                      </div>
                      <Pill tone={TOPUP_STATUS[t.status][1]}>{TOPUP_STATUS[t.status][0]}</Pill>
                      {t.status === "pending" ? (
                        <button type="button" className="btn s" onClick={() => cancel(t)}>
                          Cancel request
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>History</h3>
            {wallet.entries.length ? (
              <div className="list">
                {wallet.entries.map((e) => (
                  <div key={e.id} className="li">
                    <span style={{ width: 44 }}>
                      <Amount n={e.amount} />
                    </span>
                    <div className="tx">
                      <b>
                        {ENTRY_LABEL[e.kind]}
                        {entryDetail(e)}
                      </b>
                      <span>
                        {day(e.at)}
                        {e.by ? " · " : null}
                        {e.by ? <bdi data-noi18n>{e.by}</bdi> : null}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="sm mut">Nothing has happened in this wallet yet.</p>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
