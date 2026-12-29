#!/bin/sh
# O instalador chega por stdin. O domínio vem exclusivamente do terminal.
set -eu
umask 077
export LC_ALL=C
saved=/etc/ideal-stremio/domain
conf=/etc/caddy/Caddyfile

falha() {
  echo "$1" >&2
  echo 'O Ideal continua instalado. Corrija o problema e repita o comando.' >&2
  exit 1
}

dominio_valido() {
  [ "${#1}" -le 253 ] && printf '%s\n' "$1" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
}

conferir() {
  # O redirecionamento contém a credencial privada. Confira apenas o status.
  [ "$(curl -qfs --noproxy '*' --max-time 5 -o /dev/null -w '%{http_code}' "https://$domain/configure")" = 302 ] &&
    curl -qfs --noproxy '*' --max-time 5 "https://$domain/configure.js" |
    cmp -s - /opt/ideal-stremio/public/configure.js
}

link() {
  printf '\nConfigure Dublado e Legendado em https://%s/configure\n' "$domain"
  echo 'Salve a página aberta nos favoritos. O endereço após abrir é privado.'
}

if [ -f "$saved" ]; then
  domain=$(cat "$saved")
  dominio_valido "$domain" || falha 'Domínio salvo inválido.'
  conferir || falha 'Confira o DNS, o certificado e o proxy do domínio salvo.'
  link
  exit 0
fi
if ! ( : </dev/tty ) 2>/dev/null; then
  echo 'Sem terminal interativo. Proxy preservado. Para ativar HTTPS, repita em um terminal.'
  exit 0
fi
echo 'Para HTTPS, aponte o DNS para este servidor e libere as portas 80 e 443.'
echo 'O Ideal usará o Caddy e vai instalá-lo se necessário.'
while :; do
  printf 'Domínio (exemplo: ideal.seusite.com.br) ou Enter para manter o proxy atual: ' >/dev/tty
  IFS= read -r domain </dev/tty || exit 1
  [ -n "$domain" ] || exit 0
  domain=$(printf '%s' "$domain" | tr '[:upper:]' '[:lower:]')
  dominio_valido "$domain" && break
  echo 'Digite só o domínio, sem https://, porta ou caminho.'
done

getent ahosts "$domain" >/dev/null || falha 'O domínio ainda não resolve no DNS.'
if ! conferir; then
  if ! command -v caddy >/dev/null; then
    [ ! -e "$conf" ] || falha 'Já existe um Caddyfile sem Caddy instalado.'
    if awk '$4=="0A" && $2 ~ /:(0050|01BB)$/ {busy=1} END {exit !busy}' /proc/net/tcp /proc/net/tcp6; then
      falha 'Outro serviço usa a porta 80 ou 443. Aponte o proxy existente para 127.0.0.1:7000.'
    fi
    apt-get -qq update
    DEBIAN_FRONTEND=noninteractive apt-get -qq install -y --no-install-recommends caddy
    systemctl enable --now caddy
  fi
  systemctl is-active --quiet caddy && [ -f "$conf" ] && [ ! -L "$conf" ] ||
    falha 'Confira se o Caddy está ativo e usa /etc/caddy/Caddyfile.'
  grep -Fqi "$domain" "$conf" && falha 'O domínio já consta no Caddyfile. Confira o proxy existente.'
  backup=$(mktemp /etc/ideal-stremio/Caddyfile.XXXXXXXX)
  cp -p "$conf" "$backup"
  restaurar() {
    trap - EXIT HUP INT TERM
    cp -p "$backup" "$conf"
    systemctl reload caddy
    echo 'Configuração anterior do Caddy restaurada.' >&2
    exit 1
  }
  trap restaurar EXIT HUP INT TERM
  printf '\n# Ideal Stremio\n%s {\n    reverse_proxy 127.0.0.1:7000\n}\n' "$domain" >> "$conf"
  caddy validate --config "$conf" >/dev/null 2>&1 || falha 'O Caddy recusou a configuração.'
  systemctl reload caddy
  echo 'Aguardando o certificado HTTPS e a resposta do Ideal...'
  limite=$(($(date +%s)+120))
  until conferir; do
    [ "$(date +%s)" -lt "$limite" ] || falha 'HTTPS indisponível. Confira o DNS IPv4 e IPv6 e as portas 80 e 443.'
    sleep 3
  done
  trap - EXIT HUP INT TERM
fi
printf '%s\n' "$domain" > "$saved"
link
