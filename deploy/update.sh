#!/bin/sh
# Run as root on an existing standalone installation from a reviewed checkout.
set -eu
umask 077
[ "$(id -u)" = 0 ] || exit 1
cd "$(dirname "$0")/.."
app=/opt/ideal-stremio
cfg=/etc/ideal-stremio
unit=/etc/systemd/system/ideal-stremio.service
test -f "$app/src/server.mjs" && test -f "$unit" && test -f "$cfg/config.local.json" || exit 1
systemctl is-active --quiet ideal-stremio
/usr/bin/node --test --test-concurrency=1
/usr/bin/node --check public/torbox.js
/usr/bin/node --input-type=module -e '
  import {validateSettings} from "./src/providers.mjs";
  import {readFileSync} from "node:fs";
  try{validateSettings(JSON.parse(readFileSync("/etc/ideal-stremio/config.local.json")))}catch{process.exit(1)}'
if [ ! -e "$cfg/owner" ]; then
  /usr/bin/node -p "require('node:crypto').randomBytes(20).toString('hex')" > "$cfg/owner"
fi
grep -Eq '^[a-f0-9]{40}$' "$cfg/owner"
backup=$(mktemp -d /opt/ideal-backup.XXXXXXXX)
cp -a "$app/src" "$app/public" "$unit" "$backup/"
echo "Backup $backup"
restore() {
  trap - EXIT HUP INT TERM
  echo 'Restaurando a versão anterior.'
  cp -a "$backup/src/." "$app/src/"
  cp -a "$backup/public/." "$app/public/"
  cp -a "$backup/ideal-stremio.service" "$unit"
  systemctl daemon-reload
  systemctl restart ideal-stremio
  exit 1
}
trap restore EXIT HUP INT TERM
install -m0644 src/*.mjs "$app/src/"
install -m0644 public/* "$app/public/"
rm -f "$app/public/watch.js" "$app/public/watch.html"
install -m0644 deploy/ideal-stremio.service "$unit"
systemctl daemon-reload
systemctl restart ideal-stremio
curl --retry 12 --retry-delay 1 --retry-connrefused -fsS http://127.0.0.1:7000/health
/usr/bin/node --input-type=module -e '
  import {readFileSync} from "node:fs";
  const {key,native}=JSON.parse(readFileSync("/etc/ideal-stremio/config.local.json"));
  const base="http://127.0.0.1:7000/"+key;
  const get=async p=>(await fetch(base+p,{signal:AbortSignal.timeout(5000)})).json();
  const manifest=await get("/todos/1080/dual/manifest.json");
  if(native) {
    if(manifest.version!=="0.6.0" || (await get("/torbox")).state==="disabled") process.exit(1);
    for(const [mode,id] of [["dub","ideal-open"],["leg","ideal-leg"]]) {
      const m=await get("/"+mode+"/2160/dual/manifest.json");
      if(m.id!=="com.idealopposite.stremio."+mode || m.version!==manifest.version ||
        m.catalogs.length!==1 || m.catalogs[0].id!==id) process.exit(1);
    }
  }
  console.log(" OK",manifest.version);'
systemctl is-active --quiet ideal-stremio
trap - EXIT HUP INT TERM
