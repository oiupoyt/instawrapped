<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Monogram from "../components/Monogram.svelte";
  import { num } from "../lib/format";
  import type { ChatStat } from "../lib/types";

  let { list }: { list: ChatStat[] } = $props();

  // Card colours cycle through pairs that each pass contrast on their own.
  const CARDS = [
    { bg: "var(--ink)", fg: "var(--cream)", mono: "#c8ff3d", monoInk: "var(--ink)" },
    { bg: "#7a2bff", fg: "var(--cream)", mono: "var(--cream)", monoInk: "var(--ink)" },
    { bg: "#ff4fa3", fg: "var(--ink)", mono: "var(--ink)", monoInk: "var(--cream)" },
    { bg: "var(--cream)", fg: "var(--ink)", mono: "#3d2bff", monoInk: "var(--cream)" },
    { bg: "#3d2bff", fg: "var(--cream)", mono: "#ff9fd6", monoInk: "var(--ink)" },
  ];
</script>

<Shape kind="half" x={96} y={30} size={40} rotate={-90} color="var(--pop2)" />

<div class="content head">
  <p class="fade"><span class="tape label">Top 5 chats</span></p>
  <h2 class="display title mask" style="--d:80ms"><span>Your inner circle</span></h2>
</div>

<ol class="content cards">
  {#each list.slice(0, 5) as c, i (c.name)}
    {@const k = CARDS[i % CARDS.length]}
    <li
      class={i % 2 ? "from-right" : "from-left"}
      style="--d:{200 + i * 110}ms; --tilt:{i % 2 ? 1.6 : -1.8}deg; background:{k.bg}; color:{k.fg}"
    >
      <span class="display rank">{i + 1}</span>
      <Monogram name={c.name} size={12} color={k.mono} ink={k.monoInk} />
      <span class="who">
        <span class="name">{c.name}</span>
        <span class="label meta">{c.isGroup ? "group chat" : "chat"} · you sent {num(c.sent)}</span>
      </span>
      <span class="display total">{num(c.total)}</span>
    </li>
  {/each}
</ol>

<style>
  .head {
    display: flex;
    flex-direction: column;
    gap: 1.4cqh;
    margin-top: 2cqh;
  }
  .cards {
    flex: 1;
    list-style: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.6cqh;
  }
  li {
    display: grid;
    grid-template-columns: auto auto 1fr auto;
    align-items: center;
    gap: 3cqw;
    padding: 1.6cqh 4cqw;
    border-radius: 18px;
    rotate: var(--tilt);
  }
  .rank {
    font-size: min(10cqw, 6cqh);
    width: 1ch;
  }
  .who {
    display: grid;
    min-width: 0;
  }
  .name {
    font-family: var(--display);
    font-weight: 700;
    font-size: min(5.4cqw, 3.2cqh);
    line-height: 1.1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    font-size: 0.625rem;
  }
  .total {
    font-size: min(8cqw, 5cqh);
  }
</style>
