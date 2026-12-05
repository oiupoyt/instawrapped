<script lang="ts">
  import Shape from "./Shape.svelte";
  import Marquee from "./Marquee.svelte";
  import Sticker from "./Sticker.svelte";
  import Guide from "./Guide.svelte";
  import { fromDrop, fromFileList } from "../lib/intake";
  import { reducedMotion } from "../lib/motion";
  import type { Item } from "../lib/worker";

  let {
    onfiles,
    error = "",
    progress = null,
  }: { onfiles: (items: Item[]) => void; error?: string; progress?: { done: number; total: number } | null } =
    $props();

  let dragging = $state(false);
  let local = $state("");
  const message = $derived(local || error);
  // Folder pickers do nothing useful on phones; offer them only with a fine pointer.
  const folders = typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;

  function take(items: Item[]) {
    local = "";
    if (items.length === 0) {
      local = "That didn't contain an Instagram export. Pick the zip Instagram sent you, or the unzipped folder.";
      return;
    }
    onfiles(items);
  }

  /** Scrolls to a section and moves focus there, so keyboard and screen reader users land in the same place. */
  function jump(id: string) {
    const el = document.getElementById(id === "how" ? "how" : "load-title");
    el?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    (id === "load" ? document.querySelector<HTMLElement>(".drop input[type=file]") : el)?.focus({ preventScroll: true });
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    if (!e.dataTransfer || progress) return;
    fromDrop(e.dataTransfer).then(take, (err) => (local = `Could not read the dropped files: ${err}`));
  }

  function picked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    if (input.files) take(fromFileList(input.files));
    input.value = "";
  }

  const FACTS = [
    {
      theme: "t-lime",
      head: "It stays on your phone",
      body: "Your export includes private messages. It's opened in this tab and kept in memory only. This site has no upload endpoint and talks to no other sites. The only thing it records is an anonymous page view, with no cookies. Close the tab and it's gone.",
    },
    {
      theme: "t-orange",
      head: "Some numbers are estimates",
      body: "Instagram doesn't export screen time. Time on Instagram is worked out from the timestamps of things you did, and the slide says so.",
    },
    {
      theme: "t-sky",
      head: "Slides follow your data",
      body: "If part of your export is missing, that slide is skipped. No made-up numbers to fill the gap.",
    },
    { theme: "t-pink", head: "Not made by Instagram", body: "Not affiliated with Instagram or Meta." },
  ];
</script>

<svelte:window
  ondragover={(e) => {
    e.preventDefault();
    dragging = true;
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) dragging = false;
  }}
  ondrop={drop}
/>

<main>
  <header class="band hero t-pink">
    <Shape kind="flower" x={88} y={22} size={58} spin={50} />
    <Shape kind="blob" x={6} y={86} size={44} color="var(--pop2)" float delay={120} />
    <Shape kind="ring" x={82} y={70} size={22} color="var(--fg)" delay={200} />
    <div class="inner hero-inner">
      <p class="fade"><span class="tape label">instawrapped</span></p>
      <h1 class="display headline">
        <span class="mask l1"><span style="--d:60ms">Your year</span></span>
        <span class="mask l2"><span style="--d:160ms">on Instagram,</span></span>
        <span class="mask l3"><span style="--d:260ms">wrapped.</span></span>
      </h1>
      <p class="caption fade" style="--d:420ms">
        <span class="tape">Load your Instagram data export and get a story about your year: who you talked to, when you were on, what you liked.</span>
      </p>
      <div class="cta-row">
        <div class="ctas pop" style="--d:560ms">
          <button class="cta label" onclick={() => jump("how")}>Show me how</button>
          <button class="cta ghost label" onclick={() => jump("load")}>I have my zip</button>
        </div>
        <Sticker text="nothing gets uploaded" size={26} rotate={12} delay={700} inline />
      </div>
    </div>
    <Marquee text="DMs ✶ streaks ✶ late nights ✶ reels ✶ likes" y={94} tilt={-3} />
  </header>

  <section class="band t-night" aria-labelledby="before">
    <Shape kind="zigzag" x={90} y={97} size={24} />
    <div class="inner">
      <h2 id="before" class="display section-title">Before you start</h2>
      <ul class="facts">
        {#each FACTS as f, i (f.head)}
          <li class="fact {f.theme}" style="--tilt:{[-2, 1.5, -1, 2][i]}deg">
            <h3 class="display">{f.head}</h3>
            <p>{f.body}</p>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section class="band t-blue" aria-labelledby="how">
    <Shape kind="half" x={8} y={4} size={30} rotate={180} />
    <Shape kind="squiggle" x={90} y={96} size={30} color="var(--pop2)" />
    <div class="inner">
      <h2 id="how" class="display section-title" tabindex="-1">Get your export</h2>
      <p class="intro-line">Six steps in the Instagram app. It takes about two minutes, then Meta emails you the zip.</p>
      <Guide onready={() => jump("load")} />
      <p class="note">On a computer, the same settings are at accountscenter.instagram.com.</p>
    </div>
  </section>

  <section id="load" class="band t-lime load" aria-labelledby="load-title">
    <Shape kind="burst" x={90} y={14} size={30} spin={30} />
    <Shape kind="circle" x={4} y={90} size={34} color="var(--pop2)" />
    <div class="inner">
      <h2 id="load-title" class="display section-title">Load it</h2>
      <div class="drop" class:dragging aria-busy={progress !== null}>
        {#if progress}
          <p class="display drop-title">Reading…</p>
          <div class="meter" role="progressbar" aria-label="Reading your export" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <span style="transform:scaleX({progress.total ? progress.done / progress.total : 0})"></span>
          </div>
          <p class="small">Only the JSON files are read. Large exports take a minute.</p>
        {:else}
          <p class="display drop-title">Drop your zip here</p>
          <p class="small">or the unzipped folder, or several zips at once</p>
          <div class="buttons">
            <label class="btn primary label">
              Choose zip
              <input type="file" accept=".zip,application/zip" multiple onchange={picked} />
            </label>
            {#if folders}
              <label class="btn label">
                Choose folder
                <input type="file" webkitdirectory onchange={picked} />
              </label>
            {/if}
          </div>
        {/if}
      </div>
      {#if message}<p class="error" role="alert">{message}</p>{/if}
    </div>
  </section>

  <footer class="band t-night foot">
    <Marquee text="open source ✶ MIT ✶ self-hosted ✶ no cookies ✶ no trackers" y={50} tilt={0} speed={22} inverse />
  </footer>
</main>

<style>
  main {
    --enter: 0ms;
  }
  .band {
    position: relative;
    overflow: hidden;
    background: var(--bg);
    color: var(--fg);
    container-type: inline-size;
    padding: 72px 20px;
  }
  .inner {
    position: relative;
    z-index: 2;
    max-width: 760px;
    margin: 0 auto;
    display: grid;
    gap: 24px;
  }
  .hero {
    min-height: 100svh;
    display: grid;
    align-items: center;
    padding-bottom: 120px;
  }
  .hero-inner {
    gap: 20px;
  }
  .headline {
    display: grid;
    line-height: 0.88;
  }
  .l1 {
    font-size: min(24cqw, 11rem);
  }
  .l2 {
    font-size: min(13.5cqw, 6.2rem);
    font-stretch: 100%;
  }
  .l3 {
    font-size: min(24cqw, 11rem);
    color: transparent;
    -webkit-text-stroke: max(2px, 0.02em) var(--fg);
  }
  .cta-row {
    display: flex;
    align-items: center;
    gap: 6cqw;
  }
  .cta-row :global(.sticker) {
    max-width: 150px;
  }
  .ctas {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .cta {
    display: inline-grid;
    place-items: center;
    min-height: 56px;
    padding: 0 26px;
    border-radius: 999px;
    border: 3px solid var(--fg);
    background: var(--fg);
    color: var(--bg);
    font-size: 0.9rem;
  }
  .cta.ghost {
    background: transparent;
    color: var(--fg);
  }
  .intro-line {
    max-width: 44ch;
  }
  .section-title {
    font-size: min(16cqw, 5.5rem);
  }
  .facts {
    list-style: none;
    display: grid;
    gap: 18px;
  }
  @container (min-width: 640px) {
    .facts {
      grid-template-columns: 1fr 1fr;
    }
  }
  .fact {
    rotate: var(--tilt);
    padding: 22px;
    border-radius: 24px;
    background: var(--bg);
    color: var(--fg);
    display: grid;
    gap: 10px;
  }
  .fact h3 {
    font-size: 2rem;
    font-stretch: 100%;
    line-height: 0.95;
  }
  .note,
  .small {
    font-size: 0.85rem;
  }
  .drop {
    display: grid;
    gap: 16px;
    justify-items: start;
    padding: 32px 24px;
    border: 4px dashed var(--fg);
    border-radius: 32px;
    transition: transform 150ms, background-color 150ms;
  }
  .drop.dragging {
    border-style: solid;
    background: var(--fg);
    color: var(--bg);
    transform: rotate(-1.5deg) scale(1.02);
  }
  .drop-title {
    font-size: min(14cqw, 4.5rem);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .btn {
    position: relative;
    display: inline-grid;
    place-items: center;
    min-height: 56px;
    padding: 0 26px;
    border-radius: 999px;
    border: 3px solid var(--fg);
    cursor: pointer;
  }
  .btn.primary {
    background: var(--fg);
    color: var(--bg);
  }
  .btn input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .btn:focus-within {
    outline: 3px solid var(--fg);
    outline-offset: 3px;
  }
  .meter {
    width: 100%;
    height: 14px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--fg) 20%, transparent);
    overflow: hidden;
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--fg);
    transform-origin: left;
    transition: transform 200ms linear;
  }
  .error {
    padding: 16px 18px;
    border-radius: 18px;
    background: var(--ink);
    color: var(--cream);
  }
  .foot {
    height: 120px;
    padding: 0;
  }
</style>
