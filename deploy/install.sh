#!/bin/sh
# Installs or upgrades instawrapped on a systemd Linux server.
#
#   sudo ./install.sh https://wrapped.example.com
#
# Run it from the unpacked release folder. It is safe to run again to
# upgrade: the binary and unit are replaced, an existing env file is kept
# (only the public URL is updated if you pass one), and the service restarts.

set -eu

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
bin=/usr/local/bin/instawrapped
unit=/etc/systemd/system/instawrapped.service
envdir=/etc/instawrapped
envfile=$envdir/env
url=${1:-}

die() {
    printf 'install.sh: %s\n' "$1" >&2
    exit 1
}

[ "$(id -u)" -eq 0 ] || die "run as root (sudo ./install.sh ...)"
command -v systemctl >/dev/null 2>&1 || die "systemd is required"
[ -f "$here/instawrapped" ] || die "instawrapped binary not found next to this script"
[ -f "$here/instawrapped.service" ] || die "instawrapped.service not found next to this script"

case $url in
    "" | http://* | https://*) ;;
    *) die "public URL must start with http:// or https:// (got: $url)" ;;
esac

# A binary built for the wrong CPU fails here, before anything is replaced.
version=$("$here/instawrapped" --version 2>/dev/null) ||
    die "this binary does not run on $(uname -m); download the build for this machine"

install -m 0755 "$here/instawrapped" "$bin.new"
mv -f "$bin.new" "$bin"
install -m 0644 "$here/instawrapped.service" "$unit"

install -d -m 0755 "$envdir"
if [ ! -f "$envfile" ]; then
    install -m 0644 "$here/env.example" "$envfile"
fi
if [ -n "$url" ]; then
    tmp=$(mktemp)
    grep -v '^INSTAWRAPPED_PUBLIC_URL=' "$envfile" >"$tmp" || true
    printf 'INSTAWRAPPED_PUBLIC_URL=%s\n' "${url%/}" >>"$tmp"
    install -m 0644 "$tmp" "$envfile"
    rm -f "$tmp"
fi

systemctl daemon-reload
systemctl enable instawrapped.service >/dev/null 2>&1
systemctl restart instawrapped.service

addr=$(sed -n 's/^INSTAWRAPPED_ADDR=//p' "$envfile" | tail -n 1)
addr=${addr:-127.0.0.1:8080}
health="http://$addr/healthz"
ok=""
i=0
while [ $i -lt 20 ]; do
    if command -v curl >/dev/null 2>&1; then
        curl -fsS -o /dev/null "$health" 2>/dev/null && ok=1
    elif command -v wget >/dev/null 2>&1; then
        wget -q -O /dev/null "$health" 2>/dev/null && ok=1
    else
        systemctl is-active --quiet instawrapped.service && ok=1
    fi
    [ -n "$ok" ] && break
    i=$((i + 1))
    sleep 0.5
done

if [ -z "$ok" ]; then
    systemctl --no-pager status instawrapped.service >&2 || true
    die "service did not become healthy; see: journalctl -u instawrapped"
fi

printf '%s is running on %s\n' "$version" "$addr"
printf 'config: %s\n' "$envfile"
if ! grep -q '^INSTAWRAPPED_PUBLIC_URL=https\?://' "$envfile" ||
    grep -q 'wrapped\.example\.com' "$envfile"; then
    printf 'next: set INSTAWRAPPED_PUBLIC_URL in %s, then: systemctl restart instawrapped\n' "$envfile"
fi
printf 'next: point Caddy at it (see Caddyfile in this folder) for HTTPS\n'
