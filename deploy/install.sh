#!/bin/sh
# First installation from a reviewed checkout. Leaves the HTTPS proxy untouched.
set -eu
umask 077
[ "$(id -u)" = 0 ] || { echo 'Execute como administrador.' >&2; exit 1; }
cd "$(dirname "$0")/.."
base=$PWD
config=/etc/ideal-stremio
app=/opt/ideal-stremio
unit=/etc/systemd/system/ideal-stremio.service
for path in "$app" "$unit"; do
  if [ -e "$path" ]; then echo "Já existe $path. Nenhuma substituição foi feita." >&2; exit 1; fi
done
. ./deploy/runtime.sh
generation=$("$node" deploy/verify.mjs)
"$node" -e 'const server=require("node:net").createServer()
  .on("error",()=>{console.error("Porta 7000 indisponível.");process.exit(1)})
  .listen(7000,"127.0.0.1",()=>server.close())'
echo 'Verificando o código do Ideal.'
"$node" --test --test-concurrency=1 --test-reporter=dot
install -d -m 0700 "$config"
if [ ! -e "$config/owner" ]; then
  "$node" -p "require('node:crypto').randomBytes(20).toString('hex')" > "$config/owner"
fi
if [ ! -e "$config/config.local.json" ]; then
  if [ "${1:-}" = --native ]; then
    (cd "$config" && "$node" "$base/scripts/setup.mjs" --native >/dev/null)
  else
    (cd "$config" && "$node" "$base/scripts/setup.mjs" "$@")
  fi
fi
"$node" --input-type=module -e 'import {readFileSync} from "node:fs"; import {validateSettings} from "./src/providers.mjs"; try {validateSettings(JSON.parse(readFileSync("/etc/ideal-stremio/config.local.json")))} catch {process.exit(1)}'
install -d -m 0755 "$app" "$app/src" "$app/public"
install -m0644 src/*.mjs "$app/src/"
install -m0644 public/* "$app/public/"
registrar_versao "$app/src"
instalar_unidade "$unit"
systemctl daemon-reload
systemctl enable --now ideal-stremio.service
verificar_servico
preparar_atualizador "$app/update"
instalar_timer
printf '\nIdeal ativo em 127.0.0.1:7000.\n'
