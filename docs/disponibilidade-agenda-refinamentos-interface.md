# SIBRAPS — Disponibilidade da agenda e refinamentos de interface

Pacote aplicado à branch `refino-ui-validacao-manual-2`, a partir de `b319e9ebc14ecc4b3c658f5d2748e981abee06f5`.

## Diagnóstico e ajustes

| Área | Causa e correção |
| --- | --- |
| Sininho | O painel ficava no DOM e sua visibilidade dependia do atributo `hidden`, sujeito à regra global de exibição de `section`. A caixa agora só é renderizada quando aberta. O sininho, um clique externo, Escape e a navegação fecham a caixa. Escape devolve o foco ao sininho quando ele estava na área de notificações. A consulta e o contador continuam ativos com a caixa fechada. |
| Formulários | As ações de Novo Agendamento e do formulário de grupo estavam fora da coluna principal. Os botões foram movidos para baixo do último card dessa coluna. Cadastro de pacientes, cadastro de profissionais e configuração da agenda já mantinham suas ações junto ao formulário e conservaram a estrutura. |
| Correção de frequência | A Agenda apresentava a revisão em um formulário no topo. O diálogo nativo compartilhado mostra paciente, profissional, data, horário e a transição de frequência. Exibe erro no próprio diálogo, protege o envio, exige a justificativa existente e restaura o foco ao fechar e após a releitura do atendimento corrigido. A regularização de reserva cancelada usa o mesmo diálogo e conserva suas opções. A correção coletiva já tinha fluxo próprio com diálogo e foi preservada. |
| Registro de óbito | O componente e as regras de óbito foram preservados. A confirmação global continua desmarcada ao abrir e precisa ser marcada explicitamente antes do envio. |

## Calendário e validação temporal

- Novo Agendamento e Remarcação consultam a disponibilidade por intervalo. O backend retorna a data corrente da operação e, para cada dia, a situação e a quantidade de vagas. O período aceita até 62 dias. Nenhum dado identificável de paciente integra a resposta.
- A consulta carrega em lote a configuração semanal, as exceções, os bloqueios, a ocupação e os horários de sessão do profissional. A capacidade disponível corresponde ao menor valor entre o saldo do turno e a quantidade de horários futuros livres na grade. As vagas do dia, os horários e as sugestões de remarcação usam a mesma projeção. As consultas respeitam a unidade e as permissões do profissional.
- O calendário diferencia dias passados, dias com vagas, dias sem vagas e dias sem atendimento configurado. Símbolos, contagem, legendas e rótulos acessíveis complementam as cores. Uma falha de consulta tem mensagem e nova tentativa. Trocar de profissional limpa data, turno e horário. A seleção de um dia consulta o saldo atual dos turnos.
- A criação e a remarcação verificam o destino usando o `Clock` institucional. O horário precisa ser estritamente posterior ao instante atual. A validação usa as travas já existentes de paciente e profissional e mantém o versionamento. Se a oferta mudar antes da confirmação, a tela atualiza a disponibilidade e solicita nova escolha. Registro de frequência, correções e revisões históricas permanecem em seus fluxos existentes.

## Arquivos

- Backend em `backend/buscaativa/src/main/java`. Rota no `ConsultasVinculoController`, consultas e validação em `AgendamentoServiceImpl` e `DtosAssistenciaisLocaisEnsaioService`, projeções em `AgendamentoRepository` e `ConflitosAgendaAssistencialRepository`.
- Frontend em `frontend/sentinela-pet/src/app`. Alterações em `pages/novo-agendamento`, `pages/agenda`, `pages/agendar-grupo-terapeutico`, `shared/header` e `services/agendamento-service.ts`.
- Testes em `EscritoresLocaisHttpTests`, nos componentes Angular atingidos e nos roteiros `validacao-manual-operacional.mjs` e `etapa8-10-integracao.mjs`. Os lançadores de ensaio reutilizam o relógio sintético controlado.

## Evidências

| Validação | Resultado |
| --- | --- |
| Java 21 e Maven | JAR Spring Boot gerado. Passaram 54 testes distintos, incluindo aceite HTTP, regressão de grade e remarcação. Foram verificados acesso entre unidades, horário anterior e exato, criação futura, conflito por capacidade, liberação após cancelamento, remarcação e correção histórica. |
| Angular | 29 testes direcionados em 5 arquivos passaram. |
| Build de produção Angular | Concluído. O aviso de orçamento inicial permaneceu, com 986,45 kB para o limite de aviso de 500 kB. |
| Chromium com backend operacional | Passaram 17 fases distintas em execuções de validação e continuação sobre a mesma base sintética. O calendário, a navegação entre meses, o alinhamento dos botões em 1.280 e 390 px, a correção nos dois sentidos com retorno de foco e recálculo, a leitura individual, a abertura manual do sininho e os fluxos de óbito foram verificados. A regressão de layout percorreu 26 rotas com o menu aberto e fechado. |

## Limitações

A disponibilidade é informativa. A confirmação ainda pode ser recusada por capacidade, concorrência, conflito específico do paciente ou porque o horário se tornou passado. A validação visual usa dados sintéticos no Chromium. Leitor de tela, aparelho físico e outros navegadores ficam pendentes.

## Commit final

O commit que introduz este relatório contém o pacote completo. [Histórico do relatório](https://github.com/LizReis/SIBRAPS-testagem/commits/refino-ui-validacao-manual-2/docs/disponibilidade-agenda-refinamentos-interface.md)
