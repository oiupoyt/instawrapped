<script lang="ts">
  import Count from "../components/Count.svelte";
  import Echo from "../components/Echo.svelte";
  import { num } from "../lib/format";
  import type { NameCount } from "../lib/types";

  let { percent, partner, enter }: { percent: number; partner: NameCount | null; enter: number } = $props();
  const pct = (n: number) => `${n.toFixed(n < 10 ? 1 : 0)}%`;
</script>

<!-- Crescent: a pop disc partly covered by a disc in the field colour. -->
<div class="moon anim" aria-hidden="true"><span class="disc"></span><span class="bite"></span></div>
{#each [[14, 24, 2.4], [32, 17, 1.6], [70, 46, 1.8], [9, 40, 1.4], [86, 60, 2]] as [x, y, s], i (i)}
  <span class="dot pop" aria-hidden="true" style="left:{x}%; top:{y}%; width:{s}cqw; --d:{200 + i * 90}ms"></span>
{/each}

<div class="content wrap">
  <p class="fade"><span class="tape label">Night owl score</span></p>
  <p class="display big" style="--chars:{pct(percent).length}">
    <Echo text={pct(percent)}><Count value={percent} format={pct} delay={enter + 300} /></Echo>
  </p>
  <p class="caption fade" style="--d:250ms">
    <span class="tape">of everything you did happened between midnight and 5 AM.</span>
  </p>
  {#if partner}
    <p class="caption fade" style="--d:500ms">
      <span class="tape tape-pop">Your late-night person: {partner.name}, {num(partner.count)} messages after midnight.</span>
    </p>
  {/if}
</div>

<style>
  .moon {
    position: absolute;
    right: -8%;
    top: 15%;
    width: 52cqw;
    aspect-ratio: 1;
    animation: pop-in 900ms var(--ease-pop) both;
    animation-delay: var(--enter);
  }
  .disc,
  .bite {
    position: absolute;
    border-radius: 50%;
    inset: 0;
  }
  .disc {
    background: var(--pop);
  }
  .bite {
    background: var(--bg);
    transform: translate(-26%, -14%) scale(0.9);
  }
  .dot {
    position: absolute;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--pop2);
  }
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 1.8cqh;
    padding-bottom: 6cqh;
  }
</style>
