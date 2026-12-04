<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import { num } from "../lib/format";
  import type { NameCount } from "../lib/types";

  let { list }: { list: NameCount[] } = $props();
</script>

<Shape kind="flower" x={94} y={28} size={34} spin={-40} />
<Shape kind="pill" x={6} y={94} size={40} rotate={20} color="var(--pop2)" delay={150} />

<div class="content head">
  <p class="fade"><span class="tape label">Accounts you liked most</span></p>
  <h2 class="display title mask" style="--d:80ms"><span>Your feed favourites</span></h2>
</div>

<ol class="content list">
  {#each list as a, i (a.name)}
    <li class="from-left" style="--d:{200 + i * 110}ms">
      <span class="display rank" aria-hidden="true">{i + 1}</span>
      <span class="body">
        <span class="acct">@{a.name}</span>
        <span class="label"><span class="tape">{num(a.count)} likes</span></span>
      </span>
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
  .title {
    max-width: 10ch;
  }
  .list {
    flex: 1;
    list-style: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.8cqh;
  }
  li {
    display: grid;
    grid-template-columns: 15cqw 1fr;
    align-items: center;
  }
  .rank {
    font-size: min(17cqw, 10cqh);
    color: transparent;
    -webkit-text-stroke: max(2px, 0.025em) var(--fg);
    line-height: 0.9;
  }
  .body {
    display: grid;
    gap: 0.6cqh;
    min-width: 0;
  }
  .acct {
    font-family: var(--display);
    font-weight: 800;
    font-size: min(8cqw, 5cqh);
    line-height: 1.1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
