# SIBRAPS — Registro global de óbito e padronização visual

## Arquitetura anterior

O cadastro único identifica a pessoa. Cada vínculo assistencial mantém seu estado, sua unidade canônica e sua trilha. O comando de encerramento local recusava o motivo de óbito. A agenda, os grupos e o cadastro local já coordenavam escritas pela trava da identidade. As pendências de frequência tratavam proveniência e resolução de conflitos entre fatos. O sininho já existia no cabeçalho. A entrega técnica RF26 e a trilha clínica tinham finalidades distintas da caixa individual de notificações.

## Modelo e migração

A migração aditiva `V33__registro_global_obito.sql` cria o diário de eventos, a referência ao registro ativo, o encerramento de solicitações, o registro dos efeitos assistenciais, as revisões de frequência com suas decisões e as notificações por destinatário. O diário guarda paciente, responsável, unidade, instante, operação, justificativa, fonte e data efetiva quando conhecida. A referência ativa pode ser removida por correção. O evento original e os efeitos registrados continuam disponíveis. Os vínculos conservam os estados assistenciais anteriores.

A ferramenta de migração H2 aceita `--obito-global` após a V32. A validação de inicialização operacional exige as estruturas da V33. As migrações anteriores foram preservadas. As validações usaram somente bancos H2 sintéticos isolados.

## Operação e autorização

| Ator de unidade vinculada | Operações disponíveis |
| --- | --- |
| Administrador | Registro direto, análise de solicitações da sua unidade, aprovação ou rejeição justificada, revisão de frequências da unidade e correção justificada do registro global. |
| Profissional | Solicitação, acompanhamento das próprias solicitações e consulta à condição global. |
| Recepção | Consulta à condição global e recebimento de notificações. |

Cada comando resolve o vínculo na lotação atual e verifica o perfil no backend. A leitura devolve a condição global às unidades vinculadas, com detalhes da solicitação e da auditoria sujeitos ao escopo da unidade e ao papel do usuário. A data efetiva e o instante de registro têm campos distintos. A fonte, a justificativa e o aceite explícito dos efeitos são validados. A data exata desconhecida fica sem valor de data. As demais opções de encerramento continuam locais.

A solicitação isolada registra somente o pedido e suas notificações. Uma aprovação ou um registro direto confirma o óbito. Pedidos abertos supersedidos pela confirmação recebem encerramento próprio, sem repetir os efeitos. Cada solicitação admite um único encerramento. O identificador da submissão protege contra o reprocessamento do mesmo comando.

## Efeitos assistenciais e revisão

- A projeção operacional aplica a condição de óbito às unidades vinculadas. O paciente sai da população ativa, da busca ativa e dos alertas de visita. Novos vínculos, reservas, remarcações, inscrições e reativação convencional são bloqueados enquanto a condição estiver ativa.
- Reservas canônicas futuras sem frequência são canceladas pelo estado de reserva já existente. O motivo fica registrado por atendimento, e o horário é liberado. Reservas realizadas e frequências anteriores permanecem preservadas.
- Nas sessões futuras, encerram-se somente as inscrições do paciente e registra-se o efeito individualmente. Os participantes restantes e a sessão continuam conforme a composição e a situação existentes.
- Os registros conclusivos de frequência individual e coletiva com origem comprovada e data posterior à data efetiva conhecida geram revisão na unidade do fato. A data do próprio dia do óbito e a data desconhecida ficam fora da seleção retroativa. Os fatos brutos permanecem no histórico. A contribuição em revisão fica inconclusiva. Uma decisão administrativa justificada pode desconsiderar a contribuição ou reverter a desconsideração.
- A correção registra um novo evento, remove a referência ativa e recupera a projeção de cada vínculo a partir de seu estado local. As decisões clínicas já tomadas continuam válidas. Revisões ainda abertas perdem aplicabilidade com a correção, preservando seu histórico. A correção dispensa restauração automática de reservas e inscrições. Fechamentos históricos permanecem preservados.

## Notificações e integridade

Pedidos novos vão à administração da unidade solicitante. A decisão é comunicada ao profissional solicitante. Confirmação e correção vão aos três perfis de todas as unidades vinculadas, inclusive às unidades com vínculo local encerrado. A mensagem contém o tipo do evento, o nome do paciente e uma ação para consultar o registro autorizado. Cada destinatário tem leitura individual e contador próprio. Nenhuma entrega externa é usada.

A confirmação e a correção usam o mesmo lock por identidade dos escritores assistenciais. A ordem de bloqueio segue identidade, ator, vínculos, grupos, sessões e agenda. Estado global, efeitos, encerramentos, revisões e notificações são persistidos na mesma transação. A auditoria preserva o encadeamento dos eventos e os estados anterior e resultante quando aplicáveis. Conflitos de solicitação, confirmação e correção retornam uma resposta de conflito com orientação para consultar o registro novamente quando cabível. A proveniência do atendimento ou da sessão limita a revisão à unidade competente.

## Interface e arquivos

- Backend em `backend/buscaativa/src/main`. O controlador `ObitoGlobalController` expõe os comandos e as leituras. `RegistroObitoGlobalService`, `EfeitosObitoGlobal`, `EstadoObitoGlobal` e `NotificacoesObitoService` concentram o fluxo. A V33, a ferramenta e a validação de schema ficam no pacote de migração. Os consumidores alterados abrangem cadastro local, agenda, grupos, histórico manual, DTOs, indicadores, prontuário e relatórios.
- Frontend em `frontend/sentinela-pet/src/app`. Detalhes do paciente receberam os diálogos de solicitação, confirmação e correção. Pendências clínicas têm uma seção de óbito com solicitações e revisões distintas. O cabeçalho exibe notificações e leitura individual.
- Os nomes de unidades vêm da unidade efetiva do vínculo. Os códigos persistidos continuam válidos para autorização, filtros e rastreabilidade. Os contêineres das páginas autenticadas compartilham a largura e o recuo do layout. Formulários mantêm limites internos, e a tela de login preserva sua apresentação.
- Validação em `EscritoresLocaisHttpTests`, `ModeloVinculoOperacionalTests`, nas suítes direcionadas existentes do Angular e em `frontend/sentinela-pet/scripts/validacao-manual-operacional.mjs`.

## Testes e builds

| Verificação | Resultado |
| --- | --- |
| Maven com Java 21 | JAR Spring Boot gerado. Passaram 94 testes distintos entre o aceite de óbito e a regressão de escritores locais, auditoria da busca ativa, persistência de indicadores e modelo operacional. O aceite confirmou isolamento entre duas USFs e um CAPS, estados locais distintos, revisão individual e coletiva, exclusão do próprio dia, leitura individual, rollback por falha de notificação e concorrência de confirmações com nova reserva. |
| Angular | 44 testes direcionados em 8 arquivos passaram. |
| Build Angular de produção | Concluído. O aviso de orçamento inicial permaneceu, com 965,38 kB para o limite de aviso de 500 kB. |
| Jornada Chromium com backend operacional | Passaram 13 fases de regressão e 2 de aceite na mesma base sintética, em execuções de validação e continuação. A jornada cobriu solicitação, aprovação, leitura no sininho em outra unidade e correção. A conferência de alinhamento percorreu 26 rotas a 1.280 e 390 px, com o menu aberto e fechado. |

## Limitações e pendências

A revisão de frequências depende de origem comprovada. Registros antigos com origem não determinável ou sem estado canônico seguem a conferência preexistente. A migração não pressupõe que antigos estados locais de óbito sejam confirmação global. A validação visual foi realizada no Chromium. Leitor de tela, aparelho físico e outros navegadores ficam pendentes.

## Commit final

O commit final reúne este relatório e o pacote de alterações. Para obter o SHA completo, consulte o histórico da branch. [Histórico do relatório](https://github.com/LizReis/SIBRAPS-testagem/commits/refino-ui-validacao-manual-2/docs/registro-global-obito-padronizacao-visual.md)
