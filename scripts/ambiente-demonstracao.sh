#!/usr/bin/env bash
# Funções compartilhadas pelos dois lançadores de demonstração.

host_codespaces() {
  [[ "${CODESPACES:-}" == true || -n "${CODESPACE_NAME:-}" || -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]] || return 0
  local nome="${CODESPACE_NAME:-}" dominio="${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}"
  local rotulo='[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
  if [[ ! "$nome-4200" =~ ^$rotulo$ || ! "$dominio" =~ ^$rotulo(\.$rotulo)+$ || ${#dominio} -gt 253 ]]; then
    printf '%s\n' 'Configuração do Codespaces inválida. Confira CODESPACE_NAME e GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN.' >&2
    return 1
  fi
  printf '%s-4200.%s\n' "$nome" "$dominio"
}

exigir_porta_livre() {
  local porta="$1"
  if command -v ss >/dev/null; then
    local ouvintes
    ouvintes="$(ss -H -ltn "sport = :$porta")" || return 1
    [[ -n "$ouvintes" ]] || return 0
  elif ! (exec 3<>"/dev/tcp/127.0.0.1/$porta") 2>/dev/null; then
    return 0
  fi
  printf 'Porta %s ocupada. Encerre o serviço existente antes de continuar.\n' "$porta" >&2
  return 1
}
