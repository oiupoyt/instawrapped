const query = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

export const reducedMotion = () => query?.matches ?? false;

/** Wipe used between slides. Transform only, so it stays on the compositor. */
export function wipe(_node: Element, { dir = 1 }: { dir?: number } = {}) {
  return {
    duration: reducedMotion() ? 0 : 480,
    css: (t: number) => `transform: translate3d(${(1 - easeWipe(t)) * 100 * dir}%,0,0)`,
  };
}

/** Keeps the outgoing slide in place underneath the incoming one. */
export function stay(_node: Element) {
  return { duration: reducedMotion() ? 0 : 480, css: () => "" };
}

// Matches --ease-wipe: cubic-bezier(0.77, 0, 0.18, 1), approximated.
function easeWipe(t: number): number {
  return t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
}
