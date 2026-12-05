#!/usr/bin/env bash
# Builds release tarballs of the server for Linux VPSes:
#   dist/instawrapped-<version>-x86_64-linux.tar.gz   (Oracle E2 Micro, most VPSes)
#   dist/instawrapped-<version>-aarch64-linux.tar.gz  (Oracle Ampere A1, ARM boards)
# Each holds one static binary (frontend embedded, no runtime dependencies)
# plus the systemd unit, Caddyfile, env example and install script.
#
# Needs: rustup targets x86_64-unknown-linux-musl and aarch64-unknown-linux-musl,
# and a built frontend in web/dist (`make web`).

set -euo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd "$root"

version=$(sed -n 's/^version = "\(.*\)"/\1/p' crates/server/Cargo.toml | head -n 1)
[[ -f web/dist/index.html ]] || { echo "web/dist is empty; run make web first" >&2; exit 1; }
shopt -s nullglob
wasm=(web/dist/assets/*.wasm)
[[ ${#wasm[@]} -gt 0 && -f ${wasm[0]}.br ]] ||
    { echo "web/dist has no .br files; run make web (it compresses after building)" >&2; exit 1; }

# rustup ships rust-lld, which links the static ARM build without a cross compiler.
lld_dir=$(dirname "$(rustc --print target-libdir)")/bin
export CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER="$lld_dir/rust-lld"

mkdir -p dist
rm -f dist/SHA256SUMS
for arch in x86_64 aarch64; do
    target=$arch-unknown-linux-musl
    cargo build --profile dist -p instawrapped --target "$target"
    name=instawrapped-$version-$arch-linux
    stage=$(mktemp -d)
    mkdir "$stage/$name"
    cp "target/$target/dist/instawrapped" "$stage/$name/"
    cp deploy/instawrapped.service deploy/Caddyfile deploy/env.example deploy/install.sh "$stage/$name/"
    chmod 0755 "$stage/$name/instawrapped" "$stage/$name/install.sh"
    # World-readable: Caddy runs as its own user and must read the Caddyfile.
    chmod 0644 "$stage/$name/instawrapped.service" "$stage/$name/Caddyfile" "$stage/$name/env.example"
    chmod 0755 "$stage/$name"
    tar -C "$stage" --owner=0 --group=0 -czf "dist/$name.tar.gz" "$name"
    rm -rf "$stage"
    (cd dist && sha256sum "$name.tar.gz" >>SHA256SUMS)
    echo "built dist/$name.tar.gz"
done
cat dist/SHA256SUMS
