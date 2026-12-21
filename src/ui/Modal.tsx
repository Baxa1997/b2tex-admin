"use client";
/**
 * Modal dialog.
 *   openModal(<MyDialog />)            // from anywhere (see core/store/ui)
 *   function MyDialog() {
 *     const [v, setV] = useState("");
 *     return (
 *       <ModalFrame title="Add certificate" footer={<button className="btn m" onClick={save}>Save</button>}>
 *         <Field label="Number"><input className="in" value={v} onChange={e => setV(e.target.value)} /></Field>
 *       </ModalFrame>
 *     );
 *   }
 * openModal(node, { wide: true }) for the wide variant; { className } adds a class to the dialog box.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { useUi, closeModal } from "@/core/store/ui";
import { Icon } from "./basics";

export function ModalFrame({ title, footer, children }: { title: ReactNode; footer?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <div className="mh">
        <h2>{title}</h2>
        <button className="ib" type="button" aria-label="Close" onClick={closeModal}>
          <Icon name="x" />
        </button>
      </div>
      {children}
      <div className="mf">{footer}</div>
    </>
  );
}

/** Rendered once by the shell. */
export function ModalHost() {
  const modal = useUi((s) => s.modal);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!modal) return;
    const f = ref.current?.querySelector<HTMLElement>("input,select,textarea,button.btn");
    f?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeModal();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modal]);

  return (
    <div className={modal ? "ov show" : "ov"} onClick={(e) => e.target === e.currentTarget && closeModal()}>
      <div ref={ref} className={["md", modal?.wide && "wide", modal?.className].filter(Boolean).join(" ")} role="dialog" aria-modal="true">
        {modal?.node}
      </div>
    </div>
  );
}
