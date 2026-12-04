<script lang="ts">
  import { hourLabel, hourTick, weekdayNames } from "../lib/format";

  // Weekday x hour grid of dots. Value is encoded as dot size (five steps),
  // not opacity, so even small dots keep full contrast.
  let { grid }: { grid: number[][] } = $props();

  const days = weekdayNames();
  const max = $derived(Math.max(1, ...grid.flat()));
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
  {#each grid as row, d (d)}
    <div class="row anim" style="--i:{d}" aria-hidden="true">
      <span class="day label">{days[d].slice(0, 2)}</span>
      {#each row as v, h (h)}<span class="cell"><span class="dot l{level(v)}"></span></span>{/each}
    </div>
  {/each}
  <div class="row ticks" aria-hidden="true">
    <span></span>
    {#each Array(24) as _, h (h)}<span>{h % 6 === 0 ? hourTick(h) : ""}</span>{/each}
  </div>
</figure>

<style>
  .heat {
    display: grid;
    gap: max(2px, 0.6cqw);
    width: 100%;
  }
  .row {
    display: grid;
    grid-template-columns: 2.2em repeat(24, 1fr);
    gap: max(1px, 0.3cqw);
    align-items: center;
  }
  .row.anim {
    animation: from-left 600ms var(--ease-out) both;
    animation-delay: calc(var(--enter) + 250ms + var(--i) * 60ms);
  }
  .day {
    font-size: 0.625rem;
  }
  .cell {
    aspect-ratio: 1;
    display: grid;
    place-items: center;
  }
  .dot {
    display: block;
    border-radius: 50%;
    background: var(--fg);
  }
  .l0 {
    width: 18%;
    height: 18%;
  }
  .l1 {
    width: 40%;
    height: 40%;
  }
  .l2 {
    width: 60%;
    height: 60%;
  }
  .l3 {
    width: 80%;
    height: 80%;
  }
  .l4 {
    width: 100%;
    height: 100%;
  }
  .ticks span {
    font-size: 0.625rem;
    font-weight: 700;
    white-space: nowrap;
    width: 0;
  }
</style>
