// Fullscreen for the story on phones. Browsers only allow it in direct
// response to a tap, so `enterFullscreen` must run synchronously inside a
// click handler (before any await). iPhone Safari has no fullscreen for pages;
// there the story still fills the screen, and a home-screen install hides the
// browser bars (see site.webmanifest).

type LockableOrientation = ScreenOrientation & {
  lock?: (o: "portrait") => Promise<void>;
  unlock?: () => void;
};

export function canFullscreen(): boolean {
  return (
    typeof document !== "undefined" &&
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === "function"
  );
}

const onPhone = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** Goes fullscreen. Automatic only on touch devices unless `always` is set. */
export function enterFullscreen(always = false): void {
  if (!canFullscreen() || document.fullscreenElement || (!always && !onPhone())) return;
  document.documentElement
    .requestFullscreen({ navigationUI: "hide" })
    .then(() => {
      // Android allows locking orientation once fullscreen; rotating mid-story
      // would squash the 9:16 slides.
      (screen.orientation as LockableOrientation | undefined)?.lock?.("portrait").catch(() => {});
    })
    .catch(() => {
      // Refused (no user gesture, or a browser setting). The story still works.
    });
}

export function exitFullscreen(): void {
  try {
    (screen.orientation as LockableOrientation | undefined)?.unlock?.();
  } catch {
    // unlock throws where orientation locking is unsupported; nothing to undo.
  }
  if (typeof document !== "undefined" && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}
