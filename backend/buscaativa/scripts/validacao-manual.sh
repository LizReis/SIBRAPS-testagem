#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source ../../scripts/ambiente-demonstracao.sh

argumentos=()
case "${1:-}:$#" in
  :0) ;;
  --ci:1) argumentos+=(-Dspring-boot.run.arguments=--ci) ;;
  *) printf 'Uso: %s [--ci]\n' "$0" >&2; exit 1 ;;
esac

host="$(host_codespaces)"
exigir_porta_livre 8080
javac_bin=javac
if [[ -n "${JAVA_HOME:-}" ]]; then javac_bin="$JAVA_HOME/bin/javac"; fi
if ! versao="$("$javac_bin" -version 2>/dev/null)" || [[ ! "$versao" =~ ^javac\ 21([.\ +]|$) ]]; then
  printf '%s\n' 'É necessário um JDK 21. Confira javac e JAVA_HOME.' >&2
  exit 1
fi
if ! command -v openssl >/dev/null; then
  printf '%s\n' 'Instale o OpenSSL para preparar a configuração JWT de demonstração.' >&2
  exit 1
fi

if [[ ! -v SIBRAPS_DEV_FIXTURE_PASSWORD ]]; then
  if [[ ! -t 0 ]]; then
    printf '%s\n' 'Em terminal não interativo, defina SIBRAPS_DEV_FIXTURE_PASSWORD.' >&2
    exit 1
  fi
  read -rsp 'Senha das contas de demonstração: ' SIBRAPS_DEV_FIXTURE_PASSWORD
  printf '\n' >&2
fi
senha_valida() {
  local LC_ALL=C
  [[ "$SIBRAPS_DEV_FIXTURE_PASSWORD" =~ ^[[:print:]]{16,72}$ && "$SIBRAPS_DEV_FIXTURE_PASSWORD" =~ [^[:space:]] ]]
}
if ! senha_valida; then
  printf '%s\n' 'Use de 16 a 72 caracteres ASCII imprimíveis e inclua pelo menos um caractere que não seja espaço.' >&2
  exit 1
fi
export SIBRAPS_DEV_FIXTURE_PASSWORD

if [[ ! -v JWT_SECRET_BASE64 ]]; then
  JWT_SECRET_BASE64="$(openssl rand -base64 32)"
else
  # A política da aplicação também verifica previsibilidade e material revogado.
  if [[ ! "$JWT_SECRET_BASE64" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] ||
     ! canonica="$(printf '%s' "$JWT_SECRET_BASE64" | openssl base64 -d -A | openssl base64 -A)" ||
     [[ "$canonica" != "$JWT_SECRET_BASE64" || ${#canonica} -lt 44 ]] ||
     { [[ ${#canonica} -eq 44 && "$canonica" == *== ]]; }; then
    printf '%s\n' 'JWT_SECRET_BASE64 inválida. Forneça Base64 canônico de pelo menos 32 bytes aleatórios.' >&2
    exit 1
  fi
  unset canonica
fi
export JWT_SECRET_BASE64

if [[ ! -v SIBRAPS_CORS_ALLOWED_ORIGINS ]]; then
  SIBRAPS_CORS_ALLOWED_ORIGINS='http://localhost:4200,https://localhost:4200,http://127.0.0.1:4200'
  if [[ -n "$host" ]]; then SIBRAPS_CORS_ALLOWED_ORIGINS+=",https://$host"; fi
  export SIBRAPS_CORS_ALLOWED_ORIGINS
fi

exec bash mvnw -B -ntp spring-boot:test-run \
  -Dspring-boot.run.main-class=com.pet.buscaativa.ValidacaoManualOperacional "${argumentos[@]}"
