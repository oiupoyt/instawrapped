<script lang="ts">
  import { fromDrop, fromFileList } from "../lib/intake";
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
      local = "That didn't contain a .zip or any .json files. Pick the zip Instagram sent you, or the unzipped folder.";
      return;
    }
    onfiles(items);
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

<main class="page">
  <header class="hero">
    <p class="label brand">instawrapped</p>
    <h1 class="display">Your year on Instagram, from your own data.</h1>
    <p class="intro">
      Load the data export Instagram gives you and get a set of slides about your year: who you messaged, when you
      were online, what you liked. Your export is opened in this browser tab and never uploaded.
    </p>
    <a class="jump label" href="#load">I have my export</a>
  </header>

  <section class="block" aria-labelledby="before">
    <h2 id="before" class="display">Before you start</h2>
    <ul class="facts">
      <li>
        <strong>It stays on your device.</strong> Your export includes private messages. The file is read in this tab
        and kept in memory only. This site has no upload endpoint and makes no requests to other sites. Close the tab
        and it's gone.
      </li>
      <li>
        <strong>Some numbers are estimates.</strong> Instagram doesn't export screen time. "Time on Instagram" is worked
        out from the timestamps of things you did, and it's labelled as an estimate.
      </li>
      <li>
        <strong>Slides depend on your export.</strong> If a part of your data is missing, its slide is skipped instead
        of showing a made-up number.
      </li>
      <li><strong>Not affiliated with Instagram or Meta.</strong></li>
    </ul>
  </section>

  <section class="block" aria-labelledby="how">
    <h2 id="how" class="display">Get your export</h2>
    <ol class="steps">
      <li>
        In the Instagram app, open your profile, tap the menu <span aria-hidden="true">(☰)</span>, then
        <strong>Accounts Centre</strong> (newer versions call it <strong>Meta Account</strong>).
      </li>
      <li>Tap <strong>Your information and permissions</strong> → <strong>Export your information</strong> → <strong>Create export</strong>.</li>
      <li>Choose your Instagram profile, then <strong>Export to device</strong>.</li>
      <li>
        Under <strong>Customise information</strong>, keep Messages, Likes, Comments, Saved, Followers and following,
        Content, Story interactions and Personal information. You can untick the rest.
      </li>
      <li>
        Set <strong>Date range</strong> to cover the year you want (or All time).
        Set <strong>Format</strong> to <strong class="hl">JSON</strong>. HTML won't work.
        Set <strong>Media quality</strong> to <strong>Low</strong>. Photos and videos aren't used, and it keeps the
        download small.
      </li>
      <li>
        Tap <strong>Start export</strong>. Meta emails you when it's ready, which can take from minutes to a few days.
        Download the zip. Big accounts get several zips; load them all at once.
      </li>
    </ol>
    <p class="note">On a computer, the same settings are at accountscenter.instagram.com.</p>
  </section>

  <section id="load" class="block" aria-labelledby="load-title">
    <h2 id="load-title" class="display">Load it</h2>
    <div class="drop" class:dragging aria-busy={progress !== null}>
      {#if progress}
        <p class="label">Reading your export</p>
        <div class="meter" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
          <span style="transform:scaleX({progress.total ? progress.done / progress.total : 0})"></span>
        </div>
        <p class="small">Only the JSON files are read. Large exports take a minute.</p>
      {:else}
        <p class="display drop-title">Drop the zip here</p>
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
  </section>

  <footer class="foot label">Open source, self-hosted, no analytics.</footer>
</main>

<style>
  .page {
    max-width: 760px;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 28px) 20px calc(env(safe-area-inset-bottom) + 40px);
    display: grid;
    gap: 56px;
  }
  .hero {
    display: grid;
    gap: 20px;
    min-height: min(88dvh, 720px);
    align-content: center;
  }
  .brand {
    color: var(--lime);
  }
  .hero h1 {
    font-size: clamp(3.4rem, 15vw, 7.5rem);
  }
  .intro {
    max-width: 52ch;
    font-size: 1.05rem;
    color: #cfcfcf;
  }
  .jump {
    justify-self: start;
    padding: 14px 18px;
    background: var(--lime);
    color: var(--ink);
    text-decoration: none;
  }
  .block {
    display: grid;
    gap: 20px;
  }
  .block h2 {
    font-size: clamp(2.4rem, 10vw, 4rem);
  }
  .facts,
  .steps {
    display: grid;
    gap: 14px;
    padding: 0;
  }
  .facts {
    list-style: none;
  }
  .facts li {
    padding: 14px 0 0;
    border-top: 2px solid #2a2a2a;
    color: #cfcfcf;
  }
  .facts strong {
    color: var(--paper);
  }
  .steps {
    list-style: none;
    counter-reset: step;
  }
  .steps li {
    counter-increment: step;
    position: relative;
    padding-left: 2.4rem;
    color: #cfcfcf;
  }
  .steps li::before {
    content: counter(step);
    position: absolute;
    left: 0;
    top: 0.1em;
    font-family: var(--display);
    font-size: 1.8rem;
    line-height: 1;
    color: var(--orange);
  }
  .steps strong {
    color: var(--paper);
  }
  .steps .hl {
    background: var(--lime);
    color: var(--ink);
    padding: 0 4px;
  }
  .note,
  .small {
    font-size: 0.85rem;
    color: var(--dim);
  }
  .drop {
    display: grid;
    gap: 14px;
    justify-items: start;
    padding: 28px 20px;
    border: 3px dashed #3a3a3a;
    transition: border-color 150ms, background-color 150ms;
  }
  .drop.dragging {
    border-color: var(--lime);
    border-style: solid;
    background: #141a00;
  }
  .drop-title {
    font-size: clamp(2rem, 9vw, 3.2rem);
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
    min-height: 48px;
    padding: 0 20px;
    border: 2px solid var(--paper);
    cursor: pointer;
  }
  .btn.primary {
    background: var(--lime);
    border-color: var(--lime);
    color: var(--ink);
  }
  .btn input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .btn:focus-within {
    outline: 3px solid var(--lime);
    outline-offset: 3px;
  }
  .meter {
    width: 100%;
    height: 10px;
    background: #222;
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--lime);
    transform-origin: left;
    transition: transform 200ms linear;
  }
  .error {
    padding: 14px;
    border-left: 4px solid var(--orange);
    background: #1a0f0a;
  }
  .foot {
    color: var(--dim);
  }
</style>
