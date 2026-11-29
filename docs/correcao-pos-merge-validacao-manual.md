# SIBRAPS — Correção da primeira validação manual pós-merge

Base `db4fec3cc1a10d1085905886596053a796da7062`. Branch `correcao-pos-merge-validacao-manual`. Pacote inicial `d831ec9fd23d8373fc0af076e8beed7ca7e9a74a`. Commit de código usado na regressão final `279e59e06d83d1dbf5bd6c54c590f1ac075d7d2e`. O commit documental registra os resultados.

## Causas e correções

| Problema | Causa confirmada e correção |
|---|---|
| Contratos divergentes no Codespaces | O frontend padrão já usa rotas operacionais em `/api`. O roteiro anterior ativava `test,dev,diagnostico-migracao`, o que excluía `ModeloVinculoConfig.Operacional` e carregava controladores legados. O novo lançador prepara um H2 em arquivo a partir do esquema sintético vazio V0, passa pela cadeia Flyway V1–V32 e inicia a aplicação real em loopback. O backend mantém `ddl-auto=validate`, guardas de esquema e JWT, com console H2 bloqueado. Os escritores e consultas test-only continuam na jornada experimental. |
| USFs indisponíveis | O roteiro anterior desativava o serviço SUS. Além disso, o coletor anterior podia entregar páginas parciais após erro e repetia inserções a cada carga. O lançador manual chama a integração pública. O adaptador filtra o município IBGE `292870`, consolida por CNES e só retorna uma coleta completa. A sincronização mantém o ID persistido, preserva os campos existentes quando a fonte omite valores e conserva os registros diante de indisponibilidade. O formulário distingue carregamento, falha e lista vazia, com nova consulta HTTP disponível. |
| Cadastro após busca exata | Uma resposta 404 genérica era tratada como ausência documental. A API agora distingue `PATIENT_NOT_FOUND`, e somente essa resposta transfere os documentos para campos vazios e move o foco para o cadastro. Uma rota indisponível ou conflito gera feedback próprio. O formulário também oferecia opções de referência territorial que a regra do primeiro cadastro recusava. A tela preenche a referência compatível com a lotação autenticada e desabilita as opções incompatíveis daquele campo. |
| Primeiro vínculo, lista e painel | O escritor operacional já registra identidade e primeiro vínculo na mesma transação, com a unidade canônica do ator. As referências cadastrais USF/CAPS seguem a validação existente. No contrato misturado, a leitura da lista não partia do mesmo modelo de vínculos usado pelo painel. Na aplicação operacional, a pesquisa, a lista, o painel, o início e a busca ativa usam projeções do vínculo local. A jornada verifica a reversão do cadastro quando a criação do vínculo é recusada, a presença imediata na lista e a ausência de vínculo clínico externo até confirmação explícita. |
| Seleção de pacientes | O formulário individual e o de grupos já consomem a pesquisa local do `PacienteService` quando o backend operacional é usado. Com o contrato correto, o paciente aparece após a gravação ou confirmação do vínculo. Uma falha técnica da consulta passa a ser exibida separadamente da ausência de resultados. O backend continua decidindo perfil, modalidade, elegibilidade e isolamento. |
| Pendências clínicas | A versão instalada de Bootstrap Icons contém `bi-clipboard` e `bi-exclamation`, mas não contém `bi-clipboard-exclamation`. A composição usa os dois glifos existentes. O perfil vem de `/api/usuarios/me`, o item segue abaixo de Relatórios e a rota e a API exigem administrador. A exclusividade administrativa coincide com o parecer da Etapa 8. [Parecer de pendências](etapa8-6-8-7-parecer-encerramento.md) |
| Símbolo do SIBRAPS | Login e menu lateral haviam trocado a ligatura `diversity_1` por `bi-people-fill`. O traçado oficial Material Symbols Outlined de 24 px foi recuperado, usado localmente nos dois pontos e marcado como decorativo ao lado do nome SIBRAPS. [Referência anterior](https://github.com/LizReis/SIBRAPS-testagem/commit/967d5162dd543ec9005608739128423903e75e30) · [Google Material Symbols](https://github.com/google/material-design-icons/blob/master/symbols/web/diversity_1/materialsymbolsoutlined/diversity_1_24px.svg) |

## Executar no Codespaces

Use Java 21, Node 22 e npm 11.6.2. No Codespace da branch de correção, abra dois terminais a partir da raiz do repositório. O lançador usa um diretório H2 temporário novo a cada execução, sem ler uma base existente. Mantenha apenas a porta **4200** encaminhada com visibilidade **Private** na aba **Ports**. A porta **8080** fica em loopback e é alcançada pelo proxy Angular.

No primeiro terminal, gere uma chave JWT e digite uma senha sintética de 16 a 72 bytes. Guarde a senha em um local privado para o login durante a sessão.

```bash
export JWT_SECRET_BASE64="$(openssl rand -base64 32)"
read -rsp 'Senha sintética da demonstração: ' SIBRAPS_DEV_FIXTURE_PASSWORD
printf '\n'
export SIBRAPS_DEV_FIXTURE_PASSWORD
bash backend/buscaativa/scripts/validacao-manual.sh
```

O script configura somente a origem HTTPS encaminhada de `4200` quando detecta o Codespaces. Em ambiente local, o Angular chama `/api` na mesma origem e encaminha internamente ao backend. Em caso de domínio encaminhado diferente, defina `SIBRAPS_CORS_ALLOWED_ORIGINS` com a origem HTTPS exata antes de iniciar o backend.

No segundo terminal, execute os comandos abaixo.

```bash
cd frontend/sentinela-pet
npm ci --strict-peer-deps
if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
  export __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS="${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
fi
npm start -- --host 0.0.0.0 --port 4200
```

Aguarde as migrations e a inicialização do backend antes de acessar a URL da porta 4200. Em execução local comum, abra `http://localhost:4200`. Encerre as duas sessões com Ctrl+C.

### Contas demonstrativas

| Perfil | Grupo A | Grupo B |
|---|---|---|
| Administrador | `administrador.a@test.local` | `administrador.b@test.local` |
| Profissional | `profissional.a@test.local` | `profissional.b@test.local` |
| Recepção | `recepcao.a@test.local` | `recepcao.b@test.local` |

Todas usam a senha efêmera definida no primeiro terminal. A e B usam, respectivamente, as duas primeiras USFs retornadas, ordenadas por nome. Sem uma primeira ou segunda USF disponível, o grupo correspondente usa CAPS AD ou CAPS II para permitir a validação do login e da navegação. O cadastro continua exigindo as referências territoriais do contrato, e nenhuma USF fictícia é incluída pelo lançador manual. A modalidade inicial é escolhida no formulário e gravada no vínculo da unidade autenticada.

## Arquivos e evidências

- **Lançamento e banco sintético.** `backend/buscaativa/scripts/validacao-manual.sh`, `ValidacaoManualOperacional.java`, `LegacyMigrationFixture.java` e `ModeloVinculoOperacionalTests.java`. As fixtures temporais foram alinhadas em `AgendaIntegritySupport.java`, `AttendanceCorrectionIntegrityTests.java`, `HistoricalAttendanceReviewTests.java` e `SpecificCorrectionIndicatorTests.java`.
- **API e persistência.** `AppConfig.java`, `SusApiAdapter.java`, `UsfSyncService.java`, `UsfReferenciaRepository.java`, `ConsultaCadastralExataService.java`, `CadastroNaoLocalizadoException.java`, `ResourceExceptionHandler.java` e `UsfSincronizacaoTests.java`.
- **Angular.** Componentes e specs em `cadastro-paciente`, seleção em `novo-agendamento` e `agendar-grupo-terapeutico`, login e sidebar, e `public/icons/sibraps.svg` com licença Apache 2.0.
- **Regressão.** `scripts/validacao-manual-operacional.mjs` e o workflow existente `cadastro-unico-diagnostico.yml` executam o build padrão sobre o backend operacional. O modo `--ci` fornece apenas USFs sintéticas à integração e um relógio fixo.

| Execução | Resultado |
|---|---|
| Maven `verify` e concorrência | 1.458 testes de backend e 12 testes adicionais da matriz de concorrência aprovados. Zero falhas, erros ou testes ignorados. |
| Angular padrão e contrato experimental | 244 testes Angular em 42 arquivos e 6 testes de contrato aprovados. |
| Builds e jornadas existentes | Builds padrão e experimental aprovados. Cinco cenários simulados e 32 fases da jornada anterior aprovados. O build padrão manteve o aviso de orçamento inicial de 500 kB e gerou 976,28 kB. |
| Jornada operacional do build padrão | Sete fases aprovadas com o backend operacional, migrations completas, USFs sintéticas controladas, três perfis e duas unidades. |
| Testes locais direcionados | 8 testes Java de USFs e conferência documental, 28 testes Angular de cadastro e menu e 93 testes Java na validação dirigida com fuso de JVM diferente do institucional. |
| Comando manual e encaminhamento local simulado | H2 chegou à V32. Login e pesquisa operacional retornaram 200, rota de ensaio retornou 404 e console H2 retornou 403. Vite e CORS aceitaram o host/origem configurados e recusaram os demais. O formulário informou lista vazia e ofereceu nova consulta. |

[Regressão consolidada #46204727444](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/46204727444) · [Jornada operacional](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/46204727444/artifacts/15287197342) · [Jornada experimental](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/46204727444/artifacts/15287366781) · [Cenários simulados](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/46204727444/artifacts/15287272087) · [Backend e concorrência](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/46204727444/artifacts/15286843622)

A primeira CI confirmou o frontend e o navegador. No Maven, a configuração
sintética de SUS da jornada foi descoberta por contextos de teste que já
possuíam seu próprio adaptador primário. A mesma execução cruzou a meia-noite
UTC, e algumas fixtures consultaram o dia do sistema, enquanto o relógio fixo
da aplicação conservou a data inicial. O perfil exclusivo da jornada da CI
isola seus beans e as fixtures afetadas passam a derivar a data do relógio que
o backend usa. As asserções e as regras de produção foram preservadas.
[Primeira execução](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/46204010302)

## Validação pendente

O acesso direto à API pública do SUS retornou bloqueio HTTP 403 do proxy de execução antes de alcançar o Ministério da Saúde. O lançador manual registrou indisponibilidade da integração, iniciou mesmo assim e retornou a lista vazia, sem substituir USFs públicas por fictícias. O contrato de paginação, a carga por CNES, a persistência e o caminho até o formulário foram exercitados com respostas sintéticas. A consulta pública efetiva e o encaminhamento privado de porta no Codespaces dependem de conferência naquele ambiente. [Catálogo oficial de UBS](https://dadosabertos.saude.gov.br/dataset/unidades-basicas-de-saude-ubs/resource/08f4d188-c0db-414d-ba76-4a7bf7bcc06e)

A tarefa de sincronização é serializada em uma instância. Em uma implantação com várias réplicas, mantenha o agendamento SUS ativo em uma instância para evitar inserções concorrentes de CNES novos. Registros duplicados preexistentes exigem conferência de referências antes de qualquer consolidação.
