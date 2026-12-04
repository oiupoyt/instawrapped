<script lang="ts">
  import Shape from "../components/Shape.svelte";
  import Qr from "../components/Qr.svelte";
  import { INVITE_TEXT, shareTargets, siteUrl } from "../lib/invite";

  let { onreplay }: { onreplay: () => void } = $props();

  const url = siteUrl();
  const targets = shareTargets(url);
  const canShare = typeof navigator.share === "function";
  let status = $state("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      status = "Link copied.";
    } catch {
      status = `Copy failed. The link is ${url}`;
    }
  }

  async function share() {
    try {
      // Opens the device's share sheet with the site link only.
      await navigator.share({ title: "instawrapped", text: INVITE_TEXT, url });
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") await copy();
    }
  }
</script>

<Shape kind="flower" x={96} y={20} size={46} spin={40} />
<Shape kind="squiggle" x={14} y={95} size={34} color="var(--pop2)" delay={150} />

<div class="content wrap">
  <p class="fade"><span class="tape label">Pass it on</span></p>
  <h2 class="display head">
    <span class="mask"><span style="--d:60ms">Your friends</span></span>
    <span class="mask"><span style="--d:140ms">have exports</span></span>
    <span class="mask outline"><span style="--d:220ms">too.</span></span>
  </h2>

  <div class="row">
    <figure class="qr-card pop" style="--d:350ms">
      <Qr text={url} />
      <figcaption class="label">Scan to open</figcaption>
    </figure>
    <p class="caption fade" style="--d:450ms">
      <span class="tape">Send them this site. Their DMs stay on their phone too. Only the link gets shared, never your stats.</span>
    </p>
  </div>

  <div class="actions fade" style="--d:550ms">
    {#if canShare}
      <button class="btn primary label" onclick={share}>Share the link</button>
      <button class="btn label" onclick={copy}>Copy link</button>
    {:else}
      <button class="btn primary label" onclick={copy}>Copy link</button>
    {/if}
  </div>
  <ul class="targets fade" style="--d:650ms" aria-label="Share to">
    {#each targets as t (t.name)}
      <li><a class="chip label" href={t.href} target="_blank" rel="noopener noreferrer">{t.name}</a></li>
    {/each}
  </ul>
  <p class="label status" aria-live="polite">{status}</p>
  <button class="again label fade" style="--d:700ms" onclick={onreplay}>Watch my wrapped again</button>
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.8cqh;
  }
  .head {
    display: grid;
    font-size: min(13.5cqw, 7.4cqh);
    font-stretch: 100%;
  }
  .outline > span {
    color: transparent;
    -webkit-text-stroke: max(2px, 0.02em) var(--fg);
  }
  .row {
    display: grid;
    grid-template-columns: 38cqw 1fr;
    gap: 4cqw;
    align-items: center;
  }
  .qr-card {
    rotate: -3deg;
    padding: 2cqw;
    border-radius: 18px;
    background: var(--cream);
    color: var(--ink);
    display: grid;
    gap: 4px;
    justify-items: center;
  }
  .qr-card figcaption {
    font-size: 0.625rem;
  }
  .caption {
    font-size: clamp(0.8rem, 3.6cqw, 1rem);
  }
  .actions {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
  }
  .btn {
    min-height: 52px;
    padding: 0 14px;
    border-radius: 999px;
    border: 3px solid var(--fg);
    background: transparent;
    color: var(--fg);
  }
  .btn.primary {
    background: var(--fg);
    color: var(--bg);
  }
  .targets {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip {
    display: inline-grid;
    place-items: center;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    background: var(--ink);
    color: var(--cream);
    text-decoration: none;
  }
  .status {
    min-height: 1.2em;
  }
  .again {
    align-self: flex-start;
    min-height: 44px;
    background: none;
    border: 0;
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }
</style>
