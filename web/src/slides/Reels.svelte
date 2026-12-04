<script lang="ts">
  import Count from "../components/Count.svelte";
  import { num } from "../lib/format";
  import type { NameCount } from "../lib/types";

  let { received, sent, top, enter }: { received: number; sent: number; top: NameCount | null; enter: number } = $props();
  const chars = $derived(top ? Math.max(5, [...top.name].length) : 5);
</script>

<div class="content wrap">
  <!-- A fanned stack of reel cards. It takes its own row in the layout, so no
       text can ever sit on top of a card. -->
  <div class="stack" aria-hidden="true">
    {#each [{ c: "var(--pop2)", r: -14, x: 30 }, { c: "var(--cream)", r: 2, x: 50 }, { c: "var(--pop)", r: 16, x: 70 }] as card, i (i)}
      <span class="reel" style="--c:{card.c}; --r:{card.r}deg; left:{card.x}%; --i:{i}">
        <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
      </span>
    {/each}
  </div>
  <p class="fade"><span class="tape label">Reels in your DMs</span></p>
  <p class="display big" style="--chars:{Math.max(3, num(received).length)}"><Count value={received} delay={enter + 300} /></p>
  <p class="caption fade" style="--d:200ms"><span class="tape">reels sent to you. You sent {num(sent)} back.</span></p>
  {#if top}
    <p class="fade label" style="--d:450ms"><span class="tape tape-pop">Your top supplier</span></p>
    <h2 class="display huge-name mask" style="--chars:{chars}; --d:500ms"><span>{top.name}</span></h2>
    <p class="caption fade" style="--d:650ms"><span class="tape">sent you {num(top.count)} of them.</span></p>
  {/if}
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1.6cqh;
    padding-bottom: 3cqh;
  }
  .stack {
    position: relative;
    flex: 1;
    min-height: 18cqh;
    margin-bottom: 2cqh;
  }
  .reel {
    position: absolute;
    top: 50%;
    height: min(100%, 30cqh);
    aspect-ratio: 9 / 16;
    border-radius: 16px;
    background: var(--c);
    transform: translate(-50%, -50%) rotate(var(--r));
    display: grid;
    place-items: center;
    animation: deal 700ms var(--ease-pop) both;
    animation-delay: calc(var(--enter) + var(--i) * 120ms);
  }
  .reel svg {
    width: 34%;
    fill: var(--ink);
  }
  @keyframes deal {
    from {
      transform: translate(-50%, -130%) rotate(calc(var(--r) * -2));
      opacity: 0;
    }
  }
  .big {
    color: var(--fg);
  }
  @media (prefers-reduced-motion: reduce) {
    .reel {
      animation: none;
    }
  }
</style>
