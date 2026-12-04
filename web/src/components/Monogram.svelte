<script lang="ts">
  // First letter (or emoji) of a name in a circle. The export has no photos
  // of other people, so this stands in for a picture without inventing one.
  let { name, size = 22, color = "var(--pop)", ink = "var(--on-pop)" }: { name: string; size?: number; color?: string; ink?: string } =
    $props();

  const first = $derived.by(() => {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    const g = seg.segment(name.trim()).containing(0);
    return g ? g.segment.toUpperCase() : "?";
  });
</script>

<span class="mono" aria-hidden="true" style="width:{size}cqw; font-size:{size * 0.55}cqw; background:{color}; color:{ink}">{first}</span>

<style>
  .mono {
    display: inline-grid;
    place-items: center;
    aspect-ratio: 1;
    border-radius: 50%;
    font-family: var(--display);
    font-weight: 800;
    font-stretch: 75%;
    line-height: 1;
    flex: none;
  }
</style>
