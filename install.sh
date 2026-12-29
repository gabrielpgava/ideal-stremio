#!/bin/sh
# Entrada única para servidores Linux com systemd. Execute como administrador.
set -eu

falha() {
  printf '%s\n' "$1" >&2
  exit 1
}

instalar_ideal() {
  PATH=/usr/sbin:/usr/bin:/sbin:/bin
  export PATH
  unset CDPATH TAR_OPTIONS NODE_OPTIONS NODE_PATH
  umask 077
  [ "$(id -u)" = 0 ] || falha 'Execute como administrador. Use sudo sh depois do |.'
  [ -d /run/systemd/system ] || falha 'Este instalador requer Linux com systemd em execução.'
  for cmd in curl tar gzip sha256sum flock systemctl; do
    command -v "$cmd" >/dev/null || falha "Instale $cmd e repita o comando."
  done
  exec 9>/run/ideal-stremio-install.lock
  flock -n 9 || falha 'Há outra instalação do Ideal em andamento.'

  app=/opt/ideal-stremio
  cfg=/etc/ideal-stremio
  unit=/etc/systemd/system/ideal-stremio.service
  if [ -f "$app/src/server.mjs" ] && [ -f "$unit" ] && [ -f "$cfg/config.local.json" ]; then
    systemctl is-active --quiet ideal-stremio || falha 'O serviço existente está parado. Confira o estado antes de atualizar.'
    acao=update
    echo 'Atualizando o Ideal e mantendo sua configuração.'
  elif [ -e "$app" ] || [ -e "$cfg" ] || [ -e "$unit" ] || [ -L "$unit" ] || [ -e /var/lib/ideal-stremio ]; then
    falha 'Instalação incompleta. Confira /opt/ideal-stremio, /etc/ideal-stremio e o serviço ideal-stremio. Nada foi substituído.'
  else
    acao=install
    echo 'Instalando o Ideal em modo nativo.'
  fi

  pasta=$(mktemp -d /tmp/ideal-instalar.XXXXXXXX)
  trap 'rm -rf -- "$pasta"' EXIT
  trap 'exit 1' HUP INT TERM
  cd "$pasta"
  curl -qfsS --proto '=https' --connect-timeout 10 --max-time 120 --retry 2 \
    -o ideal.tgz https://codeload.github.com/gabrielpgava/ideal-stremio/tar.gz/refs/heads/main
  tar -xzf ideal.tgz --strip-components=1 --no-same-owner --no-same-permissions
  [ -f src/server.mjs ] && [ -f deploy/runtime.sh ] && [ -f "deploy/$acao.sh" ] || falha 'Pacote do Ideal incompleto.'
  if [ "$acao" = install ]; then
    sh deploy/install.sh --native </dev/null
    echo 'Depois de configurar o HTTPS, abra https://SEU-DOMINIO/configure e salve a página nos favoritos.'
  else
    sh deploy/update.sh </dev/null
    echo 'Ideal atualizado. Continue usando seus links atuais.'
  fi
}

# Ao receber o script por um pipe, só começamos depois de ler a função inteira.
instalar_ideal
