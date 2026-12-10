# SIBRAPS

O SIBRAPS apoia o acompanhamento de usuários da Rede de Atenção Psicossocial, com cadastro e vínculos assistenciais, agenda, frequência, busca ativa, relatórios e auditoria.

| Diretório | Conteúdo |
| --- | --- |
| `backend/buscaativa` | API Java 21 com Spring Boot, Spring Security, JWT, JPA e migrations Flyway |
| `frontend/sentinela-pet` | Angular 21, TypeScript, testes Vitest e jornadas de navegador |
| `docs` | Relatórios técnicos, validações e registro de decisões |
| `.github/workflows` | Builds e regressão automatizada |

O ambiente compartilhado usa **PostgreSQL persistente**, hospedado no Supabase, pelo perfil `supabase`. O Angular fala com a API do SIBRAPS. Prepare a conexão, os segredos e a primeira conta pelo [guia de migração e execução](docs/migracao-postgresql-supabase.md).

O H2 continua disponível para regressão e demonstração isolada. Nesse modo, cada reinício cria um banco temporário com contas sintéticas.

## Pré-requisitos

- Git, Bash 4.2 ou posterior e OpenSSL.
- JDK 21, com `javac` e `JAVA_HOME` compatíveis. Use o Maven Wrapper incluído no repositório.
- Node.js 22.12 ou posterior na linha 22, com npm compatível. O projeto declara npm 11.6.2. Os lançadores aceitam também Node.js 24.
- Acesso aos repositórios de dependências na primeira preparação.

Confira com `git --version`, `bash --version`, `openssl version`, `java -version`, `javac -version`, `node -v` e `npm -v`.

## GitHub Codespaces

1. No GitHub, selecione a branch desejada e abra ou crie um Codespace. Em um Codespace existente, confirme a branch com `git branch --show-current`, selecione-a e atualize com `git pull --ff-only`.

   O arquivo `.devcontainer/devcontainer.json` prepara JDK 21, Node.js 22 e npm 11.6.2. Em um Codespace já existente, após atualizar o Git e preservar o trabalho local, abra a paleta de comandos (`Ctrl+Shift+P` ou `F1`) e execute **Codespaces: Rebuild Container**. Isso aplica a nova configuração; apenas reiniciar o terminal não altera a imagem. A reconstrução encerra os serviços e pode descartar dados fora de `/workspaces`, incluindo o banco sintético temporário. Abra terminais novos e confira `java -version`, `javac -version`, `node -v` e `npm -v`.
2. Confirme os pré-requisitos. Na raiz, instale as dependências Angular com `(cd frontend/sentinela-pet && npm ci --strict-peer-deps)`. Repita após mudanças no lockfile.
3. Configure os segredos do PostgreSQL conforme o guia. No primeiro terminal, a partir da raiz, rode:

   ```bash
   bash backend/buscaativa/scripts/iniciar-supabase.sh
   ```

   Aguarde a conclusão das migrações Flyway e da validação Hibernate.
4. Em outro terminal, na raiz, rode:

   ```bash
   bash frontend/sentinela-pet/scripts/iniciar-dev.sh
   ```

5. Na aba **Ports**, encaminhe somente a porta **4200**, mantenha a visibilidade **Private** e abra o endereço HTTPS encaminhado. A porta **8080** fica em loopback e deve ficar sem encaminhamento. Entre com a conta provisionada no banco persistente.
6. Encerre o frontend e o backend com `Ctrl+C` nos respectivos terminais. Se alterou apenas o Angular, mantenha o backend rodando para conservar os dados da sessão.

## Execução local

Em Linux ou Bash compatível, instale as dependências e rode os mesmos comandos em dois terminais. Acesse `http://localhost:4200`. Em Windows, use WSL 2 com Git, Bash, JDK, Node.js e npm instalados na distribuição Linux. O ambiente Windows nativo e o WSL 2 não foram validados nesta entrega.

O Angular usa caminhos relativos `/api`, com proxy para `http://127.0.0.1:8080` que preserva o cabeçalho `Host`. No Codespaces, os lançadores derivam o host permitido e a origem HTTPS de `CODESPACE_NAME` e `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`. Localmente, o frontend abre em loopback. A aplicação mantém autenticação, permissões e isolamento por unidade.

O backend persistente exige uma chave JWT explícita e usa conexão PostgreSQL TLS. Configure `SIBRAPS_CORS_ALLOWED_ORIGINS` somente se precisar especificar origens exatas adicionais.

## Demonstração isolada em H2

A partir da raiz, use `bash backend/buscaativa/scripts/validacao-manual.sh` para este modo específico e execute o frontend em outro terminal.

| Perfil | Unidade A | Unidade B |
| --- | --- | --- |
| Administrador | `administrador.a@test.local` | `administrador.b@test.local` |
| Profissional | `profissional.a@test.local` | `profissional.b@test.local` |
| Recepção | `recepcao.a@test.local` | `recepcao.b@test.local` |

Todas usam a senha informada na inicialização. As contas A e B usam as duas primeiras USFs disponíveis em ordem de nome. Quando falta a primeira, A usa CAPS AD. Quando falta a segunda, B usa CAPS II. O modo normal consulta as USFs públicas conforme o filtro territorial e o CNES já definidos pela aplicação.

Em terminal não interativo, forneça `SIBRAPS_DEV_FIXTURE_PASSWORD` como variável de ambiente. O lançador gera uma chave JWT efêmera com OpenSSL se `JWT_SECRET_BASE64` estiver ausente. Uma chave externa válida é mantida. Também é possível definir explicitamente `SIBRAPS_CORS_ALLOWED_ORIGINS` como lista de origens exatas separadas por vírgulas. Nesse caso, inclua a origem encaminhada, se utilizada. O modo `--ci` do lançador usa relógio e respostas SUS sintéticos para regressão. Para acessar a integração pública, use o comando normal.

## Solução de problemas

| Sintoma | O que conferir |
| --- | --- |
| Porta 8080 ou 4200 ocupada | Identifique o processo com `ss -ltnp` e encerre o serviço anterior pelo terminal que o iniciou. |
| Java incompatível | Selecione o JDK 21 em `JAVA_HOME` e confira o `javac` dessa instalação. |
| Angular ausente | Execute `(cd frontend/sentinela-pet && npm ci --strict-peer-deps)`. |
| Senha inválida ou ausente | Use o prompt no terminal ou forneça a variável em ambiente não interativo. Siga os limites indicados. |
| Chave JWT inválida | Remova uma configuração inválida do ambiente de demonstração para gerar uma chave nova, ou forneça Base64 canônico de pelo menos 32 bytes aleatórios. O ambiente operacional requer configuração explícita. |
| HTTP 401 | Faça login novamente com a senha da sessão atual. Após um reinício com chave efêmera, tokens anteriores deixam de valer. |
| HTTP 403 | Identifique a resposta. Uma página inicial bloqueada pelo Vite indica host. `Invalid CORS request` indica origem recusada no Spring. Uma resposta da API de acesso negado pode indicar perfil ou permissão. |
| Falha do proxy ou HTTP 5xx | Confirme que o backend concluiu a inicialização na porta 8080 e que o navegador acessa a porta 4200. Confira os logs nos dois terminais. |
| USFs não carregam | Confira o log de sincronização do SUS. Falha externa e consulta válida sem resultados aparecem separadamente. Ao retomar a validação com acesso à API pública, confira a lista antes de iniciar o cadastro. |
| Host bloqueado no Codespaces | Abra o endereço privado da aba **Ports**, confirme os valores de ambiente e reinicie o Angular pelo lançador. Um valor manual de `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` deve corresponder ao host encaminhado. |
| Dados sintéticos sumiram | Confira o perfil e o banco de destino. O PostgreSQL preserva dados entre reinícios. O modo isolado H2 cria outro banco temporário. |

[Consolidação P03–P05](docs/consolidacao-final-p03-p04-p05.md) · [Integridade da agenda](docs/correcao-agendamentos-p03-p04-p05.md) · [Segurança JWT](docs/seguranca-p01-p02.md)
