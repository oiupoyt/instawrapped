<script lang="ts">
  import { onMount } from "svelte";
  import { reducedMotion } from "../lib/motion";
  import { num } from "../lib/format";

  let {
    value,
    format = num,
    duration = 1400,
    delay = 260,
  }: { value: number; format?: (n: number) => string; duration?: number; delay?: number } = $props();

  let shown = $state(0);
  const final = $derived(format(value));

  onMount(() => {
    if (reducedMotion() || value === 0) {
      shown = value;
      return;
    }
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      // easeOutExpo: fast climb, long settle.
      shown = value * (t === 1 ? 1 : 1 - 2 ** (-10 * t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
</script>

<!-- The hidden copy reserves the final width so the layout never jumps. -->
<span class="count"><span class="sr-only">{final}</span><span class="ghost" aria-hidden="true">{final}</span><span
    class="live"
    aria-hidden="true">{format(shown)}</span></span>

<style>
  .count {
    display: inline-grid;
    font-variant-numeric: tabular-nums;
  }
  .ghost,
  .live {
    grid-area: 1 / 1;
  }
  .ghost {
    visibility: hidden;
  }
</style>
