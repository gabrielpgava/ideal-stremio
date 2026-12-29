# Carregado pelos dois scripts de instalação. Não substitui o Node do sistema.
node=/usr/bin/node
if ! "$node" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||a===20&&b>=19?0:1)' 2>/dev/null; then
  version=v24.24.0
  # https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
  case "$(uname -m)" in
    x86_64) arch=x64; sha=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 ;;
    aarch64|arm64) arch=arm64; sha=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8 ;;
    *) echo 'Instale Node.js 20.19 ou superior em /usr/bin/node para esta arquitetura.' >&2; exit 1 ;;
  esac
  node=/opt/ideal-node-$version/bin/node
  if [ ! -x "$node" ]; then
    (
      echo "Baixando Node.js $version para uso exclusivo do Ideal."
      tmp=$(mktemp -d /opt/ideal-node.XXXXXXXX)
      trap 'rm -rf -- "$tmp"' EXIT
      trap 'exit 1' HUP INT TERM
      cd "$tmp" || exit 1
      dir=node-$version-linux-$arch
      curl -qfsS --proto '=https' --connect-timeout 10 --max-time 180 --retry 2 \
        -o node.tgz "https://nodejs.org/dist/$version/$dir.tar.gz"
      printf '%s  node.tgz\n' "$sha" | sha256sum -c -
      tar -xzf node.tgz --no-same-owner "$dir/bin/node" "$dir/LICENSE"
      chmod 755 "$dir" "$dir/bin" "$dir/bin/node"
      chmod 644 "$dir/LICENSE"
      "$dir/bin/node" --version
      mv -T "$dir" "/opt/ideal-node-$version"
    )
  fi
fi

instalar_unidade() {
  destino=$(mktemp /etc/systemd/system/.ideal-stremio.XXXXXXXX)
  sed "s|^ExecStart=/usr/bin/node |ExecStart=$node |" deploy/ideal-stremio.service > "$destino"
  chmod 644 "$destino"
  mv -f "$destino" "$1"
}

verificar_servico() {
  if ! curl -qfs --noproxy '*' --max-time 5 --retry 12 --retry-delay 1 --retry-connrefused \
    http://127.0.0.1:7000/health | grep -q '"ok":true'; then
    echo 'O Ideal não respondeu à verificação local.' >&2
    return 1
  fi
  systemctl is-active --quiet ideal-stremio
}

registrar_versao() {
  printf '%s %s %s\n' "${IDEAL_REVISION:-local}" "$(date +%s)" "$generation" > "$1/.release"
  chmod 644 "$1/.release"
}

preparar_atualizador() {
  install -d -m 0700 "$1"
  for file in install.sh deploy/runtime.sh deploy/update.sh; do sh -n "$file"; done
  install -m0600 install.sh deploy/update.sh deploy/runtime.sh deploy/verify.mjs deploy/updater.pub deploy/updater.json "$1/"
  if [ -f "$app/update/previous" ]; then cp "$app/update/previous" "$1/"; fi
  "$node" "$1/verify.mjs" "$1/updater.json" >/dev/null
}

instalar_timer() {
  install -m0644 deploy/ideal-update.service deploy/ideal-update.timer /etc/systemd/system/
  systemctl daemon-reload
  if [ "${auto:-false}" = false ]; then
    systemctl enable ideal-update.timer
    systemctl restart ideal-update.timer
  fi
  systemctl is-enabled --quiet ideal-update.timer
  systemctl is-active --quiet ideal-update.timer
  echo "Atualizador assinado, geração $generation."
}
