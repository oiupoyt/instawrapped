<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Count from "../components/Count.svelte";
  import { num } from "../lib/format";
  import type { Content } from "../lib/types";

  let { content: c, enter }: { content: Content; enter: number } = $props();

  // Each block keeps its own text colour, so contrast holds on any theme.
  const rest = $derived(
    [
      { v: c.comments, l: "comments", bg: "#3d2bff", fg: "var(--cream)" },
      { v: c.saves, l: "posts saved", bg: "var(--ink)", fg: "var(--cream)" },
      { v: c.storiesPosted, l: "stories posted", bg: "#ff4fa3", fg: "var(--ink)" },
      { v: c.posts, l: "posts", bg: "#c8ff3d", fg: "var(--ink)" },
      { v: c.reelsPosted, l: "reels posted", bg: "#8fd9ff", fg: "var(--ink)" },
      { v: c.storyInteractions, l: "story replies, polls and sliders", bg: "#ff7a1a", fg: "var(--ink)" },
    ].filter((x) => x.v !== null),
  );
</script>

<!-- A heart, because a like on Instagram is a heart. -->
<svg class="heart anim" viewBox="0 0 100 92" aria-hidden="true">
  <path d="M50 90C20 66 2 50 2 28 2 13 14 2 28 2c9 0 17 5 22 12C55 7 63 2 72 2c14 0 26 11 26 26 0 22-18 38-48 62z" />
</svg>
<Shape kind="zigzag" x={86} y={92} size={40} color="var(--pop2)" delay={200} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Likes and more</span></p>
  {#if c.likes !== null}
    <p class="display big" style="--chars:{Math.max(3, num(c.likes).length)}"><Count value={c.likes} delay={enter + 300} /></p>
    <p class="caption fade" style="--d:200ms"><span class="tape">posts you liked.</span></p>
  {/if}
  <div class="blocks">
    {#each rest.slice(0, 4) as x, i (x.l)}
      <div class="block pop" style="background:{x.bg}; color:{x.fg}; --d:{400 + i * 110}ms; --tilt:{[-2.5, 2, 3, -2][i]}deg">
        <p class="display v"><Count value={x.v ?? 0} delay={enter + 450 + i * 110} /></p>
        <p class="l">{x.l}</p>
      </div>
    {/each}
  </div>
</div>

<style>
  .heart {
    position: absolute;
    right: -10%;
    top: 15%;
    width: 64cqw;
    fill: var(--pop);
    animation: beat 900ms var(--ease-pop) both;
    animation-delay: var(--enter);
    z-index: 0;
  }
  @keyframes beat {
    0% {
      transform: scale(0) rotate(-20deg);
    }
    60% {
      transform: scale(1.12) rotate(8deg);
    }
    100% {
      transform: scale(1) rotate(10deg);
    }
  }
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 1.6cqh;
    padding-bottom: 3cqh;
  }
  .blocks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2.4cqw;
    margin-top: 2cqh;
  }
  .block {
    rotate: var(--tilt);
    border-radius: 18px;
    padding: 1.6cqh 4cqw;
    min-width: 0;
  }
  .v {
    font-size: min(10cqw, 6cqh);
  }
  .l {
    font-size: 0.8rem;
    line-height: 1.25;
  }
</style>
