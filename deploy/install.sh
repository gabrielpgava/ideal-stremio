#!/bin/sh
# First installation from a reviewed checkout. Leaves the HTTPS proxy untouched.
set -eu
[ "$(id -u)" = 0 ] || { echo 'Execute como administrador.' >&2; exit 1; }
cd "$(dirname "$0")/.."
base=$PWD
config=/etc/ideal-stremio
app=/opt/ideal-stremio
unit=/etc/systemd/system/ideal-stremio.service
for path in "$app" "$unit"; do
  if [ -e "$path" ]; then echo "Já existe $path. Nenhuma substituição foi feita." >&2; exit 1; fi
done
if ss -ltnH 'sport = :7000' | grep -q .; then echo 'Porta 7000 ocupada.' >&2; exit 1; fi
/usr/bin/node -e 'if (parseInt(process.versions.node)<20) process.exit(1)'
/usr/bin/node --test --test-concurrency=1
install -d -m 0700 "$config"
if [ ! -e "$config/owner" ]; then
  (umask 077 && node -p "require('node:crypto').randomBytes(20).toString('hex')" > "$config/owner")
fi
if [ ! -e "$config/config.local.json" ]; then
  (cd "$config" && /usr/bin/node "$base/scripts/setup.mjs" "$@")
fi
/usr/bin/node --input-type=module -e 'import {readFileSync} from "node:fs"; import {validateSettings} from "./src/providers.mjs"; try {validateSettings(JSON.parse(readFileSync("/etc/ideal-stremio/config.local.json")))} catch {process.exit(1)}'
install -d -m 0755 "$app" "$app/src" "$app/public"
install -m0644 src/*.mjs "$app/src/"
install -m0644 public/* "$app/public/"
install -m0644 deploy/ideal-stremio.service "$unit"
systemctl daemon-reload
systemctl enable --now ideal-stremio.service
curl --retry 8 --retry-delay 1 --retry-connrefused --fail --silent --show-error http://127.0.0.1:7000/health
printf '\nServidor local ativo. Configure o proxy HTTPS para 127.0.0.1:7000.\n'
