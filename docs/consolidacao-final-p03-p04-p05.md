# Consolidação final do SIBRAPS — P03, P04 e P05

| Identificação | Valor |
| --- | --- |
| Repositório | `LizReis/SIBRAPS-testagem` |
| Branch | `refino-ui-validacao-manual-2` |
| Commit inicial | `287c9a46e94bc3bdf443de5ff3b5a1abccb3b489` |
| Commit final | `git log --format=%H --diff-filter=A -1 -- docs/consolidacao-final-p03-p04-p05.md` identifica a publicação deste relatório. [Histórico do arquivo](https://github.com/LizReis/SIBRAPS-testagem/commits/refino-ui-validacao-manual-2/docs/consolidacao-final-p03-p04-p05.md) |
| Data | 2 de dezembro de 2026 |
| Escopo | Inicialização de demonstração, documentação, regressão e preparação da entrega |

## Inicialização

A regra de host do Vite protege o servidor de desenvolvimento antes do Angular carregar. O proxy existente mantém `changeOrigin: false` e encaminha caminhos relativos `/api` para `http://127.0.0.1:8080`. Preservar o `Host` não torna o salto HTTP interno equivalente à origem HTTPS pública. O navegador pode enviar `Origin: https://<codespace>-4200.<domínio>`, e o Spring precisa reconhecer essa origem quando faz a validação CORS. O script anterior só gerava a origem do Codespaces, quando detectado, e exigia a configuração externa do host Vite, da senha e da chave. O HTTP 403 de origem recusada e o HTTP 403 de autorização são diagnósticos diferentes.

`scripts/ambiente-demonstracao.sh` deriva o mesmo host exato para os dois lançadores e verifica as portas. O lançador do backend valida JDK e senha antes do Maven, solicita a senha sem eco em terminal interativo e gera 32 bytes aleatórios por OpenSSL apenas quando falta a chave. Quando foi fornecida uma chave, o script exige Base64 canônico compatível e a política existente do backend aplica as demais validações. As origens locais são configuradas por padrão, com a origem encaminhada acrescentada no Codespaces. Valores explícitos de CORS são preservados. O lançador do Angular verifica Node e dependências instaladas, autoriza o host via variável suportada pelo Vite e continua usando o proxy existente. O modo local usa loopback.

Comandos a partir da raiz:

```bash
bash backend/buscaativa/scripts/validacao-manual.sh
bash frontend/sentinela-pet/scripts/iniciar-dev.sh
```

Use dois terminais. O [README](../README.md) detalha pré-requisitos, contas sintéticas, variáveis, portas e solução de problemas. No Codespaces, a porta 4200 deve ser encaminhada como **Private**. O backend continua em loopback na porta 8080. Reiniciar o backend cria um banco sintético independente. Perfis, migrations, regras assistenciais e sincronização normal das USFs mantêm a configuração anterior. O modo explícito `--ci` reutiliza a resposta sintética já existente para o SUS.

Os lançadores usam `CODESPACE_NAME` e `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN` no Codespaces. O backend lê `SIBRAPS_DEV_FIXTURE_PASSWORD`, `JWT_SECRET_BASE64` e `SIBRAPS_CORS_ALLOWED_ORIGINS`. Em um terminal local interativo, o prompt fornece a senha e o lançador prepara a chave e as origens padrão. Em ambiente não interativo, a senha deve estar no ambiente. O frontend configura `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` apenas no Codespaces.

## Validação

Ambiente Linux com JDK 21.0.13, Maven 3.9.15 via Wrapper 3.3.4, Node.js 22.23.5 e npm 11.6.2 para Angular, Bash 5.2.37, Git 2.52.0, OpenSSL 3.5.7 e Chromium 156. As jornadas Playwright locais foram executadas com Node.js 24.22.1. A simulação de Codespaces envia host e origem controlados ao Vite. Ela não valida TLS, visibilidade da porta ou autenticação da plataforma em um Codespace real. A tentativa separada de consulta ao SUS recebeu HTTP 403 do proxy de saída antes de alcançar a API pública.

| Execução | Resultado |
| --- | --- |
| Backend `bash mvnw -B -ntp verify` | 1.460 aprovados em 135 classes, sem falhas, erros ou testes ignorados. JAR Spring Boot gerado. Inclui `AgendaGridTests` (33), `AgendaConcurrencyTests` (18), `AgendaRescheduleTests` (10) e `UsfSincronizacaoTests` (3) |
| `bash mvnw -B -ntp -Dtest=AgendaConcurrencyTests,SpecificCorrectionIndicatorTests,HistoricalAttendanceReviewTests,PersistenciaIndicadoresLocaisIntegrationTests test` | 113 aprovados, sem falhas ou erros. O teste de cancelamento versus criação passou a usar a data futura da fixture. Os cenários de remarcação ajustaram o relógio de teste para reservar antes e registrar a frequência depois do horário |
| JAR de produção `bash mvnw -B -ntp -DskipTests package` | Gerado após a correção da fixture, em execução de empacotamento separada |
| Concorrência opt-in `bash mvnw -B -ntp -Dtest=ReconciliationConcurrency61Characterization test` | 12 aprovados, sem falhas ou erros |
| Angular `npm test -- --watch=false` | 263 aprovados em 44 suítes, sem falhas |
| Angular `npm test -- --watch=false --configuration ensaio --include=src/app/services/contrato-clinico-integrado.spec.ts` | 6 aprovados na configuração de ensaio, contabilizados separadamente |
| `npm run build` e `npm run build -- --configuration ensaio` | Ambos concluíram. O build padrão registrou 967,20 kB iniciais e manteve o aviso do limite de 500 kB |
| `etapa8-9-browser.mjs` com build padrão | 5 cenários Chromium aprovados após incluir fixtures de leitura para notificações e solicitações de óbito. A verificação de chamadas sem fixture foi preservada |
| `node scripts/etapa8-10-integracao.mjs <build-ensaio> <evidencias>` | 32 fases Chromium aprovadas com Spring Boot e banco H2 sintético, sem mocks HTTP. Sem erros JavaScript não tratados ou respostas 5xx nas chamadas da interface |
| `validacao-manual-operacional.mjs` com build padrão e lançador `--ci` | 20 fases aprovadas com banco sintético e Flyway até V33, incluindo login, vínculos, agenda profissional, frequência, revisões, óbito, notificações e layout |
| Pré-validação dos lançadores | Senha ausente em ambiente não interativo, senhas inválidas, chave inválida e host malformado rejeitados. Chave e origem explícitas foram preservadas com Maven substituído por fixture, que também comprovou geração efêmera e prompt sem eco. Os lançadores detectaram portas ocupadas |
| Proxy com backend real e dados sintéticos | Host permitido e local retornaram 200. Host externo retornou 403 no Vite. Origem externa retornou 403 CORS. Login e consulta autenticada funcionaram nos dois modos. A API recusou ausência de token e perfil sem autorização. O console H2 permaneceu bloqueado |
| Verificações estáticas | `bash -n`, `node --check` e `git diff --check` passaram. A senha sintética esteve ausente dos logs inspecionados |

Os roteiros de navegador aceitam Chromium do sistema quando informado. A opção padrão do Playwright na CI permanece. As contagens acima correspondem às respectivas execuções, sem somar testes possivelmente repetidos.

As execuções de diagnóstico Maven expuseram fixtures que tentavam reservar ou remarcar um horário já passado no relógio do cenário. A primeira foi interrompida após registrar 11 ocorrências em quatro suítes. A próxima concluiu 1.460 testes e encontrou nove reprovações pelo mesmo motivo em `CanonicalAppointmentTests`, `RiskVisitRealFlowTests` e `ModeloVinculoOperacionalTests`. Os ajustes temporais também abrangem `AgendaConcurrencyTests`, `ClosedDayAgendaClock`, `SpecificCorrectionIndicatorTests`, `HistoricalAttendanceReviewTests` e `PersistenciaIndicadoresLocaisIntegrationTests`. As asserções de disponibilidade, concorrência, frequência e efeitos nos indicadores permanecem nas suítes.

Na jornada integrada, a compilação Maven durante uma execução reiniciou o servidor do ensaio pelo DevTools. As execuções locais seguintes usaram o servidor isolado sem reinício automático. Os seletores foram alinhados aos rótulos atuais das revisões clínicas e à seleção de registros distintos do mesmo usuário. A comparação da auditoria passou a verificar também os nomes legíveis que a consulta acrescenta aos dados técnicos do encaminhamento. O roteiro do CAPS agora ajusta o relógio antes de consultar a oferta e avança para registrar a frequência. As asserções HTTP de permissão, isolamento e integridade foram mantidas.

## Continuidade

A regressão usa as suítes existentes de grade, disponibilidade, capacidade, concorrência, remarcação, frequência e isolamento. O código operacional e as migrations permanecem iguais ao commit de referência. As etapas assistenciais, registro de óbito, autonomia profissional e refinamentos visuais continuam na branch. Consulte os relatórios de [agenda P03–P05](correcao-agendamentos-p03-p04-p05.md), [encerramento da etapa 6](etapa6-parecer-encerramento.md), [regressão da etapa 9](etapa9-relatorio-final.md), [óbito global](registro-global-obito-padronizacao-visual.md) e [diálogos e status](padronizacao-modais-status-usuarios.md).

- **P06–P16** O relatório de P03–P05 registra esses itens fora de seu escopo. A revisão atual mantém os relatórios das etapas que trataram temas relacionados. Sem revalidação individual dos critérios originais, não se atribui encerramento em bloco.
- **Q01–Q04** Os sintomas históricos de título, injeção de `ActivatedRoute`, fixture de detalhe e requisições não tratadas a `/api/usuarios/me` não se reproduziram. A suíte Angular atual passou com 263 testes e zero rejeições assíncronas. [Diagnóstico anterior](etapa3-permissoes-justificativas-auditoria.md)
- **Desenvolvimento posterior** Revogação central de JWT e limitação de tentativas de login, ocorrências residuais de dependências de desenvolvimento registradas na Etapa 9, orçamento do bundle Angular, transporte externo do RF26 e nomenclatura de exportações que o backend gera.
- **Homologação e infraestrutura** Revisão com preceptoras, dispositivos físicos e leitores de tela, banco definitivo, desempenho e concorrência em infraestrutura representativa, marco institucional dos indicadores, lacunas sem evidência histórica e autoria inconclusiva de sessões antigas.

## Integração e restauração após autorização

A `main` consultada aponta para `db4fec3cc1a10d1085905886596053a796da7062`, ancestral da branch de trabalho. Com este pacote, a branch de trabalho fica 12 commits à frente e zero atrás. A simulação `git merge-tree --write-tree` sobre as referências verificadas não encontrou conflitos. Revalide a comparação antes de abrir o PR.

A CI integral existente responde a PR para `main`, push na `main` e despacho manual. A consulta às permissões do Actions retornou HTTP 403 para a credencial disponível. Uma conta com permissão pode executar `gh workflow run ci.yml --ref refino-ui-validacao-manual-2` ou selecionar a branch em **Actions → SIBRAPS CI → Run workflow**. Use o SHA de publicação para localizar o resultado em [execuções da CI na branch](https://github.com/LizReis/SIBRAPS-testagem/actions/workflows/ci.yml?query=branch%3Arefino-ui-validacao-manual-2).

```bash
sha=$(git log --format=%H --diff-filter=A -1 -- docs/consolidacao-final-p03-p04-p05.md)
gh run list --workflow ci.yml --commit "$sha" --json databaseId,url,status,conclusion
```

1. Após autorização, confirme o HEAD da `main` e crie uma referência de backup desse SHA imediatamente antes da integração.
2. Abra o PR de `refino-ui-validacao-manual-2` para `main`, confira os checks obrigatórios e conclua a revisão. Confirme a proteção da branch e eventuais automações externas antes do merge.
3. Faça o merge autorizado e execute a regressão na `main` integrada. Registre o SHA que efetivamente passou.
4. Aponte a branch `backup-p03-p05-validado` e a tag anotada `sibraps-p03-p05-validado` para esse SHA validado. Verifique a branch e o alvo dereferenciado da tag. Proteja as referências contra atualizações e exclusões indevidas com as permissões aprovadas.
5. Para recuperar a versão, parta da referência em um checkout separado. Para reintroduzir correções na `main`, use um PR revisado. Preserve commits posteriores sem redefinir ou forçar a branch publicada.

## Parecer

**APROVADA COM RESSALVAS.** A regressão local, os builds e as três jornadas Chromium passaram. As verificações de proxy, autenticação e isolamento foram feitas com dados sintéticos. A revisão pode prosseguir com a execução da CI remota, a conferência no Codespaces real e a avaliação da consulta pública do SUS em uma rede com acesso à API. A homologação institucional e de infraestrutura permanece pendente.

## Correção pontual após a CI inicial

Na execução `47014380922`, o backend Java 21, a suíte Angular completa e o contrato experimental passaram. O job Build Angular falhou na fase “sininho fecha por ação externa e navegação sem alterar o contador”, quando o teste leu `null` em vez de `"false"` no `aria-expanded`. [Execução e jobs](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/47014380922)

Com o build padrão e dados sintéticos, a inspeção imediatamente anterior à primeira escrita do atributo mostrou um único botão “Notificações”, já visível, ainda sem `aria-expanded`. O Angular aplicou `"false"` na sequência. Na reprodução local, a leitura pontual do Playwright já encontrou `"false"`, mas a inspeção demonstrou o intervalo em que o botão satisfazia a espera por visibilidade e o atributo ainda estava ausente.

O roteiro `frontend/sentinela-pet/scripts/validacao-manual-operacional.mjs` passou a esperar o mesmo botão visível com a correspondência exata de `aria-expanded`, dentro do limite já definido na página. A mesma checagem protege a outra leitura imediata do sininho. A validação final do menu lateral exige o valor inicial esperado para cada largura e os valores exatos após abrir e fechar. O componente Header e o backend ficaram fora do diff.

`node --check scripts/validacao-manual-operacional.mjs` e `git diff --check` passaram. `npm test -- --watch=false --include=src/app/shared/header/header.spec.ts` aprovou o teste direcionado do Header. A jornada operacional do build padrão passou nas 19 fases habilitadas pela configuração da CI e, com o relógio sintético configurado, nas 20 fases declaradas. Ambas passaram pelo sininho, pela solicitação, notificação e correção de óbito, e pela última verificação de layout. A validação local reutilizou o build padrão porque a alteração afeta somente o roteiro. A suíte local de backend desta consolidação foi preservada como evidência.

**Parecer atualizado:** o impedimento de sincronização foi resolvido na validação local. A recomendação permanece **APROVADA COM RESSALVAS**, condicionada aos checks da CI do commit corrigido. As ressalvas de homologação registradas anteriormente continuam aplicáveis.

O comando abaixo identifica o commit que introduziu esta correção e consulta o identificador, o link e a conclusão da CI desse SHA. [Histórico da CI na branch](https://github.com/LizReis/SIBRAPS-testagem/actions/workflows/ci.yml?query=branch%3Arefino-ui-validacao-manual-2)

```bash
sha=$(git log --format=%H -1 -S '## Correção pontual após a CI inicial' -- docs/consolidacao-final-p03-p04-p05.md)
gh run list --workflow ci.yml --commit "$sha" --json databaseId,url,status,conclusion
```

## Regressão pós-merge e estabilização da jornada operacional (PR #4)

A execução [47023713439](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/47023713439), no commit integrado `1e59e0b0b6e421eb3908bf485049026e40a39956`, registrou 1 erro em 1.460 testes Java: `CancellationMigrationPersistenceTests` calculou a data da exceção como 05/12/2026, que já existia para o mesmo profissional e turno na fixture legada. A restrição de unicidade funcionou. O commit `94885251aa351d5a104c54b127935d16c99028e7` fixou o relógio sintético em 09/12/2026 às 12h (Bahia), evitando a colisão sem modificar regras operacionais, migrations ou asserções. A CI [47025120854](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/47025120854) passou integralmente.

A execução do [PR #4, 47027696779](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/47027696779), aprovou backend, concorrência, Angular e contrato experimental. Na jornada operacional com build padrão, a fase de texturas da agenda leu contador 0 em vez de 1. A inspeção do método `carregarAgenda` confirma que o vetor é limpo antes da consulta assíncrona; o resumo está presente inclusive durante o carregamento. O log é compatível com leitura prematura, mas a confirmação experimental da causa depende de nova execução.

O roteiro agora aguarda a resposta HTTP 200 com período exato de 25/11/2026 e sem filtro profissional, verifica a reserva criada e o total de reservas agendadas, aguarda o cartão e o contador exato na interface e mantém a asserção original. A revisão preventiva também sincroniza o período dos relatórios com a resposta, verifica a existência do campo de referência antes de testar sua habilitação, aguarda a opção de horário livre antes da checagem negativa, aguarda o menu e os estados exatos do sininho antes das verificações de ausência e foco e verifica a presença prévia do contador de notificações antes de testar seu desaparecimento. Não há sleeps nem aumento de timeout. Somente o roteiro de testes e este relatório foram alterados.

A alteração foi preparada por revisão estática dos fontes e logs do GitHub; a execução real do roteiro e a regressão integral dependem dos checks do PR. Não se declara aprovação antes dessa evidência.
