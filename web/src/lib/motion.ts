const query = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

export const reducedMotion = () => query?.matches ?? false;

/** Keeps the outgoing slide in place underneath while the next colour field grows over it. */
export function stay(_node: Element) {
  return { duration: reducedMotion() ? 0 : 600, css: () => "" };
}
