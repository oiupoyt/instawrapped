<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import { secondsLabel } from "../lib/format";
  import type { Habit, Personality } from "../lib/slides";

  let { type, habits, enter }: { type: Personality | null; habits: Habit[]; enter: number } = $props();
</script>

<Shape kind="burst" x={92} y={46} size={34} spin={30} />
<Shape kind="blob" x={-4} y={56} size={40} color="var(--pop2)" float delay={150} />

<div class="content head">
  <p class="fade"><span class="tape label">{type ? "Your texting personality" : "How you text"}</span></p>
  {#if type}
    <h2 class="display name mask" style="--d:100ms"><span>{type.name}</span></h2>
    <p class="caption fade" style="--d:350ms"><span class="tape tape-pop">Why: {type.why}</span></p>
  {/if}
</div>

<div class="content grid">
  {#each habits as h, i (h.label)}
    <div class="stat pop" style="--d:{450 + i * 120}ms; --tilt:{[-3, 2.5, 2, -2.5][i]}deg">
      <p class="display v">
        {#if h.format === "seconds"}{secondsLabel(h.value)}{:else}<Count
            value={h.value}
            delay={enter + 500 + i * 120}
            format={h.format === "percent" ? (n) => `${Math.round(n)}%` : undefined}
          />{/if}
      </p>
      <p class="l">{h.label}</p>
    </div>
  {/each}
</div>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: 1.6cqh;
    margin-top: 2cqh;
  }
  .name {
    font-size: min(17cqw, 10cqh);
    font-stretch: 100%;
    line-height: 0.92;
  }
  .grid {
    flex: 1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: center;
    gap: 3cqw;
  }
  .stat {
    rotate: var(--tilt);
    padding: 2cqh 4cqw;
    border-radius: 20px;
    background: var(--fg);
    color: var(--bg);
    min-width: 0;
  }
  .v {
    font-size: min(11cqw, 7cqh);
  }
  .l {
    font-size: 0.8rem;
    line-height: 1.3;
    margin-top: 0.6cqh;
  }
</style>
