"use client";
/**
 * The chat of a request: what the buyer and the factory wrote, and the lines
 * the portal adds itself ("Offer sent"). The page that shows it loads the
 * messages and asks for new ones every few seconds.
 */
import { useEffect, useRef, useState } from "react";
import type { RequestMessage } from "@/data/requests";
import { Icon } from "@/ui";
import { fd } from "@/lib/format";

/** "14:05" for today, otherwise the date. */
function when(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  if (sameDay) return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return fd(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
}

export function Conversation({
  title,
  messages,
  side,
  onSend,
  closed,
}: {
  title: string;
  messages: RequestMessage[];
  /** Whose screen this is. B2Tex staff ("staff") read only. */
  side: "buyer" | "maker" | "staff";
  /** Sends a message. Resolves to "" or to the text of the error. Leave out for a read-only chat. */
  onSend?: (text: string) => Promise<string>;
  /** The request is declined: nothing more is written. */
  closed?: boolean;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [messages.length]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy || !onSend) return;
    setBusy(true);
    setError("");
    const problem = await onSend(t);
    if (problem) setError(problem);
    else setText("");
    setBusy(false);
  };

  return (
    <div className="chat">
      <div className="ch" style={{ marginBottom: 8 }}>
        <h3>{title}</h3>
      </div>
      <div className="msgs" ref={box}>
        {messages.map((m) =>
          m.side === "system" ? (
            // A fixed phrase of the portal: translated like all UI text.
            <div key={m.id} className="msg sys">
              {m.text}
              {" · "}
              {when(m.at)}
            </div>
          ) : (
            <div key={m.id} className={m.side === side ? "msg me" : "msg"}>
              <bdi data-noi18n style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {m.text}
              </bdi>
              <small>
                {side === "staff" ? (m.side === "buyer" ? "Buyer" : "Factory") : null}
                {side === "staff" ? " · " : null}
                <bdi data-noi18n>{m.author}</bdi>
                {" · "}
                {when(m.at)}
              </small>
            </div>
          )
        )}
      </div>
      {onSend && !closed ? (
        <form className="cin" onSubmit={submit}>
          <input className="in" placeholder="Write a message" aria-label="Message" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn m" aria-label="Send" disabled={busy}>
            <Icon name="send" />
          </button>
        </form>
      ) : (
        <p className="sm mut" style={{ paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          {closed ? "The request is closed: no more messages can be sent." : "Only the buyer and the factory write here."}
        </p>
      )}
      {error ? (
        <p className="login-err" role="alert" style={{ marginTop: 8 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
