#!/usr/bin/env bash
set +x
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source ../../scripts/ambiente-demonstracao.sh

javac_bin=javac
if [[ -n "${JAVA_HOME:-}" ]]; then javac_bin="$JAVA_HOME/bin/javac"; fi
if ! versao="$("$javac_bin" -version 2>/dev/null)" || [[ ! "$versao" =~ ^javac\ 21([.\ +]|$) ]]; then
  printf '%s\n' 'É necessário um JDK 21. Confira javac e JAVA_HOME.' >&2
  exit 1
fi
for var in DB_URL DB_USERNAME DB_PASSWORD JWT_SECRET_BASE64; do
  if [[ -z "${!var:-}" ]]; then
    printf '%s é obrigatória. Configure a variável de ambiente ou Codespaces Secret.\n' "$var" >&2
    exit 1
  fi
done
exigir_porta_livre 8080
host="$(host_codespaces)"
if [[ ! -v SIBRAPS_CORS_ALLOWED_ORIGINS ]]; then
  SIBRAPS_CORS_ALLOWED_ORIGINS='http://localhost:4200,https://localhost:4200,http://127.0.0.1:4200'
  if [[ -n "$host" ]]; then SIBRAPS_CORS_ALLOWED_ORIGINS+=",https://$host"; fi
  export SIBRAPS_CORS_ALLOWED_ORIGINS
fi

exec bash mvnw -B -ntp spring-boot:run -Dspring-boot.run.profiles=supabase \
  -Dspring-boot.run.arguments=--server.address=127.0.0.1
