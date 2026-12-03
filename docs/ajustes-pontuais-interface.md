# SIBRAPS — Ajustes pontuais de interface

A branch `refino-ui-validacao-manual-2` estava no commit `850af35` tanto no GitHub quanto no checkout. Os ajustes abaixo ainda não constavam nessa versão.

## Alterações

- **Agendamentos** O contêiner de **Novo atendimento** ocupa a altura do botão e deixa 16 px entre ele e o card seguinte. O alinhamento permanece à esquerda.
- **Detalhes do usuário** As ações do cabeçalho para o administrador com vínculo ativo aparecem na ordem **Voltar**, **Editar Cadastro**, **Configurar vínculo** e **Inativar vínculo**. O modal também se chama **Configurar vínculo**. **Inativar vínculo** usa a classe `danger` existente. O profissional autorizado continua com **Encerrar acompanhamento**. Os fluxos de óbito e reativação mantêm as condições e os comandos existentes.
- **Auditoria** O título visível agora é **Ocorrências de entrega de alertas**. A consulta continua no endpoint técnico `/api/auditoria/rf26/ocorrencias`.

## Arquivos modificados

Caminhos relativos a `frontend/sentinela-pet`.

- `src/app/pages/agendamentos-paciente/agendamentos-paciente.html`
- `src/app/pages/agendamentos-paciente/agendamentos-paciente.css`
- `src/app/pages/detalhe-paciente/detalhe-paciente.html`
- `src/app/pages/detalhe-paciente/detalhe-paciente.spec.ts`
- `src/app/pages/auditoria/auditoria.html`
- `scripts/validacao-manual-operacional.mjs`
- `scripts/etapa8-10-integracao.mjs`

## Validação

- Angular e Vitest aprovaram os 13 testes direcionados de Agendamentos, Detalhes do usuário e Auditoria.
- Chromium com Playwright e respostas de API simuladas confirmou os 16 px a 1280 px e 390 px, o alinhamento, o fundo vermelho e texto branco, a ordem dos botões por perfil, os caminhos até os formulários de óbito, a exibição da reativação e a consulta da Auditoria.
- `node --check` aprovou os dois scripts operacionais alterados. As jornadas operacionais completas e as suítes de backend ficaram fora da validação dirigida.
- `npm run build` e `git diff --check` concluíram com sucesso. O build manteve o aviso de tamanho do pacote inicial, de 959,50 kB para um limite de aviso de 500 kB.

Sem impedimentos para a entrega.
