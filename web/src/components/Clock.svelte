<script lang="ts">
  import { hourLabel, hourTick } from "../lib/format";

  // 24-hour radial chart: one spoke per hour, midnight at the top, length
  // proportional to activity. The peak hour is drawn solid and thicker.
  let { hourly, peak }: { hourly: number[]; peak: number } = $props();

  const max = $derived(Math.max(1, ...hourly));
  const R0 = 26;
  const R1 = 47;
  function spoke(h: number, v: number) {
    const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
    const r = R0 + (R1 - R0) * Math.max(0.06, v / max);
    return { x1: 50 + R0 * Math.cos(a), y1: 50 + R0 * Math.sin(a), x2: 50 + r * Math.cos(a), y2: 50 + r * Math.sin(a) };
  }
</script>

<figure class="clock anim">
  <figcaption class="sr-only">Activity by hour of day. Busiest hour: {hourLabel(peak)}.</figcaption>
  <svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r={R0 - 3} class="face" />
    {#each hourly as v, h (h)}
      {@const s = spoke(h, v)}
      <line {...s} class:hot={h === peak} />
    {/each}
    {#each [0, 6, 12, 18] as h (h)}
      {@const a = (h / 24) * Math.PI * 2 - Math.PI / 2}
      <text x={50 + 16 * Math.cos(a)} y={50 + 16 * Math.sin(a)} dy="0.35em">{hourTick(h)}</text>
    {/each}
  </svg>
</figure>

<style>
  .clock {
    width: min(78cqw, 40cqh);
    aspect-ratio: 1;
    animation: clock-in 900ms var(--ease-pop) both;
    animation-delay: calc(var(--enter) + 250ms);
  }
  svg {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .face {
    fill: var(--fg);
  }
  line {
    stroke: var(--fg);
    stroke-width: 3.2;
    stroke-linecap: round;
  }
  line.hot {
    stroke-width: 5.5;
  }
  text {
    fill: var(--bg);
    font-family: var(--mono);
    font-weight: 700;
    font-size: 5px;
    text-anchor: middle;
  }
  @keyframes clock-in {
    from {
      transform: rotate(-120deg) scale(0.4);
      opacity: 0;
    }
  }
</style>
