"use client";
/** Onboarding tour: highlights sidebar items one by one (maker and buyer panels). */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Role } from "@/data/types";
import { useUi } from "./store/ui";

const TOUR: Partial<Record<Role, [string, string, string][]>> = {
  buyer: [
    ["map", "Production map", "Factories by region. Click a region to zoom in to its cities, then open a factory pin to see its passport."],
    ["manufacturers", "Manufacturers", "Turquoise factories confirmed their capacity, emerald ones passed the B2Tex audit. Unlock a factory with tokens to see its name and contacts."],
    ["tenders", "Tenders", "Publish a brief, collect proposals from verified and audited factories, compare samples and pick a winner. 1% fee on award."],
    ["tracking", "Order tracking", "Follow your order through 11 stages and confirm each one."],
    ["tokens", "Your cabinet", "Profile, token balance and history live here."],
  ],
  maker: [
    ["map", "Production map", "Buyers find you by region and segment. Your passport colour shows how much they can see."],
    ["tenders", "Tenders", "Answer buyer tenders with a commercial proposal. Verified and audited factories only."],
    ["stock", "Stock Place", "Sell overstock with escrow protection."],
    ["profile", "Verification", "Pass verification and the audit to go from grey to emerald."],
    ["tokens", "Tokens", "Your company's token balance and its history."],
  ],
};

export function Tour({ role }: { role: Role }) {
  const step = useUi((s) => s.tour);
  const setTour = useUi((s) => s.setTour);
  const setNavOpen = useUi((s) => s.setNavOpen);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const steps = TOUR[role] || [];
  const cur = step >= 0 && step < steps.length ? steps[step] : null;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setTour(-1);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [setTour]);

  useLayoutEffect(() => {
    if (!cur) {
      if (step !== -1) setTour(-1);
      return;
    }
    if (window.innerWidth <= 900) setNavOpen(true);
    const el = document.querySelector<HTMLElement>(`#side [data-nav="${cur[0]}"]`);
    if (!el) {
      setTour(-1);
      return;
    }
    el.classList.add("hl-el");
    el.scrollIntoView({ block: "nearest" });
    const b = el.getBoundingClientRect();
    const h = box.current?.offsetHeight || 180;
    const wide = window.innerWidth > 900;
    const left = wide ? b.right + 14 : Math.min(b.left + 20, window.innerWidth - 310);
    setPos({ left: Math.max(8, left), top: Math.min(wide ? b.top - 10 : b.bottom + 10, window.innerHeight - h - 10) });
    return () => el.classList.remove("hl-el");
  }, [cur, step, setTour, setNavOpen]);

  if (!cur) return null;
  return (
    <div className="tour" ref={box} style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }}>
      <div className="ct">{`STEP ${step + 1} OF ${steps.length}`}</div>
      <h3 style={{ marginTop: 6 }}>{cur[1]}</h3>
      <p>{cur[2]}</p>
      <div className="acts">
        <button className="btn s" type="button" onClick={() => setTour(-1)}>
          Skip
        </button>
        {step ? (
          <button className="btn s" type="button" onClick={() => setTour(step - 1)}>
            Back
          </button>
        ) : null}
        <button className="btn m s" type="button" onClick={() => setTour(step === steps.length - 1 ? -1 : step + 1)}>
          {step === steps.length - 1 ? "Finish" : "Next"}
        </button>
      </div>
    </div>
  );
}
