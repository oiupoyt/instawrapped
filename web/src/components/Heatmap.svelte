<script lang="ts">
  import { hourLabel, hourTick, weekdayNames } from "../lib/format";

  let { grid }: { grid: number[][] } = $props();

  const days = weekdayNames();
  const max = $derived(Math.max(1, ...grid.flat()));
  // Five steps read better at a glance than a continuous ramp.
  const level = (v: number) => (v === 0 ? 0 : Math.ceil((v / max) * 4));
  const peak = $derived.by(() => {
    let best = { d: 0, h: 0, v: -1 };
    grid.forEach((row, d) => row.forEach((v, h) => v > best.v && (best = { d, h, v })));
    return best;
  });
</script>

<figure class="heat">
  <figcaption class="sr-only">
    Activity by weekday and hour. Busiest slot: {days[peak.d]} at {hourLabel(peak.h)}.
  </figcaption>
  <!-- One animation per row, not per cell: 7 instead of 168 keeps the mount cheap. -->
  {#each grid as row, d}
    <div class="row anim" style="--i:{d}" aria-hidden="true">
      <span class="day label">{days[d].slice(0, 2)}</span>
      {#each row as v}<span class="cell l{level(v)}"></span>{/each}
    </div>
  {/each}
  <div class="row ticks" aria-hidden="true">
    <span></span>
    {#each Array(24) as _, h}<span>{h % 6 === 0 ? hourTick(h) : ""}</span>{/each}
  </div>
</figure>

<style>
  .heat {
    display: grid;
    gap: max(2px, 0.5cqw);
    width: 100%;
  }
  .row {
    display: grid;
    grid-template-columns: 2.2em repeat(24, 1fr);
    gap: max(2px, 0.5cqw);
    align-items: center;
  }
  .row.anim {
    transform-origin: left;
    animation: grow-x 600ms var(--ease-out) both;
    animation-delay: calc(var(--wipe-ms) * 0.55 + var(--i) * 70ms);
  }
  .day {
    font-size: 0.625rem;
  }
  .cell {
    aspect-ratio: 1;
    background: var(--accent);
  }
  .l0 {
    opacity: 0.08;
  }
  .l1 {
    opacity: 0.3;
  }
  .l2 {
    opacity: 0.5;
  }
  .l3 {
    opacity: 0.75;
  }
  .l4 {
    opacity: 1;
  }
  .ticks span {
    font-size: 0.625rem;
    font-weight: 700;
    white-space: nowrap;
    width: 0;
  }
</style>
