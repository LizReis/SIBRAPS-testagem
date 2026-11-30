# SIBRAPS — Atualização das interfaces, revisões clínicas e autonomia profissional

Branch `refino-ui-validacao-manual-2`, a partir de `55b4fe91d7291c792823e3e27613c45ba5699488`.

## Atualização assíncrona

Em Agendamentos, as respostas HTTP atualizavam propriedades convencionais sem marcar o componente para renderização no Angular zoneless. A leitura única dos parâmetros da rota também deixava a tela vinculada ao primeiro usuário quando o Angular reutilizava o componente. A página agora acompanha os parâmetros de rota, cancela as consultas anteriores e sinaliza ao Angular as mudanças de carregamento, erro, conteúdo e permissões.

A revisão das páginas internas cobriu carregamentos, pesquisas, filtros, gravações e retorno por navegação. Detalhes do usuário e do profissional, Histórico, Configuração da agenda, Novo Atendimento e o cabeçalho receberam os ajustes necessários de reatividade e cancelamento. A Agenda usa a data válida na URL ao retornar de um agendamento e continua descartando consultas anteriores do calendário. Os retornos de comandos no formulário de agendamento são associados à seleção que iniciou a operação. A revisão também corrigiu a apresentação de erros antes da primeira consulta nas páginas de revisão e auditoria clínica.

## Revisões clínicas

A página Revisões clínicas usa a mesma estrutura de cabeçalho, cartões, botões e estados das páginas administrativas. A tabela apresenta datas e horários em formato brasileiro, rótulos legíveis e referências técnicas em segundo plano. O formulário de justificativa fica em uma seção própria, com estado de seleção e confirmação. O botão Voltar conserva o vínculo na URL.

Duplicidades, resoluções de frequência, evidências de origem histórica e fila administrativa têm ações e áreas próprias. A reconciliação e as trilhas de correção compartilham o mesmo estilo. Na auditoria de correções, os identificadores disponíveis ficam em um detalhe expansível para rastreabilidade. A solicitação continua submetendo o vínculo e a versão da consulta ao servidor. Os fluxos de decisão, aplicação, reversão e auditoria continuam sujeitos às permissões existentes.

## Agenda profissional

Profissionais podem iniciar Novo Atendimento pela Agenda, pelo Início e pelas telas de detalhes e agendamentos de usuários elegíveis. O formulário fixa a conta profissional autenticada e consulta a própria oferta pelo calendário de disponibilidade. O reagendamento carrega a reserva original e volta para a data do sucessor.

A criação via API valida o perfil, a identidade e o vínculo local ativo com modalidade individual ou ambas para o profissional. A remarcação exige que a reserva original e o sucessor sejam da própria agenda. As consultas operacionais por identificador, sugestões, disponibilidade e horários respeitam a titularidade. A leitura do prontuário continua no escopo clínico do vínculo, com ações limitadas pelas permissões correspondentes. As guardas de data e horário estritamente futuros, óbito, conflito, capacidade, versão e concorrência continuam sendo executadas no servidor. Administração e recepção mantêm os fluxos existentes.

## Nomenclatura

Os textos da interface para pessoas acompanhadas usam Usuário ou Usuários. O cadastro de profissionais distingue contas de acesso. Os rótulos de cancelamento, títulos do histórico e mensagens do servidor usam a mesma nomenclatura. Nos erros, a adaptação vem depois da classificação e sanitização. A alteração de vocabulário preserva os códigos, os campos, as rotas e os contratos internos.

## Validação

| Verificação | Resultado |
| --- | --- |
| Backend com JDK 21 e Maven `package` | 28 testes passaram nas suítes `EscritoresLocaisHttpTests`, `FilaRevisaoProvenienciaIntegrationTests`, `ReconciliacaoEvidenciaClinicaTests` e `VerificacaoFatoRevisaoProvenienciaServiceTests`. O JAR foi gerado. |
| Frontend com Angular e Vitest | 204 testes passaram em 26 suítes direcionadas. A revalidação após os ajustes finais cobriu Agenda, Novo Atendimento, Agendamentos, Histórico, Grupos e as páginas da revisão clínica. O build de produção foi gerado. |
| Chromium com Playwright e backend local | 20 fases verificadas com contas e registros sintéticos, em desktop de 1280 px e celular de 390 px. Os trechos finais foram retomados na mesma base sintética para evitar repetir operações já concluídas. |
| Verificações estáticas | `git diff --check`, sintaxe dos três scripts de navegador e revisão dos textos visíveis dos templates Angular. |

O teste zoneless observa a tela sem disparar eventos de clique. Ele cobre carregamento, erro, permissões assíncronas e troca de rota enquanto a consulta anterior ainda está aberta. O teste HTTP cobre a criação e remarcação próprias, tentativas com profissionais da mesma unidade e de outra unidade, leitura indevida de reserva alheia, horário passado, capacidade, vínculo inativo e óbito. Também verifica cancelamento, registro e correção de frequência e as permissões de administração e recepção.

No Chromium, a navegação de Detalhes para Agendamentos exibiu o horário assim que os dados chegaram. A jornada de revisão clínica verificou a data brasileira, o retorno ao vínculo selecionado, a exigência de justificativa antes do envio, o acesso às resoluções e a consulta administrativa da origem. A Agenda retornou para a data da reserva remarcada e exibiu o estado cancelado após o comando. A jornada também cobriu as correções anteriores de histórico, pendências, auditoria, relatórios, inativação, notificações e registro de óbito.

## Limitações

O PDF e o Excel de Busca Ativa são gerados no backend e mantêm a nomenclatura antiga em partes do documento. O Angular apenas baixa esses arquivos. O pacote inicial do Angular ficou em cerca de 959 kB e gerou o aviso do limite de 500 kB.

## Arquivos alterados

- `backend/buscaativa/src/main/java/br/sibraps/modelovinculo/ConsultasVinculoController.java`
- `backend/buscaativa/src/main/java/br/sibraps/modelovinculo/EscritoresVinculoController.java`
- `backend/buscaativa/src/main/java/com/pet/buscaativa/services/impl/DtosAssistenciaisLocaisEnsaioService.java`
- `backend/buscaativa/src/main/java/com/pet/buscaativa/services/impl/FrequenciaIndividualLocalEnsaioService.java`
- `backend/buscaativa/src/main/java/com/pet/buscaativa/services/impl/ReservaIndividualLocalEnsaioService.java`
- `backend/buscaativa/src/test/java/com/pet/buscaativa/EscritoresLocaisHttpTests.java`
- `docs/atualizacao-interfaces-revisoes-autonomia-profissional.md`
- `frontend/sentinela-pet/scripts/etapa8-10-integracao.mjs`
- `frontend/sentinela-pet/scripts/etapa8-9-browser.mjs`
- `frontend/sentinela-pet/scripts/validacao-manual-operacional.mjs`
- `frontend/sentinela-pet/src/app/app.routes.ts`
- `frontend/sentinela-pet/src/app/auth/permissoes.ts`
- `frontend/sentinela-pet/src/app/pages/agenda/agenda.html`
- `frontend/sentinela-pet/src/app/pages/agenda/agenda.ts`
- `frontend/sentinela-pet/src/app/pages/agendamentos-paciente/agendamentos-paciente.html`
- `frontend/sentinela-pet/src/app/pages/agendamentos-paciente/agendamentos-paciente.spec.ts`
- `frontend/sentinela-pet/src/app/pages/agendamentos-paciente/agendamentos-paciente.ts`
- `frontend/sentinela-pet/src/app/pages/agendar-grupo-terapeutico/agendar-grupo-terapeutico.html`
- `frontend/sentinela-pet/src/app/pages/agendar-grupo-terapeutico/agendar-grupo-terapeutico.ts`
- `frontend/sentinela-pet/src/app/pages/auditoria-correcoes/auditoria-correcoes.html`
- `frontend/sentinela-pet/src/app/pages/auditoria-correcoes/auditoria-correcoes.ts`
- `frontend/sentinela-pet/src/app/pages/auditoria/auditoria.html`
- `frontend/sentinela-pet/src/app/pages/auditoria/auditoria.ts`
- `frontend/sentinela-pet/src/app/pages/cadastro-paciente/cadastro-existente.html`
- `frontend/sentinela-pet/src/app/pages/cadastro-paciente/cadastro-paciente.html`
- `frontend/sentinela-pet/src/app/pages/cadastro-paciente/cadastro-paciente.spec.ts`
- `frontend/sentinela-pet/src/app/pages/cadastro-paciente/cadastro-paciente.ts`
- `frontend/sentinela-pet/src/app/pages/cadastro-profissional/cadastro-profissional.html`
- `frontend/sentinela-pet/src/app/pages/configuracao-agenda/configuracao-agenda.ts`
- `frontend/sentinela-pet/src/app/pages/detalhe-grupo-terapeutico/detalhe-grupo-terapeutico.html`
- `frontend/sentinela-pet/src/app/pages/detalhe-grupo-terapeutico/detalhe-grupo-terapeutico.ts`
- `frontend/sentinela-pet/src/app/pages/detalhe-paciente/detalhe-paciente.html`
- `frontend/sentinela-pet/src/app/pages/detalhe-paciente/detalhe-paciente.spec.ts`
- `frontend/sentinela-pet/src/app/pages/detalhe-paciente/detalhe-paciente.ts`
- `frontend/sentinela-pet/src/app/pages/detalhe-profissional/detalhe-profissional.spec.ts`
- `frontend/sentinela-pet/src/app/pages/detalhe-profissional/detalhe-profissional.ts`
- `frontend/sentinela-pet/src/app/pages/historico-paciente/historico-paciente.html`
- `frontend/sentinela-pet/src/app/pages/historico-paciente/historico-paciente.spec.ts`
- `frontend/sentinela-pet/src/app/pages/historico-paciente/historico-paciente.ts`
- `frontend/sentinela-pet/src/app/pages/inicio/inicio.html`
- `frontend/sentinela-pet/src/app/pages/inicio/inicio.spec.ts`
- `frontend/sentinela-pet/src/app/pages/inicio/inicio.ts`
- `frontend/sentinela-pet/src/app/pages/novo-agendamento/novo-agendamento.html`
- `frontend/sentinela-pet/src/app/pages/novo-agendamento/novo-agendamento.spec.ts`
- `frontend/sentinela-pet/src/app/pages/novo-agendamento/novo-agendamento.ts`
- `frontend/sentinela-pet/src/app/pages/pacientes/pacientes.html`
- `frontend/sentinela-pet/src/app/pages/pacientes/pacientes.spec.ts`
- `frontend/sentinela-pet/src/app/pages/pacientes/pacientes.ts`
- `frontend/sentinela-pet/src/app/pages/painel/busca-ativa-local.html`
- `frontend/sentinela-pet/src/app/pages/painel/painel.html`
- `frontend/sentinela-pet/src/app/pages/painel/painel.spec.ts`
- `frontend/sentinela-pet/src/app/pages/painel/painel.ts`
- `frontend/sentinela-pet/src/app/pages/pendencias-clinicas/pendencias-clinicas.html`
- `frontend/sentinela-pet/src/app/pages/pendencias-clinicas/pendencias-obito.html`
- `frontend/sentinela-pet/src/app/pages/profissionais/profissionais.html`
- `frontend/sentinela-pet/src/app/pages/reconciliacao-paciente/reconciliacao-paciente.html`
- `frontend/sentinela-pet/src/app/pages/reconciliacao-paciente/reconciliacao-paciente.ts`
- `frontend/sentinela-pet/src/app/pages/relatorios/relatorios.html`
- `frontend/sentinela-pet/src/app/pages/revisoes-paciente/revisoes-paciente.html`
- `frontend/sentinela-pet/src/app/pages/revisoes-paciente/revisoes-paciente.spec.ts`
- `frontend/sentinela-pet/src/app/pages/revisoes-paciente/revisoes-paciente.ts`
- `frontend/sentinela-pet/src/app/services/erro-http.spec.ts`
- `frontend/sentinela-pet/src/app/services/erro-http.ts`
- `frontend/sentinela-pet/src/app/services/paciente/paciente-service.ts`
- `frontend/sentinela-pet/src/app/shared/apresentacao-revisao.ts`
- `frontend/sentinela-pet/src/app/shared/header/header.html`
- `frontend/sentinela-pet/src/app/shared/header/header.ts`
- `frontend/sentinela-pet/src/app/shared/nomenclatura-assistencial.ts`
- `frontend/sentinela-pet/src/app/shared/revisao-page.css`
- `frontend/sentinela-pet/src/app/shared/sidebar/sidebar.ts`

## Commit

O commit que publica o código e este relatório consta no [histórico deste arquivo na branch](https://github.com/LizReis/SIBRAPS-testagem/commits/refino-ui-validacao-manual-2/docs/atualizacao-interfaces-revisoes-autonomia-profissional.md).
