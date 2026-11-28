#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" && -z "${SIBRAPS_CORS_ALLOWED_ORIGINS:-}" ]]; then
  export SIBRAPS_CORS_ALLOWED_ORIGINS="https://${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
fi

exec bash mvnw -B -ntp spring-boot:test-run \
  -Dspring-boot.run.main-class=com.pet.buscaativa.ValidacaoManualOperacional
