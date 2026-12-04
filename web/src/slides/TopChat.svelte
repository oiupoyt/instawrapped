<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import Monogram from "../components/Monogram.svelte";
  import Sticker from "../components/Sticker.svelte";
  import { num } from "../lib/format";
  import type { ChatStat } from "../lib/types";

  let { top, enter }: { top: ChatStat; enter: number } = $props();
  const chars = $derived(Math.max(4, [...top.name].length));
</script>

<Shape kind="flower" x={30} y={30} size={74} color="var(--pop2)" spin={40} />
<Shape kind="zigzag" x={86} y={86} size={40} rotate={-12} delay={200} />
<Sticker text="your number one" center="#1" x={82} y={24} size={30} delay={300} />

<div class="content wrap">
  <div class="pop face" style="--d:100ms"><Monogram name={top.name} size={44} /></div>
  <p class="fade" style="--d:200ms"><span class="tape label">Most messaged</span></p>
  <h2 class="display huge-name mask" style="--chars:{chars}; --d:250ms"><span>{top.name}</span></h2>
  <p class="caption fade" style="--d:450ms">
    <span class="tape"><Count value={top.total} delay={enter + 450} /> messages between you.</span>
  </p>
  <p class="caption fade" style="--d:600ms">
    <span class="tape tape-pop">You sent {num(top.sent)}. They sent {num(top.received)}.</span>
  </p>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 1.8cqh;
    padding-bottom: 6cqh;
  }
  .face {
    margin-bottom: 4cqh;
  }
</style>
