<script lang="ts">
  import { encode } from "uqr";

  // Square modules in ink on cream: the highest-contrast, most scannable form.
  // The quiet zone (4 modules) is part of the drawing so the card needs no padding.
  let { text }: { text: string } = $props();

  const qr = $derived(encode(text, { ecc: "M", border: 4 }));
  const d = $derived(
    qr.data
      .flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")))
      .join(""),
  );
</script>

<svg class="qr" viewBox="0 0 {qr.size} {qr.size}" role="img" aria-label="QR code that opens {text}" shape-rendering="crispEdges">
  <rect width={qr.size} height={qr.size} fill="#fff4e0" />
  <path {d} fill="#121212" />
</svg>

<style>
  .qr {
    display: block;
    width: 100%;
    height: auto;
  }
</style>
