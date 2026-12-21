"use client";
/**
 * Translates rendered text in place (text nodes and the placeholder, title,
 * aria-label and data-l attributes), like the prototype's runtime. React keeps
 * rendering English; this component rewrites the DOM text to the chosen
 * language and re-applies on every DOM change.
 *
 * Opt out with data-noi18n on any element (user names, logins, codes).
 * Only nodeValue/attributes are changed, never nodes, so React stays in sync.
 */
import { useEffect } from "react";
import { createTranslator, orig } from "./translate";
import { useLang } from "./lang";

const ATTR = ["placeholder", "title", "aria-label", "data-l"];
const SELECTOR = "[" + ATTR.join("],[") + "]";

export default function DomTranslator() {
  const lang = useLang((s) => s.lang);
  const ready = useLang((s) => s.ready);
  const init = useLang((s) => s.init);

  useEffect(() => {
    if (!ready) init();
  }, [ready, init]);

  useEffect(() => {
    if (!ready) return;
    const tx = createTranslator(lang);
    const srcText = new WeakMap<Node, string>(); // English source of a text node
    const lastText = new WeakMap<Node, string>(); // value we last wrote
    const srcAttr = new WeakMap<Element, Record<string, string>>();
    const lastAttr = new WeakMap<Element, Record<string, string>>();

    const skip = (p: Element | null) => !p || !!p.closest("script,style,textarea,svg text.no,[data-noi18n]");

    const one = (n: Node) => {
      if (skip(n.parentElement)) return;
      const v = n.nodeValue || "";
      const k = v.trim().replace(/\s+/g, " ");
      if (!k) return;
      if (lastText.get(n) !== v) srcText.set(n, orig(k));
      const t = tx(srcText.get(n)!);
      const m = v.match(/^(\s*)[\s\S]*?(\s*)$/)!;
      const nv = t === k ? v : m[1] + t + m[2];
      lastText.set(n, nv);
      if (nv !== v) n.nodeValue = nv;
    };

    const attrs = (el: Element) => {
      if (el.closest("[data-noi18n]")) return;
      const src = srcAttr.get(el) || {};
      const last = lastAttr.get(el) || {};
      for (const a of ATTR) {
        if (!el.hasAttribute(a)) continue;
        const v = el.getAttribute(a) || "";
        if (last[a] !== v) src[a] = orig(v);
        const t = tx(src[a]);
        last[a] = t;
        if (v !== t) el.setAttribute(a, t);
      }
      srcAttr.set(el, src);
      lastAttr.set(el, last);
    };

    const walk = (root: Node) => {
      if (root.nodeType === 3) return one(root);
      if (root.nodeType !== 1) return;
      const el = root as Element;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (skip(n.parentElement) || !n.nodeValue?.trim() ? 2 : 1),
      });
      let n: Node | null;
      while ((n = w.nextNode())) one(n);
      if (el.matches(SELECTOR)) attrs(el);
      el.querySelectorAll(SELECTOR).forEach(attrs);
    };

    const ob = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "characterData") one(r.target);
        else if (r.type === "attributes") attrs(r.target as Element);
        else r.addedNodes.forEach(walk);
      }
      ob.takeRecords();
    });

    document.documentElement.lang = lang;
    walk(document.body);
    ob.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTR,
    });
    return () => ob.disconnect();
  }, [lang, ready]);

  return null;
}
