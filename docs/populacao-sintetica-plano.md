# População sintética — preparação v1

Base: main 4a81e295. Este commit contém somente planejamento determinístico e teste unitário; não contém executor, dados pessoais, migrations nem acesso ao Supabase.

## Distribuição
500 identidades: 300 exclusivamente USF, 100 exclusivamente CAPS e 100 com ambos. 50 das primeiras 300 possuem transferência planejada para outra USF. Total pretendido: 650 vínculos (incluindo encerrados). Nove slots USF e três slots CAPS (AD, I, II); mapear slots por CNES e enum após verificar referências disponíveis. Preservar administrador já existente. Metas de 12 administradores no total, 50 profissionais e 12 recepcionistas dependem de validação de permissões e unidades. Não representar os números como estatísticas reais.

## Contratos verificados no código
- Cadastro novo: POST /api/pacientes, PacienteDTO, identificação pública e versão de vínculo retornadas. Confirmação de identidade existente: POST /api/pacientes/cadastro-unico/confirmar-vinculo. CPF e CNS obrigatórios com validação; telefone, mãe, nascimento, sexo, raça/cor, USF e CAPS de referência são obrigatórios no DTO. Não usar dados reais nem consultar documentos em serviços externos.
- TipoAcompanhamento: INDIVIDUAL, GRUPO_TERAPEUTICO, AMBOS. UnidadeAtuacao: USF, CAPS_AD, CAPS_I, CAPS_II.
- Disponibilidade: POST /api/disponibilidade-config/disponibilidade; reserva POST /api/agendamentos, frequência PATCH /api/agendamentos/{id}/status, remarcação por agendamentoOriginalId, correção com versão e justificativa. Não inserir risco diretamente.
- Grupo: POST /api/grupos (tema, coordenador, recorrência, primeira data, horário, participantes), confirmação de ocorrência e correções através dos controladores existentes.
- Encerramento e reativação pelo vínculo, óbito global pelo endpoint próprio. Pendências somente quando elegíveis; não inventar conflitos impossíveis.
- PostgresqlOperacionalTests demonstra relógio controlado em contexto de teste isolado, cadastro, concorrência, frequência, correção, óbito e persistência. O relógio simulado não deve ser habilitado no servidor normal nem gerar observações históricas institucionais.
- Guardas BancoSupabase e PostgresqlSchemaGuard continuam obrigatórias. Nenhuma desativação de triggers, constraints ou auditoria.

## Antes da carga
Implementar executor offline explícito, com identificação inequívoca de banco de demonstração, trava e controle de versão/reexecução. Não usar apenas contagem global como marcador. Definir estratégia de recuperação de falha parcial e preservar conta existente; testar em PostgreSQL descartável com rollback/reexecução, contagens, isolamento, frequência e integridade. Validar credenciais de execução restritas com DB_MIGRATE=false antes de compartilhá-las. Obter backup lógico protegido e autorização para carga real. Não publicar segredos nem fabricar evidência histórica institucional. A classe PlanoPopulacaoSintetica ainda não cria qualquer registro.
