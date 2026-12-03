# Ambiente de desenvolvimento no GitHub Codespaces

Base: `57b1fbef951e8fa25865f4607a35f2b5dd4a7b77`, branch `refino-ui-validacao-manual-2`.

Na validação manual, o ambiente padrão apresentou JDK 25 e o lançador de backend recusou a versão, conforme sua política de JDK 21. A configuração versionada `.devcontainer/devcontainer.json` seleciona as linhas Java 21 (Microsoft OpenJDK) e Node.js 22, com npm 11.6.2, em uma imagem base de desenvolvimento Debian Bookworm. O Maven Wrapper permanece a ferramenta de build. Encaminha-se a porta 4200; a porta 8080 não deve ser encaminhada. Confira a visibilidade Private da porta 4200 no Codespaces.

Para ambientes existentes, atualizar a branch, preservar trabalho local e reconstruir o contêiner com a paleta de comandos. A reconstrução encerra processos e o banco sintético temporário não é preservado. O README descreve os passos. As versões de correção do Java e Node podem variar dentro das linhas selecionadas. Nenhuma alteração em código operacional, autenticação, CORS, banco ou migrations.

Validação: configuração JSON e opções das Features oficiais conferidas; a construção efetiva do contêiner e os dois lançadores ainda exigem validação em um Codespace real. A CI anterior permanece evidência do commit-base, não comprovação de construção do novo dev container.
