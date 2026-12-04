<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import { num } from "../lib/format";
  import type { NameCount } from "../lib/types";

  let { list, distinct }: { list: NameCount[]; distinct: number } = $props();

  // Size steps down with rank; odd rows are outlined so the stack has rhythm.
  const size = (i: number, w: string) => Math.min(150 / Math.max(3, [...w].length), [26, 17, 13, 11, 9.5, 8.5][i] ?? 8);
</script>

<Shape kind="ring" x={90} y={28} size={34} spin={20} />
<Shape kind="half" x={10} y={96} size={44} color="var(--pop2)" delay={150} />

<div class="content head">
  <p class="fade"><span class="tape label">Your words</span></p>
  <p class="caption fade" style="--d:80ms"><span class="tape">The words you typed most.</span></p>
</div>

<ol class="content stack">
  {#each list as w, i (w.name)}
    <li class={i % 2 ? "from-right" : "from-left"} style="--d:{150 + i * 110}ms">
      <span class="display word" class:outline={i % 2 === 1} style="font-size:{size(i, w.name)}cqw">{w.name}</span>
      <span class="label n">{num(w.count)}×</span>
    </li>
  {/each}
</ol>

<p class="content caption fade foot" style="--d:900ms"><span class="tape tape-pop">{num(distinct)} different words this year.</span></p>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: 1.2cqh;
    margin-top: 2cqh;
  }
  .stack {
    flex: 1;
    list-style: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.6cqh;
  }
  li {
    display: flex;
    align-items: baseline;
    gap: 3cqw;
  }
  li:nth-child(even) {
    justify-content: flex-end;
  }
  .word {
    text-transform: lowercase;
    line-height: 0.95;
    overflow-wrap: anywhere;
  }
  .outline {
    color: transparent;
    -webkit-text-stroke: max(1.5px, 0.02em) var(--fg);
  }
  .foot {
    padding-bottom: 3cqh;
  }
</style>
