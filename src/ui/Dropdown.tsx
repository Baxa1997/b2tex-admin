"use client";
/**
 * Dropdown: a button that opens a list of options.
 *
 * A native <select> is as wide as its longest option and draws its own arrow,
 * so it cannot be laid out as a compact control. This one is used for the
 * filter pills of lists and for the language choice; forms keep the native
 * <select className="in">.
 *
 *   <Dropdown label="Status" value={v} options={[{ value: "", label: "All" }, ...]} onChange={setV} />
 *
 * Variants: "pill" (filters; `label` sits before the value), "field" (looks
 * like an input, full width) and "ghost" (borderless, for footers).
 * The list opens below the button and turns upwards or aligns right by itself
 * when it would not fit on the screen. Keys: arrows, Home, End, Enter, Escape.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/lib/format";

export interface DropdownOption {
  value: string;
  label: ReactNode;
  /** Small text on the right of the option (a code, a count). */
  hint?: ReactNode;
  /** A value a person typed: it is never translated. */
  typed?: boolean;
}

export function Dropdown({
  value,
  options,
  onChange,
  label,
  name,
  variant = "pill",
  align,
  active,
  icon,
  className,
}: {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  /** Shown before the value (filter pills). */
  label?: ReactNode;
  /** What the control chooses, for screen readers, when there is no `label`. */
  name?: string;
  variant?: "pill" | "field" | "ghost";
  /** "right" keeps the list under the button's right edge. */
  align?: "right";
  /** Marks the control as holding a choice (a filter that is set). */
  active?: boolean;
  icon?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ up: false, right: false });
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);

  // Where the list fits, then focus on the chosen option.
  useLayoutEffect(() => {
    if (!open || !button.current || !list.current) return;
    const b = button.current.getBoundingClientRect();
    const m = list.current.getBoundingClientRect();
    setPlace({
      up: b.bottom + m.height + 12 > window.innerHeight && b.top > m.height + 12,
      right: align === "right" || (b.left + m.width + 8 > window.innerWidth && b.right - m.width > 8),
    });
    const chosen = list.current.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.current.querySelector<HTMLElement>("[role=option]");
    chosen?.focus({ preventScroll: true });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const pick = (v: string) => {
    close(true);
    if (v !== value) onChange(v);
  };

  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
    }
  };

  const onListKey = (e: KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Escape") close(true);
    else if (e.key === "Tab") return close(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className={cx("dw", "dw-" + variant, open && "open", active && "on", className)} ref={box}>
      <button ref={button} type="button" className="dwb" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)} onKeyDown={onButtonKey}>
        {icon}
        {label ? <span className="dwl">{label}</span> : name ? <span className="vh">{name}</span> : null}
        <b className="dwv" data-noi18n={current?.typed ? "" : undefined}>
          {current?.label ?? value}
        </b>
        <svg className="dwc" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <div ref={list} id={id} className={cx("dwm", place.up && "dwm-up", place.right && "dwm-r")} role="listbox" onKeyDown={onListKey}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={cx("dwo", o.value === value && "on")} onClick={() => pick(o.value)}>
              <span data-noi18n={o.typed ? "" : undefined}>{o.label}</span>
              {o.hint ? (
                <small data-noi18n>{o.hint}</small>
              ) : o.value === value ? (
                <svg className="dwk" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m5 12 5 5 9-10" />
                </svg>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
