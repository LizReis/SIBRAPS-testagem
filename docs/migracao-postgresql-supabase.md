# Migração PostgreSQL/Supabase do SIBRAPS

## Referências e arquitetura

- Base inicial da `main` · `b302bc76f2294b7f412462415fbc0de860196101`.
- Restauração · `backup-main-antes-migracao-supabase`, publicada antes das alterações e apontando para a base inicial.
- Implementação · `migracao-postgresql-supabase`. O SHA deste pacote é obtido com `git log --format=%H -1 -- docs/migracao-postgresql-supabase.md`.

O Angular continua consumindo a API Spring Boot. A API usa JPA, Hibernate Envers e PgJDBC 42.7.13. A autenticação continua a cargo de Spring Security e do JWT do SIBRAPS. A cadeia H2 V1–V33 pressupõe uma estrutura V0 e continua disponível para regressão. A variante PostgreSQL tem histórico Flyway 11.14.1 próprio no schema `sibraps`.

- `V33__estrutura_operacional.sql` parte da estrutura vazia já migrada no H2 até V33. Contém tabelas, visões, índices, restrições, auditorias e identidade compatíveis com PostgreSQL. Os dados e o histórico Flyway H2 ficam fora da inicialização.
- `V34__protecao_evidencia_postgresql.sql` implementa os triggers transacionais de evidência, inventário e auditoria e revoga acesso dos papéis da API de dados ao schema.
- `application-supabase.properties`, `BancoSupabase` e `ModeloVinculoConfig` exigem PostgreSQL TLS, executam Flyway e verificam a estrutura antes de liberar o DataSource. Hibernate usa `validate`. As migrações com versão pendente, histórico adulterado ou schema ocupado sem histórico causam falha. O Flyway inicia sem baseline automático, clean ou repair.
- A variante PostgreSQL usa colunas geradas armazenadas para CPF/CNS, `regexp_replace` global, UUID nativo, texto para CLOBs, enums em texto com CHECK quando a estrutura H2 usava enum nativo e sequência de revisão Envers com incremento 50. A disponibilidade mantém unicidade por profissional, data e turno. Os relacionamentos mantêm as chaves estrangeiras.
- As consultas de metadados usadas nos fluxos reconhecem identificadores do H2 e do PostgreSQL. A leitura de evidência histórica trata datas com fuso do PgJDBC, e a assinatura mantém a serialização original. O registro offline do marco reutiliza a lógica existente e usa transação com travas exclusivas no PostgreSQL. Os serviços clínicos mantêm as transações, a ordem de travamento e os contratos HTTP.
- A API do Ministério da Saúde mantém o filtro IBGE `292870` e a atualização por CNES. A cópia oficial com 30 USFs continua em `backend/buscaativa/src/main/resources/dados/usfs-santo-antonio-de-jesus.json`. A contingência só ocupa uma base sem USFs. O perfil H2 automatizado continua isolado da contingência oficial.
- O provisionador cria uma única conta administrativa apenas em ativação explícita, sob trava transacional e com senha codificada pelo encoder já utilizado. Os dados de teste ficam no PostgreSQL descartável. População em massa e Data Seeder foram reservados para uma entrega posterior.

## Configuração e primeira execução

1. No [Supabase](https://supabase.com/dashboard), crie um projeto dedicado à demonstração. Guarde a senha do banco no gerenciador de segredos. Use apenas dados sintéticos.
2. Em **Connect**, escolha **Direct connection** se o ambiente alcançar o endereço direto por IPv6 ou IPv4 disponível no projeto. Em conexões somente IPv4, como alguns Codespaces, use **Session Pooler**. Copie host, porta, nome do banco e usuário da opção selecionada. O usuário do Session Pooler pode incluir o identificador do projeto. Use o valor fornecido no painel. O Session Pooler mantém a semântica de sessão usada por JDBC e Hibernate.
3. Monte a URL JDBC a partir dos campos, com host e porta reais do painel e sem usuário ou senha. Formato `jdbc:postgresql://<host>:<porta>/<banco>?sslmode=require`. Para verificar identidade do servidor, use `?sslmode=verify-full&sslrootcert=<caminho-do-certificado-CA>` com a CA confiável do projeto e o hostname exato. `require` exige criptografia. `verify-full` também verifica CA e hostname.
4. Em **Settings → Codespaces → Secrets** no GitHub, adicione `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` e `JWT_SECRET_BASE64`, com acesso ao repositório. Gere a chave JWT de pelo menos 32 bytes aleatórios, por exemplo com `openssl rand -base64 32` em terminal privado. Preserve a chave entre reinícios e evite publicar sua saída. Abra um terminal que receba os segredos. Em Linux ou WSL, exporte as mesmas variáveis por meio de configuração privada.
5. Mantenha `sibraps` fora de **Exposed schemas** nas configurações do Data API, ou desative o Data API se o projeto não o usar. O Flyway cria o schema dedicado com uma conta proprietária autorizada a criar schemas. Os papéis `anon`, `authenticated`, `service_role` e `authenticator` ficam sem acesso pelo schema. A autenticação e o isolamento continuam na API Spring Boot.
6. Execute o backend na raiz. O Flyway cria e valida o schema vazio. A sincronização carrega as USFs da fonte oficial ou da contingência; aguarde antes de escolher o CNES do administrador.

   ```bash
   bash backend/buscaativa/scripts/iniciar-supabase.sh
   ```

7. Confira as unidades com `select cnes,nome_usf from sibraps.tb_usf_referencia order by nome_usf;`. Pare o backend. Defina temporariamente `SIBRAPS_PROVISIONAR_ADMIN=true`, `SIBRAPS_ADMIN_EMAIL`, `SIBRAPS_ADMIN_SENHA` e `SIBRAPS_ADMIN_CNES`. Use senha forte de 16 a 72 caracteres ASCII e um CNES já persistido. Inicie o backend com o mesmo comando. Após a criação, remova as variáveis de provisionamento antes do próximo início. Quando já houver contas, o provisionamento recusa a operação sem alterar senhas.
8. Em outro terminal, instale as dependências Angular uma vez com `(cd frontend/sentinela-pet && npm ci --strict-peer-deps)`. Inicie o frontend.

   ```bash
   bash frontend/sentinela-pet/scripts/iniciar-dev.sh
   ```

9. No Codespaces, use porta 4200 privada e mantenha 8080 em loopback, sem encaminhamento. Em máquina local, abra `http://localhost:4200`. Se configurar `SIBRAPS_CORS_ALLOWED_ORIGINS`, informe somente origens exatas separadas por vírgulas, inclusive a origem HTTPS encaminhada quando usada. O lançador prepara os padrões locais e a origem exata do Codespaces quando não há configuração explícita.
10. Confira a conexão autenticando pelo frontend. No SQL Editor ou usando uma sessão `psql` TLS, consulte `select version,success from sibraps.flyway_schema_history order by installed_rank;` e `select ssl from pg_stat_ssl where pid=pg_backend_pid();`. Para conferir persistência, reinicie o backend e confirme o login da conta criada e os mesmos IDs das USFs. Prefira projeções de contagem e metadados em ambientes compartilhados.

### Papéis, conexões e restauração

O pool mantém até quatro conexões, zero ociosas mínimas e timeout de aquisição de dez segundos. Use `DB_POOL_MAX` e `DB_POOL_TIMEOUT_MS` para ajustar ao limite do projeto. Uma opção é migrar com o proprietário e, nas execuções comuns, usar `DB_MIGRATE=false` e um papel de login sem DDL. Depois das migrações, o proprietário pode conceder a esse papel `USAGE` em `sibraps`, `SELECT` no histórico Flyway, acessos DML apenas às tabelas usadas pela aplicação, leitura das visões e `USAGE` nas sequências. Para os triggers, são necessários os privilégios de inserção nas tabelas de movimentos e execução nas funções de evidência. A conta de runtime deve ficar sem privilégios de TRUNCATE, DDL ou alteração do histórico Flyway. Revise os grants de futuras migrações antes de trocar para o novo artefato.

Quando o marco histórico for aprovado institucionalmente, pare os escritores e execute o migrador offline existente com `--registrar-marco-historico`, credenciais TLS do proprietário e o JAR empacotado. No PostgreSQL o comando valida o schema e obtém travas exclusivas sem encerrar sessões. Use o mesmo comando com `--diagnostico-cobertura-historica` para inspeção posterior.

```bash
java -Dloader.main=com.pet.buscaativa.migration.AgendaMigrationTool \
  -cp backend/buscaativa/target/buscaativa-0.0.1-SNAPSHOT.jar \
  org.springframework.boot.loader.launch.PropertiesLauncher --registrar-marco-historico
```

Antes de atualizar, confira os backups disponíveis no plano Supabase. Para uma cópia lógica, configure os parâmetros nativos do PostgreSQL em ambiente privado, use conexão direta ou Session Pooler com TLS e execute `pg_dump -Fc --schema=sibraps --file=sibraps.dump`. Trate a cópia como sensível, proteja-a e verifique uma restauração em outro banco. Reverter código com a referência de backup **não reverte o banco migrado**. Pare os escritores, restaure o backup compatível em instância separada e valide a versão correspondente antes da troca. A versão H2 anterior pode rodar em ambiente isolado a partir de `backup-main-antes-migracao-supabase`. A inicialização PostgreSQL desta entrega parte de banco vazio e não transfere registros de um H2 existente.

## Validação e limites

- **PostgreSQL 17 local em Docker:** dois testes de integração aprovados com TLS obrigatório. Validação do Flyway e Hibernate a partir de banco vazio, falha segura com TLS desativado e schema desconhecido, provisionamento e autenticação, contingência oficial de 30 USFs, atualização controlada por CNES sem duplicação, identidade CPF/CNS e vínculo atômico, isolamento entre unidades, reservas concorrentes, remarcação, correção com controle de versão, rollback com evidência e proteção append-only. O cenário registrou óbito, cancelou a reserva futura sem falta, criou o marco offline e confirmou dados e auditoria após reinício. O lançador também foi executado com `verify-full` e CA local, sem provisionar contas por padrão.
- **H2 e frontend:** a CI do PR executa o `verify` Java 21, a matriz opt-in, os testes Angular e as jornadas existentes. As migrações H2 e o frontend permaneceram na configuração anterior. O novo job usa PostgreSQL 17 descartável com TLS e não lê credenciais Supabase.
- A primeira CI aprovou PostgreSQL e frontend. O `verify` falhou ao carregar a configuração sintética PostgreSQL em contextos de teste H2. O cenário PostgreSQL agora exige ativação explícita da sua infraestrutura de teste dentro do perfil `supabase`. A reexecução local de `H2ProfileSecurityTests` e `CancellationMigrationPersistenceTests` aprovou os 11 casos. [Primeira execução](https://github.com/LizReis/SIBRAPS-testagem/actions/runs/48617861183)
- **Supabase remoto:** falta um projeto autorizado e seus parâmetros de conexão. Direct/Session Pooler, verificação do certificado remoto e execução em Codespaces real precisam ser confirmados nesse projeto. O ensaio local usou API SUS controlada para testar a integração e a contingência. A consulta externa ao SUS não foi usada como critério da CI.

Alterações por área: `pom.xml` adiciona o driver e o módulo PostgreSQL do Flyway. O perfil, o lançador, a configuração do DataSource e o provisionador isolam a operação persistente. As migrações PostgreSQL e os validadores de metadados, auditoria e evidências adaptam a persistência e os utilitários offline. `PostgresqlOperacionalTests.java` e `.github/workflows/cadastro-unico-diagnostico.yml` cobrem a regressão PostgreSQL. O README direciona para este guia.

Para consultar a conclusão da CI do pacote:

```bash
sha=$(git log --format=%H -1 -- docs/migracao-postgresql-supabase.md)
gh run list --workflow ci.yml --commit "$sha" --json databaseId,url,status,conclusion
```
