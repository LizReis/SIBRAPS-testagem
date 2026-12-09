# Contingência de unidades de saúde — Santo Antônio de Jesus

Diagnóstico de 09/12/2026: a conexão HTTPS da API pública foi recusada no Codespaces. As rotas internas retornaram HTTP 200, mas o banco H2 temporário ficou sem USFs. O formulário exige referência territorial.

A sincronização existente permanece prioritária. Se a API falhar ou retornar lista vazia, preservam-se os registros já persistidos. Somente em banco vazio, o serviço lê a cópia local oficial, validando município IBGE 292870, CNES com sete dígitos, nome e ausência de duplicidades antes de gravar. Uma base inválida não é importada parcialmente. Quando a API voltar, a sincronização normal atualiza por CNES, preservando IDs e vínculos. Não se alteram permissões, esquema, regras de cadastro ou perfis de demonstração.

## Fonte e arquivo incorporado

Portal oficial: https://dadosabertos.saude.gov.br/dataset/unidades-basicas-de-saude-ubs/resource/45a6b689-98c8-4ad0-ad3d-389bc5401062

ZIP JSON: https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/CNES/Unidades_Basicas_Saude-UBS_json.zip

Arquivo recebido da responsável em 09/12/2026, `Unidades_Basicas_Saude-UBS_json.zip`, contendo `Unidades_Basicas_Saude-UBS.json`. A data de atualização indicada anteriormente pelo portal foi 03/12/2026; o ZIP não contém metadado explícito de competência.

- SHA-256 do ZIP recebido: `ffce9bae1a650db9fd8a62c354d92f03195870ec2848badae4ab3fd0493b4c68`.
- Total nacional: 48.057 registros.
- Seleção: IBGE 292870, UF 29 (Bahia), 30 registros, 30 CNES distintos, todos com sete dígitos.
- Conversão: chaves em minúsculas, envelope `{"ubs":[...]}`, ordem por nome; valores preservados, inclusive coordenadas vazias em dois registros. Não se excluem registros por prefixo do nome (24 USF, 5 UBS e 1 clínica), mantendo o filtro municipal da API.
- Arquivo distribuído: `backend/buscaativa/src/main/resources/dados/usfs-santo-antonio-de-jesus.json`.
- SHA-256 do JSON filtrado: `28c05c20d038818355f6b359d5d5f3dea9a1ac8458f15ff21dd43023f44ca1fc`.

A localização pode ser configurada por `sibraps.usf.base-local` para recurso local confiável. Os perfis test e validacao-manual-ci não leem esta base real. A atualização da cópia distribuída requer nova extração da fonte oficial e revisão do arquivo, não é automática. Coordenadas são preservadas literalmente, não certificadas para uso geográfico.

## Validação

Testes unitários acrescentados em UsfSincronizacaoTests: indisponibilidade com banco vazio, resposta vazia, preservação de registros, rejeição de município incorreto/CNES duplicado e isolamento dos perfis de teste. A suíte existente cobre atualização por CNES e rejeição de coleta parcial. Dados de teste são exclusivamente sintéticos.

Com o arquivo oficial incorporado, executar `bash mvnw -B -ntp -Dtest=UsfSincronizacaoTests test` na pasta backend/buscaativa e validar o cadastro no modo normal com API indisponível. A CI completa e o PR para main são obrigatórios. O backup e a tag P03–P05 não devem ser modificados.
