"use client";
/**
 * Chat thread (the prototype's `chat(key, title)`): messages + input.
 *   <Chat thread="req-1" title="Chat with the buyer" />
 * Messages from the current side are aligned right ("me").
 */
import { useEffect, useRef, useState } from "react";
import { useChats } from "@/core/store/chats";
import type { Role } from "@/data/types";
import { Icon } from "./basics";

const EMPTY: never[] = [];

export function Chat({ thread, title, role }: { thread: string; title: string; role: Role }) {
  const msgs = useChats((s) => s.threads[thread] ?? EMPTY);
  const send = useChats((s) => s.send);
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [msgs.length]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    send(thread, { s: role === "buyer" ? "b" : "m", t });
    setText("");
  };

  const author = (s: string) => (s === "b" ? "Buyer" : role === "admin" ? "Moderator" : "Manufacturer");

  return (
    <div className="chat">
      <div className="ch" style={{ marginBottom: 8 }}>
        <h3>{title}</h3>
      </div>
      <div className="msgs" ref={box}>
        {msgs.map((m, i) =>
          m.s === "sys" ? (
            <div key={i} className="msg sys">
              {m.t}
            </div>
          ) : (
            <div key={i} className={(m.s === "b") === (role === "buyer") ? "msg me" : "msg"}>
              {m.t}
              <small>{author(m.s)}</small>
            </div>
          )
        )}
      </div>
      <form className="cin" onSubmit={submit}>
        <input className="in" placeholder="Write a message" aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn m" aria-label="Send">
          <Icon name="send" />
        </button>
      </form>
    </div>
  );
}
