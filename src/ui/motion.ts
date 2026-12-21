/**
 * Entrance animations (Web Animations API). They leave no styles behind when
 * they end, and are skipped for people who ask their system for less motion.
 *
 *   rise(el)  a page opening: fades in while moving up a little
 *   fade(el)  content taking the place of a skeleton
 */
const calm = () => typeof window === "undefined" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function rise(el: Element, move = true) {
  if (calm() || !el.animate) return;
  el.animate(move ? [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: "cubic-bezier(.2,.7,.2,1)" });
}

export function fade(el: Element) {
  if (calm() || !el.animate) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
}
