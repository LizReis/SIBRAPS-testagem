# SIBRAPS — Ajustes finos da terceira validação manual

Pacote aplicado à branch `refino-ui-validacao-manual-2`, a partir de `88627bcf4df4bab2e41fd5a4ede3a497c057343d`.

## Ajustes

| Área | Alteração |
| --- | --- |
| Relatórios | Nas duas abas, o período confirmado aparece abaixo do cabeçalho do card, com recuo, espaçamento interno e destaque para o rótulo. A prévia continua exibindo o período devolvido pelo filtro existente. |
| Histórico do paciente | As participações em grupos aparecem depois da linha do tempo. Cada sessão mostra o grupo, a data, o horário, a situação e a frequência. As ressalvas de frequência desconsiderada continuam visíveis. |
| Inativação do vínculo | O diálogo administrativo exige a escolha de um motivo. **Outro motivo** também exige descrição. **Inativação administrativa** usa o comando existente que registra o estado **Inativo**. Alta terapêutica, transferência, abandono e outro motivo usam o comando de encerramento com os valores já aceitos pela API local. O estado aparece no detalhe e o histórico apresenta o motivo e a descrição registrados. O comando local existente rejeita a opção de óbito. |
| Menu lateral | O símbolo, os links e o botão de saída ocupam menos altura. Em janelas baixas, o menu continua rolável, com barra fina e foco visível no teclado. |
| Auditoria | Os eventos da busca ativa mostram os nomes da unidade, do responsável e do paciente quando aplicável. Ocorrências de entrega mostram o nome do destinatário. Os identificadores e códigos ficam disponíveis ao abrir **Dados técnicos do registro**. Os nomes vêm dos cadastros vinculados no escopo já autorizado. |

## Arquivos alterados

Os caminhos do frontend abaixo são relativos a `frontend/sentinela-pet`. Os arquivos Java estão em `backend/buscaativa`, no pacote `com.pet.buscaativa`.

| Área | Arquivos |
| --- | --- |
| Relatórios | `src/app/pages/relatorios/relatorios.html` e `relatorios.css` |
| Histórico | `src/app/pages/historico-paciente/historico-paciente.html`, `historico-paciente.css`, `historico-paciente.ts` e `historico-paciente.spec.ts` |
| Vínculo | `src/app/pages/detalhe-paciente/detalhe-paciente.html`, `detalhe-paciente.ts`, `detalhe-paciente.spec.ts`, `src/app/shared/situacao-vinculo.ts` e `src/app/shared/ui-dialog.css` |
| Menu | `src/app/shared/sidebar/sidebar.html` e `sidebar.css` |
| Auditoria | `src/app/pages/auditoria/auditoria.html`, `auditoria.css`, `auditoria.ts` e `auditoria.spec.ts` |
| Leitura da auditoria | `AuditoriaBuscaAtivaDTO.java`, `AuditoriaBuscaAtivaRepository.java`, `AuditoriaBuscaLocalEnsaioService.java` e `RevisaoEntregaRf26Service.java` |
| Testes HTTP e navegador | `EscritoresLocaisHttpTests.java`, `ModeloVinculoOperacionalTests.java`, `scripts/validacao-manual-operacional.mjs` e `scripts/etapa8-10-integracao.mjs` |

## Validação

| Validação | Resultado |
| --- | --- |
| Maven `package` com Java 21 | JAR do Spring Boot gerado. Passaram 37 testes direcionados, incluindo encerramento, reativação, relatórios, trilha da busca ativa e consulta de ocorrências de entrega por unidade. |
| Angular `ng test` com os componentes atingidos | Passaram 30 testes em 5 arquivos, cobrindo detalhe, histórico, relatórios, auditoria e menu. |
| Angular `npm run build` | Build de produção concluído. |
| Chromium com o backend operacional e dados sintéticos | Passaram 13 fases no Chromium. A auditoria e o histórico foram verificados em desktop e a 390 px. A validação também conferiu as duas abas de relatórios, o menu a 390 × 520 px, o retorno do foco com Escape, a alta terapêutica, a reativação e a inativação administrativa, com confirmação do estado e do motivo no histórico. |

## Pendências

A jornada isolou os recursos de rede externos. Ícones de Relatórios que dependem da fonte externa exibiram os nomes das ligaduras nas capturas. A conferência com leitor de tela, em dispositivo físico e em outros navegadores fica pendente. O build de produção mantém o aviso de orçamento inicial de 500 kB, com 995,72 kB gerados nesta entrega.

## Commit final

O commit final é o que introduz este relatório e reúne as alterações acima. Para obter o SHA completo, use `git log -1 --format=%H -- docs/ajustes-finos-validacao-manual-3.md` ou consulte o histórico da branch. [Histórico do arquivo](https://github.com/LizReis/SIBRAPS-testagem/commits/refino-ui-validacao-manual-2/docs/ajustes-finos-validacao-manual-3.md)
