<script lang="ts">
  import type { Snippet } from "svelte";

  // Solid text with outlined copies stacked above it. The copies are
  // decorative (aria-hidden); the real text is the solid layer.
  let {
    text,
    copies = 2,
    step = 0.17,
    delay = 0,
    children,
  }: { text: string; copies?: number; step?: number; delay?: number; children?: Snippet } = $props();
</script>

<!-- The top padding reserves room for the copies so they never cover the lines above. -->
<span class="echo" style="--step:{step}em; --d:{delay}ms; padding-top:{copies * step}em">
  {#each Array(copies) as _, i (i)}
    <span class="ghost anim" aria-hidden="true" style="--k:{copies - i}">{text}</span>
  {/each}
  <span class="main">{#if children}{@render children()}{:else}{text}{/if}</span>
</span>

<style>
  .echo {
    position: relative;
    display: inline-grid;
  }
  .echo > * {
    grid-area: 1 / 1;
  }
  .ghost {
    color: transparent;
    -webkit-text-stroke: max(1.5px, 0.012em) var(--fg);
    transform: translateY(calc(var(--step) * var(--k) * -1));
    animation: echo-in 700ms var(--ease-out) both;
    animation-delay: calc(var(--enter) + var(--d) + 250ms + var(--k) * 70ms);
    pointer-events: none;
  }
  .main {
    position: relative;
  }
  @keyframes echo-in {
    from {
      transform: translateY(0);
      opacity: 0;
    }
  }
</style>
