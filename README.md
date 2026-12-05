# instawrapped

Your year on Instagram as a story: top people, streaks, late nights, reels,
likes and a shareable card. Load the data export Instagram gives you and it is
read in your browser by WebAssembly. Nothing is uploaded: the server only
serves static files, has no upload route, and its Content Security Policy
blocks requests to any other site.

**Live site:** [instawrapped.oiupoyt.space](https://instawrapped.oiupoyt.space)
(short link: [iw.oiupoyt.space](https://iw.oiupoyt.space))

Page views are counted by a self-hosted [GoatCounter](https://www.goatcounter.com)
(no cookies, no personal data). `web/public/count.js` is GoatCounter's script
(ISC license) and posts to `/count` on the same host, so the reverse proxy must
route `/count` to GoatCounter; `deploy/Caddyfile` has that route (set your
GoatCounter's address in it). Without the route the count request just 404s.

## Run it

```sh
make release                     # needs the wasm32 target, wasm-bindgen 0.2.130, binaryen, node
./target/release/instawrapped    # http://127.0.0.1:8080
```

Pass another address as the first argument or in `INSTAWRAPPED_ADDR`
(`0.0.0.0:8080` to reach it from your phone on the same network).

## Deploy to a VPS

The server is one static binary with the site built in. Visitors' phones do
all the parsing, so the server only sends files: one thread, about 1 MB of
memory idle and under 5 MB with 100 people downloading at once. A first visit
is about 0.65 MB (brotli copies are built ahead of time, so nothing is
compressed per request); return visits come from the browser cache.

It runs comfortably on a 1/8 OCPU, 1 GB Oracle E2.1.Micro: measured under a
1/8 CPU cap it served about 150 first visits a second.

**1. Build the release** (on your computer):

```sh
rustup target add x86_64-unknown-linux-musl aarch64-unknown-linux-musl
make dist
```

This writes `dist/instawrapped-<version>-x86_64-linux.tar.gz` (Oracle E2 Micro
and most VPSes) and `...-aarch64-linux.tar.gz` (Oracle Ampere A1, ARM boards),
plus `SHA256SUMS`. Check your server with `uname -m`: `x86_64` or `aarch64`.

**2. Install** (on the server):

```sh
scp dist/instawrapped-*-x86_64-linux.tar.gz you@server:
ssh you@server
tar xzf instawrapped-*-x86_64-linux.tar.gz && cd instawrapped-*-linux
sudo ./install.sh https://wrapped.example.com
```

`install.sh` puts the binary in `/usr/local/bin`, writes `/etc/instawrapped/env`,
installs a sandboxed systemd unit (no privileges, read-only system, 64 MB cap,
reachable only from localhost) and waits for `/healthz`. Run it again with a new
release to upgrade.

**3. HTTPS with Caddy** (needed for the share sheet and copying the card image
on phones). Install Caddy from your distribution or caddyserver.com, then:

```sh
sudo cp Caddyfile /etc/caddy/Caddyfile       # edit the domain first
sudo systemctl reload caddy
```

Point the domain's DNS at the server and open ports 80 and 443. On Oracle Cloud
that means both the VCN security list and the instance firewall
(`sudo firewall-cmd --add-service=http --add-service=https --permanent && sudo firewall-cmd --reload`
on Oracle Linux, or the iptables rules on Ubuntu images). Caddy keeps no access
log by default, so visitor IPs are not stored.

Useful commands: `systemctl status instawrapped`, `journalctl -u instawrapped`
(it logs only startup lines, never requests), `curl localhost:8080/healthz`.

## Music

The story plays an original 2-minute song (112 BPM, D major, rising to E for
the last chorus) that is synthesized in the browser by `web/src/lib/synth.ts`:
no audio files, no downloads. It is built from eight sections (intro, verse,
chorus, breakdown, verse, chorus, final chorus, outro), each rendered in a
worker a few seconds before it plays (0.3-0.7 s each on a laptop) and scheduled
to start exactly where the previous one ends, so only a few MB are in memory.
After the outro it starts again. It starts on Play, ducks while a slide is held,
pauses with the story, and has a mute button in the story controls. To listen
to the whole song outside the browser:

```sh
cd web && node --experimental-strip-types scripts/render-music.mjs song.wav
```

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
