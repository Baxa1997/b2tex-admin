"use client";
/**
 * Page frame: header (eyebrow, title, subtitle, actions), content and footer.
 *   <Page eyebrow="Sales" title="Tenders" sub="..." actions={<button className="btn m">New</button>}>
 *     ...content
 *   </Page>
 * `bare` skips the header (content renders its own); `full` makes the main
 * area full width (maps). `live` marks a screen whose data comes from the
 * backend, so the footer does not call it sample data.
 */
import { useLayoutEffect, type ReactNode } from "react";

export function Page({
  eyebrow,
  title,
  sub,
  actions,
  bare,
  full,
  live,
  children,
}: {
  eyebrow?: ReactNode;
  title?: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  bare?: boolean;
  full?: boolean;
  live?: boolean;
  children?: ReactNode;
}) {
  useLayoutEffect(() => {
    const main = document.getElementById("main");
    main?.classList.toggle("full", !!full);
    return () => main?.classList.remove("full");
  }, [full]);

  return (
    <>
      {!bare && (
        <div className="ph">
          <div>
            {eyebrow ? <div className="eb">{eyebrow}</div> : null}
            <h1>{title}</h1>
            {sub ? <p className="mut">{sub}</p> : null}
          </div>
          {actions ? <div className="acts">{actions}</div> : null}
        </div>
      )}
      {children}
      <div className="foot">
        <span>{live ? "B2Tex portal" : "B2Tex portal prototype · sample data for preview"}</span>
        <span>Ticker prices are illustrative, not live quotes</span>
      </div>
    </>
  );
}
