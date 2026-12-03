# SIBRAPS — Refino visual da segunda validação manual

O pacote parte de `f1d2d3e85c7c15ba66401e16ce4f2af9bbf34729`, da branch `correcao-pos-merge-validacao-manual`. O commit final de código é `4382e037a46909e4560c1ec6eb453351a390b0ac` na branch derivada `refino-ui-validacao-manual-2`. O commit deste relatório registra as evidências.

## Ajustes

| Área | Alteração |
|---|---|
| Agenda | As vistas Dia, Semana e Mês, o resumo e a legenda reutilizam os mesmos marcadores de cor e textura para reserva e frequência. Os rótulos permanecem visíveis fora da trama e os totais mantêm as categorias anteriores. “Não registrada” e “Não confirmada” têm padrões distintos. |
| Busca ativa e Auditoria | O painel conserva os indicadores e as ações operacionais dos alertas. O link administrativo **Ver auditoria** abre a trilha detalhada na nova página, abaixo de **Pendências clínicas** no menu. A página apresenta consultas, visualizações e encaminhamentos da busca ativa, consulta as ocorrências de entrega de alertas (RF26) por data e aponta para as trilhas por registro já existentes. |
| Pendências clínicas | Totais em cards, filtros alinhados, cabeçalhos de coluna explícitos, decisão separada de aplicação, paginação com total de páginas e estados de consulta, erro e vazio. A tabela rola dentro do próprio card em telas estreitas e o detalhe recebe foco ao selecionar uma solicitação. |
| Adicionar sessão ao grupo | Modal com data, horário opcional e orientação sobre ocorrência extra, recorrência e gerenciamento de participantes. Os estados de envio e conferência continuam vinculados à operação existente. |
| Configurar acompanhamento | Modal com campos de modalidade e profissional, indicação de consulta de referências, ajuda para a opção sem referência e estados de gravação. Os dois modais compartilham a mesma apresentação e usam foco e fechamento pelo teclado em diálogo nativo. |

As páginas administrativas usam a autorização administrativa existente. As consultas e gravações continuam usando os contratos que já atendiam a esses fluxos.

## Arquivos

- Agenda e regressões em `src/app/pages/agenda`.
- Resumo operacional em `src/app/pages/painel/busca-ativa-local.*`. Página administrativa em `src/app/pages/auditoria`, rota em `app.routes.ts` e menu em `shared/sidebar`.
- Estilos e template de Pendências em `src/app/pages/pendencias-clinicas` e apresentação administrativa compartilhada em `shared/admin-page.css`.
- Templates dos modais, atualização do estado de referências em `detalhe-paciente.ts` e apresentação/foco compartilhados em `shared/ui-dialog.css` e `shared/ui-dialog.ts`.
- Cenários de navegador em `scripts/validacao-manual-operacional.mjs` e adaptação do cenário RNF17 em `scripts/etapa8-10-integracao.mjs`.

## Evidências

| Validação | Resultado |
|---|---|
| Java 21 e Maven `package -DskipTests` | Pacote Spring Boot gerado. |
| Angular | 250 testes em 43 arquivos e 6 testes do contrato HTTP experimental aprovados. |
| Builds Angular | `npm run build` e `npm run build -- --configuration ensaio` concluídos. O build padrão emitiu o aviso de orçamento inicial de 500 kB, com 988,69 kB gerados. |
| Chromium e backend operacional | Sete fases operacionais existentes passaram. Três verificações passaram na mesma base sintética, após o cadastro. Elas cobrem a textura nas três vistas da agenda e no resumo, a leitura da auditoria, o retorno do foco após Escape e os envios dos dois modais. |
| Jornada experimental anterior | 32 fases aprovadas no Chromium, incluindo o acesso à trilha RNF17 pela nova página. |
| Contraste | Cálculo das cores usadas nos marcadores da agenda entre 4,72:1 e 7,00:1. Texto das etiquetas em fundo liso com 11,91:1. |

## Limites da revisão

A revisão foi feita no Chromium, com capturas em 1.280 px e 390 px. Permanece pendente a conferência com leitor de tela e em dispositivo móvel físico.
