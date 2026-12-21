"use client";
/** Toast host, rendered once by the shell. Show messages with toast("...") from core/store/ui. */
import { useEffect, useState } from "react";
import { useUi } from "@/core/store/ui";

export function ToastHost() {
  const msg = useUi((s) => s.toastMsg);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!msg) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div className={show ? "toast show" : "toast"} role="status">
      {msg?.text}
    </div>
  );
}
