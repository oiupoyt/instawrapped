<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import Echo from "../components/Echo.svelte";
  import { num } from "../lib/format";

  let { sent, received, chats, enter }: { sent: number; received: number; chats: number; enter: number } = $props();

  // Bubble areas are proportional to the counts.
  const big = $derived(Math.max(sent, received, 1));
  const sentSize = $derived(52 * Math.sqrt(sent / big));
  const gotSize = $derived(52 * Math.sqrt(received / big));
</script>

<Shape kind="squiggle" x={84} y={26} size={40} rotate={-20} />
<Shape kind="burst" x={94} y={60} size={30} spin={30} delay={150} />

<div class="content top">
  <p class="fade"><span class="tape label">Messages</span></p>
  <p class="caption fade" style="--d:80ms">You sent</p>
  <p class="display big" style="--chars:{num(sent).length}">
    <Echo text={num(sent)}><Count value={sent} delay={enter + 300} /></Echo>
  </p>
  <p class="caption fade" style="--d:300ms">
    <span class="tape">messages, and got {num(received)} back across {num(chats)} chats.</span>
  </p>
</div>

<div class="bubbles content" aria-hidden="true">
  <span class="bubble sent pop" style="width:{sentSize}cqw; --d:450ms"><span class="label">Sent</span></span>
  <span class="bubble got pop" style="width:{gotSize}cqw; --d:600ms"><span class="label">Got</span></span>
</div>

<style>
  .top {
    display: flex;
    flex-direction: column;
    gap: 1.6cqh;
    margin-top: 4cqh;
  }
  .bubbles {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0;
  }
  .bubble {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    border-radius: 50%;
    min-width: 16cqw;
  }
  .sent {
    background: var(--fg);
    color: var(--bg);
    z-index: 1;
  }
  .got {
    border: max(3px, 0.9cqw) solid var(--fg);
    margin-left: -6cqw;
    background: var(--bg);
  }
</style>
