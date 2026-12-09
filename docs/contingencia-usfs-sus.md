# Contingência de unidades de saúde — Santo Antônio de Jesus

Diagnóstico de 09/12/2026: a conexão HTTPS da API pública foi recusada no Codespaces. As rotas internas retornaram HTTP 200, mas o banco H2 temporário ficou sem USFs. O formulário exige referência territorial.

A sincronização existente permanece prioritária. Se a API falhar ou retornar lista vazia, preservam-se os registros já persistidos. Somente em banco vazio, o serviço lê a cópia local oficial, validando município IBGE 292870, CNES com sete dígitos, nome e ausência de duplicidades antes de gravar. Uma base inválida não é importada parcialmente. Quando a API voltar, a sincronização normal atualiza por CNES, preservando IDs e vínculos. Não se alteram permissões, esquema, regras de cadastro ou perfis de demonstração.

## Fonte e arquivo pendente

Portal oficial: https://dadosabertos.saude.gov.br/dataset/unidades-basicas-de-saude-ubs/resource/45a6b689-98c8-4ad0-ad3d-389bc5401062

ZIP JSON: https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/CNES/Unidades_Basicas_Saude-UBS_json.zip

A página informa atualização em 03/12/2026. O download não pôde ser concluído no ambiente de preparação. **Não existe cópia oficial validada neste commit. Não declarar a contingência pronta antes de incorporar e conferir o arquivo real.** Não inserir unidades de exemplo na base operacional.

O arquivo filtrado deve ser salvo em `backend/buscaativa/src/main/resources/dados/usfs-santo-antonio-de-jesus.json` com a estrutura JSON do contrato `{"ubs":[...]}`, contendo somente registros de SAJ e os campos ibge, cnes, nome, uf, bairro, logradouro, latitude e longitude presentes na fonte oficial. Registrar a origem, data, contagem e SHA-256 do arquivo original e da cópia filtrada ao incorporá-los.

A localização pode ser configurada por `sibraps.usf.base-local` para recurso local confiável, sem precisar alterar o código. Os perfis test e validacao-manual-ci não leem esta base real.

## Validação

Testes unitários acrescentados em UsfSincronizacaoTests: indisponibilidade com banco vazio, resposta vazia, preservação de registros, rejeição de município incorreto/CNES duplicado e isolamento dos perfis de teste. A suíte existente cobre atualização por CNES e rejeição de coleta parcial. Dados de teste são exclusivamente sintéticos.

Após anexar o arquivo oficial e conferir seu conteúdo, executar `bash mvnw -B -ntp -Dtest=UsfSincronizacaoTests test` na pasta backend/buscaativa e validar o cadastro no modo normal com API indisponível. A CI completa e o PR para main são obrigatórios. O backup e a tag P03–P05 não devem ser modificados.
