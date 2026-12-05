<script lang="ts">
  import Landing from "./components/Landing.svelte";
  import RangePicker from "./components/RangePicker.svelte";
  import Story from "./components/Story.svelte";
  import { Engine } from "./lib/engine";
  import { enterFullscreen, exitFullscreen } from "./lib/fullscreen";
  import { prepareMusic, releaseMusic, unlockMusic } from "./lib/music.svelte";
  import { buildSlides, hasStory, toSlides, type Slide } from "./lib/slides";
  import type { Summary, Wrapped } from "./lib/types";
  import type { Item } from "./lib/worker";

  type Stage =
    | { name: "landing"; error: string; progress: { done: number; total: number } | null }
    | { name: "picker"; summary: Summary; busy: boolean; error: string }
    | { name: "story"; summary: Summary; slides: Slide[]; wrapped: Wrapped; label: string };

  let stage = $state<Stage>({ name: "landing", error: "", progress: null });
  let tz = $state(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  let engine: Engine | null = null;
  /** Object URL of your profile photo from the export, once it has decoded. */
  let ownerPhoto = $state<string | null>(null);

  /** Pulls the profile photo out of the export; keeps it only if the browser can show it. */
  async function loadOwnerPhoto(path: string | null) {
    if (!path || !engine) return;
    const blob = await engine.image(path).catch(() => null);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      ownerPhoto = url;
    } catch {
      URL.revokeObjectURL(url); // e.g. HEIC on a browser that can't decode it
    }
  }

  async function load(items: Item[]) {
    engine?.dispose();
    engine = new Engine();
    stage = { name: "landing", error: "", progress: { done: 0, total: items.length } };
    try {
      const summary = await engine.load(items, tz, (done, total) => {
        if (stage.name === "landing") stage.progress = { done, total };
      });
      stage = { name: "picker", summary, busy: false, error: "" };
      loadOwnerPhoto(summary.ownerPhoto);
      // Render the music now, while the year is being picked.
      prepareMusic();
    } catch (e) {
      forget();
      stage = { name: "landing", error: (e as Error).message, progress: null };
    }
  }

  async function play(opts: { start: string; end: string; tz: string }, label: string) {
    // First, while still inside the tap that pressed Play: browsers refuse
    // fullscreen once the code has awaited anything.
    enterFullscreen();
    unlockMusic();
    if (stage.name !== "picker" || !engine) return;
    const summary = stage.summary;
    stage.busy = true;
    stage.error = "";
    try {
      const wrapped = await engine.compute(opts);
      const data = buildSlides(wrapped, label);
      if (!hasStory(data)) {
        exitFullscreen();
        stage = { name: "picker", summary, busy: false, error: "Your export has nothing in that range. Try another." };
        return;
      }
      stage = { name: "story", summary, slides: toSlides(data), wrapped, label };
    } catch (e) {
      exitFullscreen();
      stage = { name: "picker", summary, busy: false, error: (e as Error).message };
    }
  }

  function forget() {
    exitFullscreen();
    releaseMusic();
    engine?.dispose();
    engine = null;
    if (ownerPhoto) URL.revokeObjectURL(ownerPhoto);
    ownerPhoto = null;
    stage = { name: "landing", error: "", progress: null };
  }
</script>

{#if stage.name === "landing"}
  <Landing onfiles={load} error={stage.error} progress={stage.progress} />
{:else if stage.name === "picker"}
  <RangePicker summary={stage.summary} bind:tz busy={stage.busy} error={stage.error} onplay={play} onforget={forget} />
{:else}
  {@const summary = stage.summary}
  <Story
    slides={stage.slides}
    wrapped={stage.wrapped}
    label={stage.label}
    {ownerPhoto}
    onexit={() => {
      exitFullscreen();
      stage = { name: "picker", summary, busy: false, error: "" };
    }}
  />
{/if}
