# SIBRAPS — Padronização dos modais e dos status dos usuários

Branch `refino-ui-validacao-manual-2`, a partir de `a3b8290992e1629800ba67d8dd160f0c6083c594`.

## Alterações

- **Detalhes do usuário** Reativar vínculo, Encerrar acompanhamento e Registrar busca ativa usam o diálogo compartilhado. Os formulários sinalizam os campos obrigatórios, bloqueiam as ações durante o envio e exibem os erros no próprio diálogo. A reativação tem o botão **Confirmar reativação**. O encerramento mantém as opções existentes e o acesso do profissional autorizado à solicitação de óbito.
- **Outros diálogos** A confirmação de exclusão na configuração da agenda, a exclusão de profissional e as confirmações de remoção de participante e de correção de frequência em grupo usam o mesmo padrão de cabeçalho, corpo, rodapé e foco.
- **Usuários** A coluna Usuário mostra nome, modalidade e status efetivo. Os sete estados existentes têm rótulos visíveis e cores próprias. Estados ausentes ou desconhecidos aparecem como **Não confirmado**. O frontend usa o status efetivo fornecido pela API, que já prioriza o óbito global e volta a refletir o vínculo após a correção. A classificação de risco continua em sua própria coluna.

## Arquivos modificados

Caminhos relativos a `frontend/sentinela-pet`.

- `src/app/pages/detalhe-paciente/detalhe-paciente.{html,css,ts}`
- `src/app/pages/detalhe-grupo-terapeutico/detalhe-grupo-terapeutico.{html,css}`
- `src/app/pages/detalhe-profissional/detalhe-profissional.{html,css,ts}`
- `src/app/pages/configuracao-agenda/configuracao-agenda.{html,css,ts}`
- `src/app/pages/pacientes/pacientes.{html,css,ts,spec.ts}`
- `src/app/shared/situacao-vinculo.ts` e `src/app/shared/ui-dialog.css`
- `scripts/validacao-manual-operacional.mjs`

## Validação

- 33 testes em cinco suítes direcionadas do Angular passaram.
- Chromium com dados sintéticos e API simulada confirmou Reativar vínculo e Encerrar acompanhamento a 1280 px e 390 px, campos obrigatórios, foco inicial e de retorno, fechamento por Escape e abertura da solicitação de óbito pelo profissional. A listagem mostrou os sete estados e a alternativa neutra, com as cores esperadas e a classificação de risco independente. A troca de status foi verificada em novas consultas simuladas.
- O build de produção do frontend, a sintaxe do script operacional alterado e `git diff --check` passaram. O build ainda emite o aviso de tamanho do pacote inicial.
- A jornada completa com persistência e as suítes de backend ficaram fora desta validação de frontend.
