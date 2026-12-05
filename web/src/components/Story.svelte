<script lang="ts">
  import { onMount } from "svelte";
  import SlideView from "./SlideView.svelte";
  import { canFullscreen, enterFullscreen, exitFullscreen } from "../lib/fullscreen";
  import { music, setMusicMood, startMusic, stopMusic, toggleMusic } from "../lib/music.svelte";
  import { reducedMotion, stay } from "../lib/motion";
  import type { Slide } from "../lib/slides";
  import type { Wrapped } from "../lib/types";

  let {
    slides,
    wrapped,
    label,
    ownerPhoto = null,
    onexit,
  }: { slides: Slide[]; wrapped: Wrapped; label: string; ownerPhoto?: string | null; onexit: () => void } = $props();

  let index = $state(0);
  let origin = $state<{ x: number; y: number } | null>(null);
  let held = $state(false);
  let userPaused = $state(false);
  let modal = $state(false);
  let hidden = $state(false);
  const paused = $derived(held || userPaused || modal || hidden);
  const slide = $derived(slides[index]);

  // Play already asked for fullscreen on phones; this button is for getting
  // back in after the back gesture left it, or opting in on a computer.
  // Music plays for as long as the story is open and follows its pause
  // state: quieter while a slide is held or a panel is open, silent when paused.
  const mood = $derived(userPaused || hidden ? "paused" : held || modal ? "ducked" : "playing");
  onMount(() => {
    startMusic();
    return stopMusic;
  });
  $effect(() => setMusicMood(mood));

  const fullscreenable = canFullscreen();
  let isFull = $state(typeof document !== "undefined" && document.fullscreenElement !== null);
  $effect(() => {
    const sync = () => (isFull = document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  });

  let frame: HTMLDivElement;

  /** Moves to slide i; the burst starts at `at` (frame px) or the edge you came from. */
  function go(i: number, at?: { x: number; y: number }) {
    if (i < 0 || i >= slides.length || i === index) return;
    const r = frame.getBoundingClientRect();
    origin = reducedMotion() ? null : (at ?? { x: i > index ? r.width : 0, y: r.height * 0.5 });
    index = i;
    modal = false;
  }
  const next = (at?: { x: number; y: number }) => go(index + 1, at);
  const prev = (at?: { x: number; y: number }) => go(index - 1, at);

  // Tap left third = back, elsewhere = forward; hold = pause; horizontal swipe = navigate.
  const HOLD_MS = 200;
  let pointer: { id: number; x: number; y: number; timer: number } | null = null;

  const interactive = (t: EventTarget | null) =>
    t instanceof Element && t.closest("button, a, input, label, select, [role=dialog]") !== null;

  function down(e: PointerEvent) {
    if (pointer || interactive(e.target) || e.button > 0) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: window.setTimeout(() => (held = true), HOLD_MS) };
  }

  function up(e: PointerEvent) {
    if (!pointer || pointer.id !== e.pointerId) return;
    clearTimeout(pointer.timer);
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    pointer = null;
    if (held) {
      held = false;
      return;
    }
    const r = frame.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
    } else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      if (at.x < r.width * 0.3) prev(at);
      else next(at);
    }
  }

  function cancel() {
    if (pointer) clearTimeout(pointer.timer);
    pointer = null;
    held = false;
  }

  function key(e: KeyboardEvent) {
    // While the help sheet is open it owns the keyboard (Escape closes it there).
    if (modal || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (interactive(e.target) && (e.key === " " || e.key === "Enter")) return;
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === " ") userPaused = !userPaused;
    else if (e.key === "Escape") onexit();
    else return;
    e.preventDefault();
  }

  // Film grain: one small noise tile, generated once, laid over the frame.
  function grain(): string {
    const c = document.createElement("canvas");
    c.width = c.height = 140;
    const g = c.getContext("2d")!;
    const img = g.createImageData(140, 140);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 34;
    }
    g.putImageData(img, 0, 0);
    return `url(${c.toDataURL()})`;
  }

  onMount(() => {
    frame.style.setProperty("--grain", grain());
    const vis = () => (hidden = document.hidden);
    document.addEventListener("visibilitychange", vis);
    frame.focus();
    return () => document.removeEventListener("visibilitychange", vis);
  });
</script>

<svelte:window onkeydown={key} />

<div class="stage">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="frame t-{slide.theme}"
    bind:this={frame}
    tabindex="0"
    role="region"
    aria-roledescription="story"
    aria-label="Your wrapped, slide {index + 1} of {slides.length}"
    onpointerdown={down}
    onpointerup={up}
    onpointercancel={cancel}
    oncontextmenu={(e) => e.preventDefault()}
  >
    {#key index}
      <div class="slot" out:stay>
        <SlideView
          {slide}
          {origin}
          {wrapped}
          {label}
          {ownerPhoto}
          setModal={(open) => (modal = open)}
          onreplay={() => go(0)}
          {onexit}
        />
      </div>
    {/key}

    <div class="chrome">
      <div class="bars" aria-hidden="true">
        {#each slides as s, i (s.key)}
          <span class="seg">
            {#if i < index || (i === index && s.duration === 0)}
              <span class="fill full"></span>
            {:else if i === index}
              <span
                class="fill run"
                style="animation-duration:{s.duration}ms; animation-play-state:{paused ? 'paused' : 'running'}"
                onanimationend={() => next()}
              ></span>
            {/if}
          </span>
        {/each}
      </div>
      <div class="controls">
        <span class="label status" aria-live="polite">{paused && slide.duration ? "Paused" : ""}</span>
        {#if slide.duration}
          <button
            class="icon"
            aria-label={userPaused ? "Play" : "Pause"}
            aria-pressed={userPaused}
            onclick={() => (userPaused = !userPaused)}
          >
            {#if userPaused}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z" /></svg>
            {:else}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>
            {/if}
          </button>
        {/if}
        <button
          class="icon"
          aria-label="Music"
          aria-pressed={music.on}
          data-music={music.status}
          onclick={() => toggleMusic(mood)}
        >
          {#if music.on}
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><path d="M3 9h4l5-4v14l-5-4H3zm12.5-1.6 1.4-1.4a8.5 8.5 0 0 1 0 12l-1.4-1.4a6.5 6.5 0 0 0 0-9.2z" /></svg
            >
          {:else}
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><path d="M3 9h4l5-4v14l-5-4H3zm13.6 0 2.4 2.4 2.4-2.4 1.4 1.4-2.4 2.4 2.4 2.4-1.4 1.4-2.4-2.4-2.4 2.4-1.4-1.4 2.4-2.4-2.4-2.4z" /></svg
            >
          {/if}
        </button>
        {#if fullscreenable}
          <button
            class="icon"
            aria-label={isFull ? "Exit full screen" : "Full screen"}
            aria-pressed={isFull}
            onclick={() => (isFull ? exitFullscreen() : enterFullscreen(true))}
          >
            {#if isFull}
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M8 3h2v7H3V8h5zm6 0h2v5h5v2h-7zM3 14h7v7H8v-5H3zm11 0h7v2h-5v5h-2z" /></svg
              >
            {:else}
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><path d="M3 3h7v2H5v5H3zm11 0h7v7h-2V5h-5zM3 14h2v5h5v2H3zm16 0h2v7h-7v-2h5z" /></svg
              >
            {/if}
          </button>
        {/if}
        <button class="icon" aria-label="Close" onclick={onexit}>
          <svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M5 7.8 7.8 5 12 9.2 16.2 5 19 7.8 14.8 12l4.2 4.2-2.8 2.8-4.2-4.2L7.8 19 5 16.2 9.2 12z" /></svg
          >
        </button>
      </div>
    </div>
  </div>
</div>

<style>
  .stage {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: var(--ink);
  }
  .frame {
    position: relative;
    width: min(100vw, calc(100dvh * 0.5625));
    height: 100dvh;
    overflow: hidden;
    container-type: size;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
    outline: none;
  }
  /* The frame takes focus for the arrow keys; show that with an inset ring. */
  .frame:focus-visible::before {
    content: "";
    position: absolute;
    inset: 4px;
    border: 3px solid var(--fg);
    border-radius: 12px;
    z-index: 30;
    pointer-events: none;
  }
  .frame::after {
    content: "";
    position: absolute;
    inset: 0;
    background-image: var(--grain);
    z-index: 8;
    pointer-events: none;
  }
  .slot {
    position: absolute;
    inset: 0;
  }
  .chrome {
    position: absolute;
    inset: 0 0 auto 0;
    padding: calc(env(safe-area-inset-top) + 10px) 10px 0;
    color: var(--fg);
    z-index: 10;
    pointer-events: none;
  }
  .bars {
    display: flex;
    gap: 4px;
  }
  .seg {
    flex: 1;
    height: 5px;
    border-radius: 99px;
    background: color-mix(in srgb, currentColor 30%, transparent);
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    background: currentColor;
    transform-origin: left;
  }
  .run {
    animation-name: progress;
    animation-timing-function: linear;
    animation-fill-mode: both;
  }
  @keyframes progress {
    from {
      transform: scaleX(0);
    }
    to {
      transform: scaleX(1);
    }
  }
  .controls {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 2px;
    margin-top: 4px;
  }
  .status {
    margin-right: auto;
    padding-left: calc(6cqw - 10px);
  }
  .icon {
    pointer-events: auto;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    color: inherit;
    border-radius: 50%;
  }
  .icon svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
  }
</style>
