<script lang="ts">
  // Burst-shaped badge with its label running around a circle. The spinning
  // part is an HTML box (composited); the centre label stays upright.
  import { PATHS } from "../lib/shapes";

  // `inline` puts it in the layout flow (it then takes up space) instead of
  // positioning it over the slide at x/y.
  let {
    text,
    center = "",
    x = 0,
    y = 0,
    size = 30,
    rotate = -12,
    delay = 0,
    inline = false,
  }: {
    text: string;
    center?: string;
    x?: number;
    y?: number;
    size?: number;
    rotate?: number;
    delay?: number;
    inline?: boolean;
  } = $props();

  const id = `arc-${Math.random().toString(36).slice(2, 8)}`;
  const ring = $derived(`${text.toUpperCase()} ✶ `.repeat(2));
  const place = $derived(inline ? "" : `left:${x}%; top:${y}%;`);
</script>

<div
  class="sticker anim"
  class:inline
  style="{place} width:{size}cqw; --w:{size}; --r:{rotate}deg; --d:{delay}ms"
  role="img"
  aria-label={text}
>
  <div class="turn anim">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path d={PATHS.burst.d} class="back" />
      <defs><path id={id} d="M50 50m-30 0a30 30 0 1 1 60 0a30 30 0 1 1 -60 0" /></defs>
      <text><textPath href="#{id}" textLength="186">{ring}</textPath></text>
    </svg>
  </div>
  {#if center}<span class="center" aria-hidden="true">{center}</span>{/if}
</div>

<style>
  .sticker {
    position: absolute;
    aspect-ratio: 1;
    transform: translate(-50%, -50%) rotate(var(--r));
    animation: stick 650ms var(--ease-pop) both;
    animation-delay: calc(var(--enter) + var(--d));
    z-index: 3;
    pointer-events: none;
  }
  .sticker.inline {
    position: relative;
    transform: rotate(var(--r));
    animation-name: stick-inline;
  }
  @keyframes stick-inline {
    from {
      transform: rotate(calc(var(--r) + 40deg)) scale(2.2);
      opacity: 0;
    }
  }
  .turn {
    width: 100%;
    height: 100%;
    animation: turn 18s linear infinite;
    will-change: transform;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .back {
    fill: var(--fg);
  }
  text {
    fill: var(--bg);
    font-family: var(--mono);
    font-weight: 700;
    font-size: 9.5px;
    letter-spacing: 0.5px;
  }
  .center {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--bg);
    font-family: var(--display);
    font-weight: 800;
    font-stretch: 75%;
    font-size: calc(var(--w) * 0.24cqw);
    line-height: 1;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes stick {
    from {
      transform: translate(-50%, -50%) rotate(calc(var(--r) + 40deg)) scale(2.2);
      opacity: 0;
    }
  }
</style>
