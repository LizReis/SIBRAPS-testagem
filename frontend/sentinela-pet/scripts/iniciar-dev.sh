#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source ../../scripts/ambiente-demonstracao.sh

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  printf '%s\n' 'Instale Node.js 22 e npm compatível antes de iniciar o Angular.' >&2
  exit 1
fi
if ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit((major === 22 && minor >= 12) || major === 24 ? 0 : 1)'; then
  printf '%s\n' 'Use Node.js 22.12 ou posterior na linha 22, ou Node.js 24, conforme o Angular 21.' >&2
  exit 1
fi
if [[ ! -x node_modules/.bin/ng ]]; then
  printf '%s\n' 'Dependências Angular ausentes. Execute (cd frontend/sentinela-pet && npm ci) a partir da raiz.' >&2
  exit 1
fi

host="$(host_codespaces)"
exigir_porta_livre 4200
argumentos=(--host 127.0.0.1 --port 4200)
if [[ -n "$host" ]]; then
  if [[ -n "${__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS:-}" && "$__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS" != "$host" ]]; then
    printf 'Host adicional do Vite incompatível com este Codespace. Use %s ou deixe a variável sem valor.\n' "$host" >&2
    exit 1
  fi
  export __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS="$host"
  argumentos=(--host 0.0.0.0 --port 4200)
fi
exec npm start -- "${argumentos[@]}"
