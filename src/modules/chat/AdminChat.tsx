"use client";
/**
 * Admin chat (/admin/chat): one inbox for conversations from Telegram,
 * WhatsApp and email. Sources on the left, conversations in the middle,
 * messages on the right. /admin/chat/{id} opens a conversation.
 * The prototype's last V.achat + inbox() + chat actions (chsrc, chsend, chatst).
 */
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Icon, Page, Pill } from "@/ui";
import { sameId, useRoute } from "@/core/route";
import { toast } from "@/core/store/ui";
import { cx, dt, pd } from "@/lib/format";
import { SOURCE_KEYS, SRC, useInbox, type InboxMessage, type InboxThread, type SourceFilter, type SourceKey } from "./store";

const last = (c: InboxThread) => c.m[c.m.length - 1];
/** Sort key of a conversation: time of its last message in minutes. */
const ikey = (c: InboxThread) => {
  const l = last(c);
  return l ? l.d * 1440 + Number(l.tm.slice(0, 2)) * 60 + Number(l.tm.slice(3)) : -Infinity;
};
const iday = (d: number) => (d === 0 ? "Today" : d === -1 ? "Yesterday" : pd(dt(d)).toLocaleDateString("en-GB", { day: "numeric", month: "long" }));
const iwhen = (l: InboxMessage) =>
  l.d === 0
    ? l.tm
    : l.d === -1
      ? "Yesterday"
      : l.d > -7
        ? pd(dt(l.d)).toLocaleDateString("en-GB", { weekday: "short" })
        : pd(dt(l.d)).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const initials = (n: string) =>
  n
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

/** Channel icon in its brand colour (static SVG paths from the seed). */
function SourceIcon({ k, className }: { k: SourceKey; className?: string }) {
  return (
    <span className={cx("sico", className)} style={{ "--sc": SRC[k][1] } as CSSProperties}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: SRC[k][2] }}
      />
    </span>
  );
}

function Avatar({ c, big }: { c: InboxThread; big?: boolean }) {
  return (
    <span className={cx("iav", big && "big")} data-noi18n>
      {initials(c.n)}
      <SourceIcon k={c.src} className="bd" />
    </span>
  );
}

export default function AdminChat() {
  const { rest, link } = useRoute();
  const threads = useInbox((s) => s.threads);
  const markRead = useInbox((s) => s.markRead);
  const cur = rest[0] ? threads.find((c) => sameId(rest[0], c.id)) : undefined;
  const unread = cur?.un ?? 0;

  // Opening a conversation marks it as read.
  useEffect(() => {
    if (cur && unread) markRead(cur.id);
  }, [cur, unread, markRead]);

  if (rest[0] && !cur)
    return (
      <Page
        eyebrow={
          <Link className="back" href={link("chat")}>
            ← Chat
          </Link>
        }
        title="Item not found"
        sub="It may have been removed or renamed."
      />
    );

  return (
    <Page bare>
      {cur ? null : (
        <div className="ph" style={{ marginBottom: 16 }}>
          <div>
            <h1>Chat</h1>
          </div>
        </div>
      )}
      <Inbox cur={cur} />
    </Page>
  );
}

function Inbox({ cur }: { cur?: InboxThread }) {
  const { link, push } = useRoute();
  const threads = useInbox((s) => s.threads);
  const src = useInbox((s) => s.src);
  const setSrc = useInbox((s) => s.setSrc);
  const [q, setQ] = useState("");

  const lst = [...threads].sort((a, b) => ikey(b) - ikey(a)).filter((c) => src === "all" || c.src === src);
  const cnt = (k: SourceFilter) => threads.filter((c) => k === "all" || c.src === k);
  const unr = (k: SourceFilter) => cnt(k).reduce((a, c) => a + c.un, 0);
  const sources: [SourceFilter, string, ReactNode][] = [
    [
      "all",
      "All",
      <span key="all" className="sico" style={{ "--sc": "#B9D6CF" } as CSSProperties}>
        <Icon name="inbox" />
      </span>,
    ],
    ...SOURCE_KEYS.map((k) => [k, SRC[k][0], <SourceIcon key={k} k={k} />] as [SourceFilter, string, ReactNode]),
  ];
  const chooseSource = (k: SourceFilter) => {
    setSrc(k);
    if (cur) push(link("chat"));
  };
  const qq = q.trim().toLowerCase();

  return (
    <div className={cx("ibx", cur && "sel")}>
      <aside className="isrc" aria-label="Sources">
        <div className="eb" style={{ padding: "4px 10px 10px" }}>
          Sources
        </div>
        {sources.map(([k, label, ico]) => {
          const n = unr(k);
          return (
            <button key={k} type="button" className={cx("isb", src === k && "on")} onClick={() => chooseSource(k)}>
              {ico}
              <span>{label}</span>
              {n ? <i className="iun">{n}</i> : <i className="sm mut">{cnt(k).length}</i>}
            </button>
          );
        })}
        <button className="isb add" type="button" onClick={() => toast("Connect another channel in Settings · Integrations")}>
          <Icon name="plus" />
          <span>Add source</span>
        </button>
        <Link className="isb set" href={link("settings", "integrations")}>
          <Icon name="settings" />
          <span>Channel settings</span>
        </Link>
      </aside>
      <section className="ilist" aria-label="Conversations">
        <div className="ilh">
          <label className="lsrch">
            <Icon name="search" />
            <input id="chQ" placeholder="Search" aria-label="Search conversations" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <div className="ili">
          {lst.length ? (
            lst.map((c) => {
              const l = last(c);
              const hay = `${c.n} ${c.org} ${l?.t ?? ""}`.toLowerCase();
              return (
                <Link
                  key={c.id}
                  className={cx("iit", cur?.id === c.id && "on")}
                  href={link("chat", c.id)}
                  style={qq && !hay.includes(qq) ? { display: "none" } : undefined}
                >
                  <Avatar c={c} />
                  <span className="iin">
                    <span className="ir1">
                      <b>{c.n}</b>
                      <span className="sm mut">{l ? iwhen(l) : ""}</span>
                    </span>
                    <span className="ir2">
                      <span className="sm mut ell">{l ? (l.me ? "You: " : "") + l.t.replace(/^Subject: [^\n]*\n/, "") : ""}</span>
                      {c.un ? <i className="iun">{c.un}</i> : null}
                    </span>
                    <span className="ir3">
                      {`${c.org} · ${c.role}${c.st !== "Active" ? " · " : ""}`}
                      {c.st !== "Active" ? <Pill tone={c.c}>{c.st}</Pill> : null}
                    </span>
                  </span>
                </Link>
              );
            })
          ) : (
            <p className="mut" style={{ padding: 20 }}>
              No conversations in this source.
            </p>
          )}
        </div>
      </section>
      <section className="ipane" aria-label="Messages">
        {cur ? (
          <Conversation key={cur.id} c={cur} />
        ) : (
          <div className="iempty">
            <Icon name="inbox" />
            <b>Select a conversation</b>
            <p className="mut sm">Messages from Telegram, WhatsApp and email arrive here in one inbox.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function Conversation({ c }: { c: InboxThread }) {
  const { link } = useRoute();
  const send = useInbox((s) => s.send);
  const setStatus = useInbox((s) => s.setStatus);
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const channel = SRC[c.src][0];

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [c.m.length]);

  const submit = () => {
    const v = text.trim();
    if (!v) {
      input.current?.focus();
      return;
    }
    send(c.id, v);
    setText("");
    input.current?.focus();
    toast(`Sent via ${channel}`);
  };

  const status = (st: string) => {
    setStatus(c.id, st);
    toast(`Chat ${st.toLowerCase()}`);
  };

  let lastD: number | null = null;
  const msgs = c.m.map((x, i) => {
    const sep =
      x.d !== lastD ? (
        <div className="isep">
          <span>{iday(x.d)}</span>
        </div>
      ) : null;
    lastD = x.d;
    const lines = x.t.split("\n");
    const subj = c.src === "em" && lines[0].startsWith("Subject:") ? <b className="isub">{lines.shift()!.slice(9)}</b> : null;
    return (
      <Fragment key={i}>
        {sep}
        <div className={cx("imsg", x.me && "out")}>
          <div className="ibub">
            {subj}
            {lines.map((ln, j) => (
              <Fragment key={j}>
                {j ? <br /> : null}
                {ln}
              </Fragment>
            ))}
            <span className="itm">{x.tm + (x.me ? " ✓✓" : "")}</span>
          </div>
        </div>
      </Fragment>
    );
  });

  return (
    <>
      <header className="iph">
        <Link className="btn s iback" href={link("chat")} aria-label="Back to conversations">
          ‹
        </Link>
        <Avatar c={c} big />
        <div style={{ minWidth: 0 }}>
          <b>{c.n}</b>
          <div className="sm mut ell">
            <span data-noi18n>{c.h}</span>
            {` · ${c.org} · ${channel}`}
          </div>
        </div>
        <div className="ipa">
          <Pill tone={c.c}>{c.st}</Pill>
          <button className="btn s" type="button" onClick={() => status("Flagged")}>
            Flag
          </button>
          <button className="btn s r" type="button" onClick={() => status(c.st === "Closed" ? "Active" : "Closed")}>
            {c.st === "Closed" ? "Reopen" : "Close"}
          </button>
        </div>
      </header>
      <div className="imsgs" id="iMsgs" ref={box}>
        {msgs}
      </div>
      <div className="icomp">
        <button className="btn s ghost" type="button" aria-label="Attach file" onClick={() => toast("Attachments are not available in the preview")}>
          <svg className="i" viewBox="0 0 24 24">
            <path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7L10.2 17a1.7 1.7 0 0 1-2.4-2.4L15.5 7" />
          </svg>
        </button>
        <textarea
          id="chIn"
          ref={input}
          rows={1}
          placeholder={`Message via ${channel}`}
          aria-label="Message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button className="btn m s" type="button" aria-label="Send" onClick={submit}>
          <Icon name="send" />
        </button>
      </div>
    </>
  );
}
