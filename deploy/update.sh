#!/bin/sh
# Run as root on an existing standalone installation from a reviewed checkout.
set -eu
umask 077
[ "$(id -u)" = 0 ] || exit 1
auto=false
if [ "${1:-}" = --auto ]; then auto=true; else cd "$(dirname "$0")/.."; fi
app=/opt/ideal-stremio
cfg=/etc/ideal-stremio
unit=/etc/systemd/system/ideal-stremio.service
test -f "$app/src/server.mjs" && test -f "$unit" && test -f "$cfg/config.local.json" || exit 1
systemctl is-active --quiet ideal-stremio
admin=true
if "$auto"; then
  . "$app/update/runtime.sh"
  generation=$("$node" "$app/update/verify.mjs" "$app/update/updater.json")
  echo "Assinatura válida. Geração $generation."
  if cmp -s deploy/updater.json "$app/update/updater.json"; then admin=false; fi
  # Só a geração autenticada pode indicar um novo runtime administrativo.
  if "$admin"; then . ./deploy/runtime.sh; fi
  if [ -f "$app/src/.release" ]; then cp "$app/src/.release" src/.release; fi
  if ! "$admin" && diff -qr src "$app/src" >/dev/null && diff -qr public "$app/public" >/dev/null; then
    printf '%s\n' "$IDEAL_REVISION" > "$app/update/checked"
    echo 'Nenhuma mudança no aplicativo.'
    exit 0
  fi
  test -f test/status.test.mjs && test -f src/status.mjs || exit 1
  systemd-run --quiet --wait --collect --working-directory="$PWD" \
    -p DynamicUser=yes -p PrivateNetwork=yes -p PrivateTmp=yes -p ProtectHome=yes \
    -p NoNewPrivileges=yes -p MemoryMax=256M -p RuntimeMaxSec=300 \
    -p InaccessiblePaths="/etc/ideal-stremio /var/lib/ideal-stremio" \
    "$node" --test --test-concurrency=1 --test-reporter=dot
else
  . ./deploy/runtime.sh
  if [ -f "$app/update/verify.mjs" ]; then
    generation=$("$node" "$app/update/verify.mjs" "$app/update/updater.json")
  else
    generation=$("$node" deploy/verify.mjs)
  fi
  echo 'Verificando o código do Ideal.'
  "$node" --test --test-concurrency=1 --test-reporter=dot
  "$node" --check public/torbox.js
  "$node" --input-type=module -e '
    import {validateSettings} from "./src/providers.mjs";
    import {readFileSync} from "node:fs";
    try{validateSettings(JSON.parse(readFileSync("/etc/ideal-stremio/config.local.json")))}catch{process.exit(1)}'
  if [ ! -e "$cfg/owner" ]; then
    "$node" -p "require('node:crypto').randomBytes(20).toString('hex')" > "$cfg/owner"
  fi
fi
grep -Eq '^[a-f0-9]{40}$' "$cfg/owner"
# Prepara todos os arquivos antes da reserva. A cópia anterior inclui a data original.
stage=$(mktemp -d /opt/ideal-stage.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
install -d -m0755 "$stage/src" "$stage/public"
install -m0644 src/*.mjs "$stage/src/"
install -m0644 public/* "$stage/public/"
registrar_versao "$stage/src"
dirs="src public"
if "$admin"; then
  preparar_atualizador "$stage/update"
  dirs="src public update"
  instalar_unidade "$stage/ideal-stremio.service"
  if command -v systemd-analyze >/dev/null; then
    cp deploy/ideal-update.service deploy/ideal-update.timer "$stage/"
    systemd-analyze verify "$stage/ideal-stremio.service" "$stage/ideal-update.service" "$stage/ideal-update.timer"
  fi
fi
if [ ! -f "$app/src/.release" ] && ! "$auto"; then
  # Migração de instalações anteriores ao controle de reprodução.
  connections=$(ss -Htn state established '( sport = :7000 )')
  [ -z "$connections" ] || { echo 'Conexão ativa. Tente atualizar mais tarde.'; exit 1; }
else
  code=$(printf 'X-Ideal-Owner: %s\n' "$(cat "$cfg/owner")" |
    curl -qsS --noproxy '*' -H @- -X POST --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:7000/internal/update)
  if [ "$code" = 409 ]; then
    echo 'Atualização adiada por reprodução ativa ou recente.'
    if "$auto"; then exit 0; else exit 1; fi
  fi
  test "$code" = 200
fi
backup=$(mktemp -d /opt/ideal-backup.XXXXXXXX)
cp -a "$app/src" "$app/public" "$unit" "$backup/"
if "$admin"; then
  if [ -d "$app/update" ]; then cp -a "$app/update" "$backup/"; fi
  for name in ideal-update.service ideal-update.timer; do
    if [ -f "/etc/systemd/system/$name" ]; then cp -a "/etc/systemd/system/$name" "$backup/"; fi
  done
fi
echo "Backup $backup"
restore() {
  trap - EXIT HUP INT TERM
  echo 'Restaurando a versão anterior.'
  for dir in $dirs; do
    if [ -d "$stage/old-$dir" ]; then
      if [ -d "$app/$dir" ]; then mv "$app/$dir" "$stage/failed-$dir"; fi
      mv "$stage/old-$dir" "$app/$dir"
    elif [ "$dir" = update ] && [ ! -d "$backup/update" ] && [ -d "$app/update" ]; then
      mv "$app/update" "$stage/failed-update"
    fi
  done
  if "$admin"; then
    cp -a "$backup/ideal-stremio.service" "$unit"
    if [ ! -f "$backup/ideal-update.timer" ]; then systemctl disable --now ideal-update.timer || true; fi
    for name in ideal-update.service ideal-update.timer; do
      if [ -f "$backup/$name" ]; then cp -a "$backup/$name" "/etc/systemd/system/$name"
      else rm -f "/etc/systemd/system/$name"; fi
    done
    systemctl daemon-reload
    if [ -f "$backup/ideal-update.timer" ]; then systemctl start --no-block ideal-update.timer; fi
  fi
  systemctl restart ideal-stremio
  verificar_servico
  if "$auto"; then rm -rf -- "$backup"; fi
  rm -rf -- "$stage"
  exit 1
}
trap restore EXIT HUP INT TERM
for dir in $dirs; do
  if [ -d "$app/$dir" ]; then mv "$app/$dir" "$stage/old-$dir"; fi
  mv "$stage/$dir" "$app/$dir"
done
if "$admin"; then
  mv "$stage/ideal-stremio.service" "$unit"
  instalar_timer
  "$node" "$app/update/verify.mjs" "$app/update/updater.json" >/dev/null
  cmp "$app/update/install.sh" install.sh
  cmp "$app/update/update.sh" deploy/update.sh
  cmp "$app/update/runtime.sh" deploy/runtime.sh
  cmp /etc/systemd/system/ideal-update.service deploy/ideal-update.service
  cmp /etc/systemd/system/ideal-update.timer deploy/ideal-update.timer
fi
systemctl restart ideal-stremio
verificar_servico
"$node" --input-type=module -e '
  import {readFileSync} from "node:fs";
  const {key,native}=JSON.parse(readFileSync("/etc/ideal-stremio/config.local.json"));
  const base="http://127.0.0.1:7000/"+key;
  const get=async p=>(await fetch(base+p,{signal:AbortSignal.timeout(5000)})).json();
  const manifest=await get("/todos/1080/dual/manifest.json");
  if(native) {
    if(!/^\d+\.\d+\.\d+$/.test(manifest.version) || (await get("/torbox")).state==="disabled") process.exit(1);
    for(const [mode,id] of [["dub","ideal-open"],["leg","ideal-leg"]]) {
      const m=await get("/"+mode+"/2160/dual/manifest.json");
      if(m.id!=="com.idealopposite.stremio."+mode || m.version!==manifest.version ||
        m.catalogs.length!==1 || m.catalogs[0].id!==id) process.exit(1);
    }
  }
  console.log(" OK",manifest.version);'
if [ -f "$cfg/domain" ]; then
  domain=$(cat "$cfg/domain")
  printf '%s' "$domain" | grep -Eq '^([a-z0-9-]+\.)+[a-z]{2,63}$'
  curl -qfsS --max-time 12 --noproxy '*' "https://$domain/status" | grep -Fq "$(cut -d" " -f1 "$app/src/.release" | cut -c1-8)"
fi
trap - EXIT HUP INT TERM
rm -rf -- "$stage"
if "$auto"; then
  # Conservar apenas o backup automático mais recente. Os manuais ficam intactos.
  rm -f "$app/update/checked"
  previous=$(cat "$app/update/previous" 2>/dev/null || true)
  echo "$backup" > "$app/update/previous"
  if printf '%s' "$previous" | grep -Eq '^/opt/ideal-backup\.[a-zA-Z0-9]{8}$' && [ "$previous" != "$backup" ]; then
    rm -rf -- "$previous"
  fi
fi
