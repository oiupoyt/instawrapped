<script lang="ts">
  import { onMount } from "svelte";
  import SlideView from "./SlideView.svelte";
  import { stay, wipe } from "../lib/motion";
  import type { Slide } from "../lib/slides";
  import type { Wrapped } from "../lib/types";

  let { slides, wrapped, label, onexit }: { slides: Slide[]; wrapped: Wrapped; label: string; onexit: () => void } =
    $props();

  let index = $state(0);
  let dir = $state(1);
  let held = $state(false);
  let userPaused = $state(false);
  let modal = $state(false);
  let hidden = $state(false);
  const paused = $derived(held || userPaused || modal || hidden);
  const slide = $derived(slides[index]);

  let frame: HTMLDivElement;

  function go(i: number) {
    if (i < 0 || i >= slides.length || i === index) return;
    dir = i > index ? 1 : -1;
    index = i;
    modal = false;
  }
  const next = () => go(index + 1);
  const prev = () => go(index - 1);

  // Tap left third = back, elsewhere = forward; hold = pause; horizontal swipe = navigate.
  const HOLD_MS = 200;
  let pointer: { id: number; x: number; y: number; timer: number } | null = null;

  const interactive = (t: EventTarget | null) =>
    t instanceof Element && t.closest("button, a, input, label, select, [role=dialog]") !== null;

  function down(e: PointerEvent) {
    if (pointer || interactive(e.target) || e.button > 0) return;
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => (held = true), HOLD_MS),
    };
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
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
    } else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const r = frame.getBoundingClientRect();
      if (e.clientX - r.left < r.width * 0.3) prev();
      else next();
    }
  }

  function cancel() {
    if (pointer) clearTimeout(pointer.timer);
    pointer = null;
    held = false;
  }

  function key(e: KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (modal) return;
    if (interactive(e.target) && (e.key === " " || e.key === "Enter")) return;
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === " ") userPaused = !userPaused;
    else if (e.key === "Escape") onexit();
    else return;
    e.preventDefault();
  }

  onMount(() => {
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
      <div class="slot" in:wipe={{ dir }} out:stay>
        <SlideView
          {slide}
          {wrapped}
          {label}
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
                onanimationend={next}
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
        <button class="icon" aria-label="Close" onclick={onexit}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7.8 7.8 5 12 9.2 16.2 5 19 7.8 14.8 12l4.2 4.2-2.8 2.8-4.2-4.2L7.8 19 5 16.2 9.2 12z" /></svg>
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
  .slot {
    position: absolute;
    inset: 0;
    will-change: transform;
  }
  .t-black {
    --fg: var(--paper);
  }
  .t-lime,
  .t-orange,
  .t-pink {
    --fg: var(--ink);
  }
  .t-blue {
    --fg: #fff;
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
    height: 4px;
    background: color-mix(in srgb, currentColor 28%, transparent);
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
  }
  .icon svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
  }
</style>
