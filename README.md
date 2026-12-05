# instawrapped

Your year on Instagram as a story: top people, streaks, late nights, reels,
likes and a shareable card. Load the data export Instagram gives you and it is
read in your browser by WebAssembly. Nothing is uploaded: the server only
serves static files, has no upload route, and its Content Security Policy
blocks requests to any other site.

## Run it

```sh
make release                     # needs the wasm32 target, wasm-bindgen 0.2.130, binaryen, node
./target/release/instawrapped    # http://127.0.0.1:8080
```

Pass another address as the first argument or in `INSTAWRAPPED_ADDR`
(`0.0.0.0:8080` to reach it from your phone on the same network).

## Link previews

Chat apps only show the preview image when its URL is absolute. Set the
address people will use:

```sh
INSTAWRAPPED_PUBLIC_URL=https://wrapped.example.com ./target/release/instawrapped
```

Without it the server builds the URL from the request's `Host` header (and
`X-Forwarded-Proto: https` from a TLS proxy). Malformed values are ignored.

The preview image, app icons and tab icon live in `web/public/`. After editing
`web/public/icon.svg` or `web/brand/og.html`, run `node web/scripts/make-brand.mjs`
to regenerate the PNGs.

## Get your export

Instagram, then profile, menu, Accounts Centre (Meta Account), Your information
and permissions, Export your information, Create export, Export to device.
Format **HTML**, media quality Low. The site has the full steps.

HTML is the main format because Instagram often hands out HTML even when JSON
is selected. Its times are wall-clock text to the minute with no zone; the
offset is measured from the export's login records, which also carry exact UTC
times (it was a fixed UTC−8 in the export checked, used as the fallback). Reply
speed is skipped at minute precision. JSON exports still work and are read as
before.

## Development

```sh
make check                              # fmt, clippy (host + wasm), cargo test, svelte-check
make demo                               # fake export with made-up people in exports/
cd web && npm run e2e                   # phone e2e; needs the server on 127.0.0.1:8099
python3 tools/inspect_export.py x.zip   # describe an export's shape without printing its contents
```

- `crates/wrapped-core`: parsing and stats, tested against a synthetic export.
- `crates/wrapped-wasm`: browser bindings, run in a Web Worker.
- `crates/server`: axum static server with the frontend embedded.
- `web/`: Svelte 5 frontend. Design direction is in `web/DESIGN.md`.

Real exports belong in `exports/`, which git ignores.

## License

MIT. Fonts (Bricolage Grotesque, Space Mono) are under the SIL Open Font License.
