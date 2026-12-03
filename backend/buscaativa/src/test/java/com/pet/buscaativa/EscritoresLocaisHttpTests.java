package com.pet.buscaativa;

import static br.sibraps.ensaiohttp.EscritoresHttpIsolados.BANCO;
import static br.sibraps.ensaiohttp.EscritoresHttpIsolados.RAIZ;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import br.sibraps.ensaiohttp.EscritoresHttpIsolados;
import br.sibraps.modelovinculo.EscritoresVinculoController;
import com.pet.buscaativa.alertas.EmailService;
import com.pet.buscaativa.entities.DisponibilidadeExcecao;
import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.entities.enums.TurnoEnum;
import com.pet.buscaativa.entities.enums.UnidadeAtuacao;
import com.pet.buscaativa.repositories.PacienteRepository;
import com.pet.buscaativa.repositories.VinculoAssistencialRepository;
import com.pet.buscaativa.services.impl.SusApiAdapter;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.scheduling.config.TaskManagementConfigUtils;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {"spring.datasource.url=" + BANCO + ";DB_CLOSE_DELAY=-1",
        "app.alertas.email.habilitado=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles({"ensaio-estado-local", "escritores-http-local", "relogio-coordenacao"})
@Import({EscritoresHttpIsolados.class, PersistenciaIndicadoresLocaisIntegrationTests.RelogioEnsaio.class})
class EscritoresLocaisHttpTests extends SecurityTestSupport {
    private static final LocalDate HOJE = LocalDate.of(2026, 11, 24);
    private static final String SENHA = "credencial exclusivamente sintetica";
    private static final String JUSTIFICATIVA = "Correção comprovada no ensaio sintético.";

    @Autowired MockMvc mvc;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired EntityManager em;
    @Autowired TransactionTemplate tx;
    @Autowired PasswordEncoder encoder;
    @Autowired PacienteRepository pacientes;
    @Autowired VinculoAssistencialRepository vinculos;
    @Autowired ApplicationContext contexto;
    @MockitoBean SusApiAdapter sus;
    @MockitoBean EmailService email;

    private UsfReferencia usfA;
    private UsfReferencia usfB;
    private Usuario profissional;
    private Usuario outroProfissional;
    private Usuario administracao;
    private Usuario recepcao;
    private Usuario profissionalB;
    private Usuario recepcaoB;

    @BeforeEach
    void prepararUnidades() {
        tx.executeWithoutResult(ignorado -> {
            usfA = usf();
            usfB = usf();
            profissional = usuario(TipoUsuario.PROFISSIONAL, usfA);
            outroProfissional = usuario(TipoUsuario.PROFISSIONAL, usfA);
            administracao = usuario(TipoUsuario.ADMINISTRADOR, usfA);
            recepcao = usuario(TipoUsuario.RECEPCAO, usfA);
            profissionalB = usuario(TipoUsuario.PROFISSIONAL, usfB);
            recepcaoB = usuario(TipoUsuario.RECEPCAO, usfB);
        });
    }

    @AfterEach
    void conferirQueNaoEnviouEmail() {
        PersistenciaIndicadoresLocaisIntegrationTests.RelogioHistorico.HISTORICO.remove();
        verifyNoInteractions(email, sus);
    }

    @Test
    void cadastraConfirmaEmOutraUsfEEditaSomenteDadosCompartilhados() throws Exception {
        String clinicoA = login(profissional);
        String operadorA = login(recepcao);
        String operadorB = login(recepcaoB);
        var dados = cadastro("52998224725", "700000000000005", "Primeira", usfA);
        enviar(post(RAIZ + "/pacientes"), null, dados).andExpect(status().isUnauthorized());
        enviar(post("/api/pacientes"), clinicoA, dados).andExpect(status().isNotFound());
        enviar(get("/api/pacientes/busca-ativa"), clinicoA, null).andExpect(status().isNotFound());
        var criada = criarCadastro(operadorA, dados);
        UUID pessoa = uuid(criada, "paciente");
        UUID localA = uuid(criada, "vinculo");
        var confirmacao = confirmacao(dados);
        var conferencia = Map.of("cpf", dados.get("cpf"), "cns", dados.get("cns"));
        enviar(post(RAIZ + "/pacientes/cadastro-unico/conferencia"), operadorB, conferencia)
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.nome").value(dados.get("nome")))
                .andExpect(jsonPath("$.idPublico").doesNotExist());
        enviar(get(RAIZ + "/pacientes/{paciente}/detalhe", pessoa), operadorB, null).andExpect(status().isNotFound());
        for (int i = 0; i < 2; i++) {
            enviar(post(RAIZ + "/pacientes/cadastro-unico/confirmar-vinculo"), operadorB, confirmacao)
                    .andExpect(status().isNoContent()).andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(content().string(""));
        }
        var global = pacientes.findByIdPublico(pessoa).orElseThrow();
        var locais = vinculos.findByPacienteId(global.getId());
        assertThat(locais).hasSize(2);
        var localB = locais.stream().filter(v -> !v.getIdPublico().equals(localA)).findFirst().orElseThrow();
        assertThat(localB.getTipoAcompanhamento().name()).isEqualTo("GRUPO_TERAPEUTICO");
        dados.put("telefone", "81999990002");
        dados.put("statusPaciente", "INATIVO");
        dados.remove("tipoAcompanhamento");
        enviar(put(caminho(localA, pessoa) + "/cadastro").param("versaoCadastro", "0"), operadorB, dados)
                .andExpect(status().isNotFound());
        enviar(put(caminho(localB.getIdPublico(), pessoa) + "/cadastro").param("versaoCadastro", "0"), operadorB, dados)
                .andExpect(status().isOk()).andExpect(jsonPath("$.versaoCadastro").value(1))
                .andExpect(jsonPath("$.versaoVinculo").value(localB.getVersion()));
        assertThat(pacientes.findByIdPublico(pessoa).orElseThrow().getTelefone()).isEqualTo("81999990002");
        enviar(get(RAIZ + "/pacientes/{paciente}/detalhe", pessoa), operadorB, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.paciente.vinculo").value(localB.getIdPublico().toString()))
                .andExpect(jsonPath("$.paciente.versaoCadastro").value(1))
                .andExpect(jsonPath("$.paciente.indicadores.tipoAcompanhamento").value("GRUPO_TERAPEUTICO"));
        dados.put("telefone", "81999990004");
        for (var ator : List.of(administracao, profissional)) {
            String token = login(ator);
            int versao = pacientes.findByIdPublico(pessoa).orElseThrow().getVersion();
            enviar(put(caminho(localA, pessoa) + "/cadastro").param("versaoCadastro", Integer.toString(versao)), token, dados)
                    .andExpect(status().isOk());
            enviar(patch(caminho(localB.getIdPublico(), pessoa) + "/acompanhamento").param("version", "0"),
                    operadorB, Map.of("tipoAcompanhamento", "AMBOS")).andExpect(status().isForbidden());
            dados.put("telefone", "81999990005");
        }
        assertClinicaGlobalAusente(pessoa);
        assertThat(vinculos.findByIdPublico(localA).orElseThrow().getVersion()).isEqualTo(criada.path("versaoVinculo").asInt());
        assertThat(vinculos.findByIdPublico(localB.getIdPublico()).orElseThrow().getVersion()).isEqualTo(localB.getVersion());

        var invalido = cadastro("11144477735", "800000000000001", "Rollback", usfA);
        invalido.put("profissionalReferenciaId", profissionalB.getIdPublico());
        enviar(post(RAIZ + "/pacientes"), clinicoA, invalido).andExpect(status().is4xxClientError());
        assertThat(pacientes.findByCpf("11144477735")).isEmpty();
        assertThat(contexto.containsBean(TaskManagementConfigUtils.SCHEDULED_ANNOTATION_PROCESSOR_BEAN_NAME)).isFalse();
        assertThat(contexto.containsBean("agendaMigratedIndicatorsInitializer")).isFalse();

        var adminB = tx.execute(ignorado -> usuario(TipoUsuario.ADMINISTRADOR, em.find(UsfReferencia.class, usfB.getId())));
        var perfisOrigem = List.of(profissional, administracao);
        var perfisDestino = List.of(profissionalB, adminB);
        var cpfs = List.of("41687237042", "87121863090");
        var cartoes = List.of("707000000000010", "907000000000013");
        for (int i = 0; i < perfisOrigem.size(); i++) {
            var novo = cadastro(cpfs.get(i), cartoes.get(i), "Papel " + i, usfA);
            var criado = criarCadastro(login(perfisOrigem.get(i)), novo);
            var tokenDestino = login(perfisDestino.get(i));
            enviar(post(RAIZ + "/pacientes/cadastro-unico/conferencia"), tokenDestino,
                    Map.of("cpf", novo.get("cpf"), "cns", novo.get("cns"))).andExpect(status().isOk());
            enviar(post(RAIZ + "/pacientes/cadastro-unico/confirmar-vinculo"), tokenDestino, confirmacao(novo))
                    .andExpect(status().isNoContent());
            enviar(get(RAIZ + "/pacientes/{paciente}/detalhe", uuid(criado, "paciente")), tokenDestino, null)
                    .andExpect(status().isOk()).andExpect(jsonPath("$.paciente.indicadores.tipoAcompanhamento")
                            .value("GRUPO_TERAPEUTICO"));
        }

    }

    @Test
    void frequenciaIndividualUsaJwtDaRecepcaoSomenteNoPrimeiroRegistroECorrecaoDoResponsavel() throws Exception {
        var dados = cadastro("12345678909", "900000000000008", "Agenda", usfA);
        var criada = criarCadastro(login(profissional), dados);
        UUID pessoa = uuid(criada, "paciente");
        String operador = login(recepcao);
        String clinico = login(profissional);
        tx.executeWithoutResult(ignorado -> {
            var oferta = new DisponibilidadeExcecao();
            oferta.setUsuario(em.find(Usuario.class, profissional.getId()));
            oferta.setData(HOJE);
            oferta.setTurno(TurnoEnum.MANHA);
            oferta.setCapacidade(10);
            em.persist(oferta);
        });
        var marcada = marcar(pessoa, operador, "09:00");
        String rota = RAIZ + "/agendamentos/" + marcada.path("id").asLong();
        var faltou = resposta(enviar(statusIndividual(rota, marcada, "FALTOU"), operador, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.frequenciaAssistencial").value("FALTOU")));
        enviar(statusIndividual(rota, faltou, "PRESENTE").param("justificativa", JUSTIFICATIVA), operador, null)
                .andExpect(status().isForbidden());
        var correcao = Map.of("novaFrequencia", "PRESENTE", "version", faltou.path("version").asInt(),
                "justificativa", JUSTIFICATIVA);
        enviar(patch(rota + "/frequencia/correcao"), login(outroProfissional), correcao).andExpect(status().isForbidden());
        var outraFrequencia = marcar(pessoa, operador, "09:30");
        var outraRotaFrequencia = RAIZ + "/agendamentos/" + outraFrequencia.path("id").asLong();
        String edicao = caminho(uuid(criada, "vinculo"), pessoa) + "/cadastro";
        dados.put("telefone", "81999990003");
        var pronto = new CountDownLatch(3);
        try (var executor = Executors.newFixedThreadPool(3)) {
            var ajuste = executor.submit(() -> concorrer(patch(rota + "/frequencia/correcao"), clinico, correcao, pronto));
            var frequencia = executor.submit(() -> concorrer(
                    statusIndividual(outraRotaFrequencia, outraFrequencia, "FALTOU"), operador, null, pronto));
            var cadastro = executor.submit(() -> concorrer(put(edicao).param("versaoCadastro", "0"), operador, dados, pronto));
            assertThat(List.of(ajuste.get(10, TimeUnit.SECONDS), frequencia.get(10, TimeUnit.SECONDS),
                    cadastro.get(10, TimeUnit.SECONDS))).containsExactly(200, 200, 200);
        }
        assertThat(pacientes.findByIdPublico(pessoa).orElseThrow().getTelefone()).isEqualTo("81999990003");
        enviar(patch(rota + "/frequencia/correcao"), clinico, correcao).andExpect(status().isUnprocessableContent());
        String auditoriaIndividual = rota + "/auditoria-correcoes";
        enviar(get(auditoriaIndividual), clinico, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].justificativa").value(JUSTIFICATIVA))
                .andExpect(jsonPath("$.content[0].frequenciaAnterior").value("FALTOU"))
                .andExpect(jsonPath("$.content[0].frequenciaNova").value("PRESENTE"));
        enviar(get(auditoriaIndividual), login(administracao), null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        enviar(get(auditoriaIndividual), operador, null).andExpect(status().isForbidden());
        enviar(get(auditoriaIndividual), login(outroProfissional), null).andExpect(status().isForbidden());
        enviar(get(auditoriaIndividual), login(profissionalB), null).andExpect(status().isNotFound());

        var outra = marcar(pessoa, operador, "10:00");
        String outraRota = RAIZ + "/agendamentos/" + outra.path("id").asLong();
        var cancelada = resposta(enviar(statusIndividual(outraRota, outra, "CANCELADO"), operador, null)
                .andExpect(status().isOk()));
        var regularizacao = Map.of("novaFrequencia", "FALTOU", "version", cancelada.path("version").asInt(),
                "justificativa", JUSTIFICATIVA);
        enviar(post(outraRota + "/regularizacao-cancelamento/frequencia"), clinico, regularizacao)
                .andExpect(status().isOk()).andExpect(jsonPath("$.frequenciaAssistencial").value("FALTOU"));
        var lista = get(RAIZ + "/agendamentos/agenda/{dia}", HOJE);
        enviar(lista, operador, null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(3));
        enviar(get(RAIZ + "/agendamentos/agenda/{dia}", HOJE), login(profissionalB), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        enviar(get(RAIZ + "/pacientes/{paciente}/prontuario", pessoa), clinico, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.faltasComprovadas").value(2))
                .andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("ATIVO"));
        enviar(get(RAIZ + "/painel/resumo"), clinico, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.distribuicaoClassificacao").exists());
        enviar(get(RAIZ + "/inicio/resumo"), clinico, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFaltasUltimosSeteDias").value(2));
        var idVinculo = uuid(criada, "vinculo");
        tx.executeWithoutResult(ignorado -> vinculos.findByIdPublico(idVinculo).orElseThrow().sinalizarIndicadoresLocaisPendentes());
        var antes = vinculos.findByIdPublico(idVinculo).orElseThrow();
        String revisoes = caminho(idVinculo, pessoa) + "/revisoes";
        String versaoLocal = antes.getVersion().toString();
        String ticket = resposta(enviar(post(revisoes).param("version", versaoLocal), clinico,
                Map.of("tipo", "AGENDAMENTO", "registro", outraFrequencia.path("id").asLong(), "justificativa", JUSTIFICATIVA))
                .andExpect(status().isOk())).asString();
        String admin = login(administracao);
        enviar(get(RAIZ + "/relatorios/pendencias").param("estado", "PENDENTE"), admin, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.itens[0].ticket").value(ticket))
                .andExpect(jsonPath("$.itens[0].justificativaSolicitacao").value(JUSTIFICATIVA));
        enviar(post(revisoes + "/" + ticket + "/decisao").param("version", versaoLocal), admin,
                Map.of("decisao", "APROVAR", "justificativa", JUSTIFICATIVA)).andExpect(status().isOk());
        enviar(get(RAIZ + "/relatorios/pendencias").param("estado", "APROVADA"), admin, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.itens[0].justificativaDecisao").value(JUSTIFICATIVA));
        var apos = vinculos.findByIdPublico(idVinculo).orElseThrow();
        assertThat(apos.getVersion()).isEqualTo(antes.getVersion());
        assertThat(apos.getIndicadoresPendentes()).isTrue();
        assertThat(apos.getCountFaltas()).isEqualTo(antes.getCountFaltas());
        assertClinicaGlobalAusente(pessoa);
    }

    @Test
    void grupoEEstadoClinicoEscrevemApenasNoVinculoDaUnidade() throws Exception {
        String clinico = login(profissional);
        String admin = login(administracao);
        String externo = login(profissionalB);
        var dados = cadastro("98765432100", "700000000000013", "Grupo", usfA);
        var criada = criarCadastro(clinico, dados);
        UUID pessoa = uuid(criada, "paciente");
        UUID vinculo = uuid(criada, "vinculo");
        enviar(post(RAIZ + "/pacientes/cadastro-unico/confirmar-vinculo"), externo, confirmacao(dados))
                .andExpect(status().isNoContent());
        var externoAntes = vinculos.findByPacienteId(pacientes.findByIdPublico(pessoa).orElseThrow().getId())
                .stream().filter(local -> !local.getIdPublico().equals(vinculo)).findFirst().orElseThrow();
        var grupo = resposta(enviar(post(RAIZ + "/grupos"), login(recepcao), Map.of(
                "tema", "Oficina sintética", "coordenadorId", profissional.getIdPublico(),
                "recorrencia", "UNICA", "dataPrimeiraSessao", HOJE.plusDays(1),
                "horario", "09:00", "participantesIds", List.of(pessoa))).andExpect(status().isOk()));
        long grupoId = grupo.path("grupo").asLong();
        enviar(get(RAIZ + "/grupos/{id}", grupoId), clinico, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(grupoId));
        enviar(get(RAIZ + "/grupos/{id}", grupoId), externo, null).andExpect(status().isNotFound());
        String sessao = RAIZ + "/grupos/sessoes/" + grupo.path("sessoes").get(0).asLong();
        var inicial = resposta(enviar(patch(sessao + "/status").param("novoStatus", "AGENDADA"), clinico, null)
                .andExpect(status().isOk()));
        PersistenciaIndicadoresLocaisIntegrationTests.RelogioHistorico.HISTORICO
                .set(Instant.parse("2026-11-25T14:00:00Z"));
        var presenca = Map.of("ocorreu", true, "version", inicial.path("version").asInt(),
                "frequencias", List.of(Map.of("pacienteId", pessoa, "statusPresenca", "PRESENTE")));
        enviar(post(sessao + "/confirmacao-ocorrencia"), externo, presenca).andExpect(status().isNotFound());
        var ocorrida = resposta(enviar(post(sessao + "/confirmacao-ocorrencia"), clinico, presenca)
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REALIZADA")));
        enviar(patch(sessao + "/frequencias"), clinico, Map.of("version", ocorrida.path("version").asInt(),
                "frequencias", List.of(Map.of("pacienteId", pessoa, "statusPresenca", "FALTOU")),
                "justificativa", JUSTIFICATIVA))
                .andExpect(status().isOk()).andExpect(jsonPath("$.participantes[0].statusPresenca").value("FALTOU"));
        String auditoriaColetiva = sessao + "/auditoria-correcoes";
        enviar(get(auditoriaColetiva), admin, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].justificativa").value(JUSTIFICATIVA))
                .andExpect(jsonPath("$.content[0].tipoCorrecao").value("GRUPO"))
                .andExpect(jsonPath("$.content[0].frequenciaAnterior").value("PRESENTE"))
                .andExpect(jsonPath("$.content[0].frequenciaNova").value("FALTOU"));
        enviar(get(auditoriaColetiva), clinico, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        enviar(get(auditoriaColetiva), login(recepcao), null).andExpect(status().isForbidden());
        enviar(get(auditoriaColetiva), login(outroProfissional), null).andExpect(status().isForbidden());
        enviar(get(auditoriaColetiva), externo, null).andExpect(status().isNotFound());

        String local = caminho(vinculo, pessoa);
        String versao = vinculos.findByIdPublico(vinculo).orElseThrow().getVersion().toString();
        enviar(post(local + "/historico").param("version", versao), clinico,
                Map.of("tipo", "BUSCA_ATIVA", "descricao", "Contato sintético.")).andExpect(status().isNoContent());
        var encerramento = Map.of("motivo", "ALTA_TERAPEUTICA", "statusPaciente", "ALTA_TERAPEUTICA");
        var fechado = resposta(enviar(patch(local + "/encerrar").param("version", versao), clinico, encerramento)
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ALTA_TERAPEUTICA")));
        enviar(patch(local + "/reativar").param("version", fechado.path("versao").asString()), admin,
                Map.of("motivo", JUSTIFICATIVA)).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ATIVO"));
        var externoDepois = vinculos.findByIdPublico(externoAntes.getIdPublico()).orElseThrow();
        assertThat(externoDepois.getVersion()).isEqualTo(externoAntes.getVersion());
        assertThat(externoDepois.getStatusPaciente()).isEqualTo(externoAntes.getStatusPaciente());
        assertThat(externoDepois.getCountFaltas()).isEqualTo(externoAntes.getCountFaltas());
        assertThat(externoDepois.getClassificacaoRisco()).isEqualTo(externoAntes.getClassificacaoRisco());
        assertClinicaGlobalAusente(pessoa);
    }

    @Test
    void doisCadastrosSimultaneosComOsMesmosDocumentosGeramUmaIdentidade() throws Exception {
        var dados = cadastro("39053344705", "800000000000028", "Concorrência", usfA);
        String primeiro = login(profissional);
        String segundo = login(administracao);
        var pronto = new CountDownLatch(2);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var um = executor.submit(() -> concorrer(post(RAIZ + "/pacientes"), primeiro, dados, pronto));
            var dois = executor.submit(() -> concorrer(post(RAIZ + "/pacientes"), segundo, dados, pronto));
            assertThat(List.of(um.get(10, TimeUnit.SECONDS), dois.get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(201, 409);
        }
        var identificada = pacientes.findByCpf("39053344705").orElseThrow();
        assertThat(vinculos.findByPacienteId(identificada.getId())).hasSize(1);
    }

    @Test
    void relatoriosExportamEAuditoriaDaListaPermaneceLocal() throws Exception {
        String admin = login(administracao);
        String operador = login(recepcao);
        var requisicao = UUID.randomUUID().toString();
        for (int i = 0; i < 2; i++) {
            enviar(get(RAIZ + "/pacientes/busca-ativa").param("requisicao", requisicao), operador, null)
                    .andExpect(status().isOk()).andExpect(jsonPath("$.selecaoIndeterminada").exists());
        }
        enviar(get(RAIZ + "/auditoria/busca-ativa"), admin, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].nomeAutor").value(recepcao.getNome()))
                .andExpect(jsonPath("$.content[0].nomeUnidade").value(usfA.getNomeUsf()))
                .andExpect(jsonPath("$.content[0].idRequisicao").value(requisicao));
        enviar(get(RAIZ + "/auditoria/busca-ativa"), operador, null).andExpect(status().isForbidden());
        enviar(get(RAIZ + "/relatorios/pendencias"), admin, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.pendentes").value(0));
        enviar(get(RAIZ + "/relatorios/pendencias"), operador, null).andExpect(status().isForbidden());
        enviar(get(RAIZ + "/relatorios/busca-ativa/pdf"), operador, null).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));
        enviar(get(RAIZ + "/relatorios/frequencia-grupos/excel"), admin, null).andExpect(status().isOk())
                .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
    }

    @Test
    void disponibilidadeConsolidadaEEscritaUsamHorariosEstritamenteFuturos() throws Exception {
        var token = login(recepcao);
        var externo = login(recepcaoB);
        var clinico = login(profissional);
        var pessoa = uuid(criarCadastro(token, cadastro("30123456711", "700000000000099",
                "Disponibilidade", usfA)), "paciente");
        tx.executeWithoutResult(ignorado -> {
            for (var dia : List.of(HOJE, HOJE.plusDays(1))) {
                var oferta = new DisponibilidadeExcecao();
                oferta.setUsuario(em.find(Usuario.class, profissional.getId()));
                oferta.setData(dia);
                oferta.setTurno(TurnoEnum.MANHA);
                oferta.setCapacidade(dia.equals(HOJE) ? 3 : 1);
                em.persist(oferta);
            }
        });
        var relogio = PersistenciaIndicadoresLocaisIntegrationTests.RelogioHistorico.HISTORICO;
        relogio.set(Instant.parse("2026-11-24T12:00:00Z"));
        String base = RAIZ + "/agendamentos";
        java.util.function.Supplier<MockHttpServletRequestBuilder> consulta = () -> get(base + "/disponibilidade").param("usuarioId", profissional.getIdPublico().toString())
                .param("dataInicio", HOJE.minusDays(1).toString()).param("dataFim", HOJE.plusDays(2).toString());
        enviar(consulta.get(), token, null).andExpect(status().isOk()).andExpect(jsonPath("$.hoje").value(HOJE.toString()))
                .andExpect(jsonPath("$.dias[0].situacao").value("PASSADO"))
                .andExpect(jsonPath("$.dias[1].situacao").value("COM_VAGAS"))
                .andExpect(jsonPath("$.dias[2].vagas").value(1))
                .andExpect(jsonPath("$.dias[3].situacao").value("SEM_CONFIGURACAO"));
        enviar(consulta.get(), externo, null).andExpect(status().isNotFound());
        enviar(consulta.get(), clinico, null).andExpect(status().isOk());
        for (var terceiro : List.of(outroProfissional, profissionalB)) {
            var idTerceiro = terceiro.getIdPublico();
            var outraOferta = get(base + "/disponibilidade").param("usuarioId", idTerceiro.toString())
                    .param("dataInicio", HOJE.toString()).param("dataFim", HOJE.toString());
            enviar(outraOferta, clinico, null).andExpect(status().isForbidden());
            var reservaDeTerceiro = reservaEm(pessoa, HOJE, "09:30");
            reservaDeTerceiro.put("usuarioId", idTerceiro);
            enviar(post(base), clinico, reservaDeTerceiro).andExpect(status().isForbidden());
        }
        enviar(get(base + "/horarios-disponiveis").param("usuarioId", profissional.getIdPublico().toString())
                .param("data", HOJE.toString()).param("turno", "MANHA"), token, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.horarios[0].hora").value("09:30:00"));
        for (var tentativa : List.of(reservaEm(pessoa, HOJE.minusDays(1), "09:30"),
                reservaEm(pessoa, HOJE, "08:30"), reservaEm(pessoa, HOJE, "09:00")))
            enviar(post(base), clinico, tentativa).andExpect(status().isUnprocessableContent());

        var original = resposta(enviar(post(base), clinico, reservaEm(pessoa, HOJE, "09:30"))
                .andExpect(status().isCreated()));
        var rotaOriginal = base + "/" + original.path("id").asLong();
        enviar(get(rotaOriginal), clinico, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.usuarioId").value(profissional.getIdPublico().toString()));
        enviar(get(rotaOriginal + "/remarcacao"), clinico, null).andExpect(status().isOk());
        var analogo = login(outroProfissional);
        enviar(get(rotaOriginal), analogo, null).andExpect(status().isNotFound());
        enviar(get(rotaOriginal + "/remarcacao"), analogo, null).andExpect(status().isNotFound());
        enviar(statusIndividual(rotaOriginal, original, "CANCELADO"), analogo, null).andExpect(status().isForbidden());

        var futura = resposta(enviar(post(base), login(administracao), reservaEm(pessoa, HOJE.plusDays(1), "09:30"))
                .andExpect(status().isCreated()));
        enviar(consulta.get(), token, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.dias[2].situacao").value("SEM_VAGAS"));
        enviar(post(base), clinico, reservaEm(pessoa, HOJE.plusDays(1), "10:00")).andExpect(status().isConflict());
        enviar(statusIndividual(base + "/" + futura.path("id").asLong(), futura, "CANCELADO"), clinico, null)
                .andExpect(status().isOk());
        enviar(consulta.get(), token, null).andExpect(status().isOk()).andExpect(jsonPath("$.dias[2].vagas").value(1));

        relogio.set(Instant.parse("2026-11-24T13:30:00Z"));
        var remarcacao = reservaEm(pessoa, HOJE, "10:00");
        remarcacao.put("agendamentoOriginalId", original.path("id").asLong());
        remarcacao.put("version", original.path("version").asInt());
        enviar(post(base), clinico, remarcacao).andExpect(status().isUnprocessableContent());
        remarcacao.put("horaAtendimento", "11:00");
        remarcacao.put("usuarioId", outroProfissional.getIdPublico());
        enviar(post(base), clinico, remarcacao).andExpect(status().isForbidden());
        enviar(post(base), analogo, remarcacao).andExpect(status().isForbidden());
        remarcacao.put("usuarioId", profissional.getIdPublico());
        enviar(post(base), clinico, remarcacao).andExpect(status().isCreated());

        // A janela de escrita de novas reservas não se aplica a fatos históricos.
        relogio.set(Instant.parse("2026-11-24T15:00:00Z"));
        var agendamentos = resposta(enviar(get(base + "/agenda/" + HOJE), token, null).andExpect(status().isOk()));
        var atendimento = agendamentos.valueStream().filter(a -> a.path("horaAtendimento").asString().equals("11:00:00"))
                .findFirst().orElseThrow();
        var rota = base + "/" + atendimento.path("id").asLong();
        var presente = resposta(enviar(statusIndividual(rota, atendimento, "PRESENTE"), clinico, null).andExpect(status().isOk()));
        enviar(patch(rota + "/frequencia/correcao"), clinico, Map.of("novaFrequencia", "FALTOU",
                "version", presente.path("version").asInt(), "justificativa", JUSTIFICATIVA))
                .andExpect(status().isOk()).andExpect(jsonPath("$.frequenciaAssistencial").value("FALTOU"));
        var pessoaInativa = criarCadastro(token, cadastro("45317828791", "700000000000102", "Vínculo inativo", usfA));
        var idInativo = uuid(pessoaInativa, "paciente");
        enviar(delete(caminho(uuid(pessoaInativa, "vinculo"), idInativo)).param("version", "0"),
                login(administracao), null).andExpect(status().is2xxSuccessful());
        enviar(post(base), clinico, reservaEm(idInativo, HOJE.plusDays(1), "09:30"))
                .andExpect(status().isUnprocessableContent());
    }

    private Map<String, Object> reservaEm(UUID paciente, LocalDate dia, String hora) {
        return new java.util.HashMap<>(Map.of("pacienteId", paciente, "usuarioId", profissional.getIdPublico(),
                "dataAgendamento", dia, "horaAtendimento", hora, "turnoAgendamento", "MANHA"));
    }

    @Test
    @Sql("/agenda-migration/h2/V33__registro_global_obito.sql")
    void obitoGlobalPreservaVinculosFrequenciasEIsolaDecisoesENotificacoes() throws Exception {
        var outros = tx.execute(ignorado -> List.of(usuario(TipoUsuario.ADMINISTRADOR, usfB),
                usuario(TipoUsuario.ADMINISTRADOR, usf()), usuario(TipoUsuario.ADMINISTRADOR, null)));
        tx.executeWithoutResult(ignorado -> em.find(Usuario.class, outros.get(2).getId()).setUnidadeAtuacao(UnidadeAtuacao.CAPS_II));
        String adminA = login(administracao), adminB = login(outros.get(0));
        String extra = login(outros.get(1)), caps = login(outros.get(2));
        String clinicoA = login(profissional), clinicoB = login(profissionalB), recepcaoA = login(recepcao);
        var dados = cadastro("21234567806", "700000000000072", "Óbito", usfA);
        var cadastrado = criarCadastro(adminA, dados);
        UUID paciente = uuid(cadastrado, "paciente"), vinculo = uuid(cadastrado, "vinculo");
        var cadastroLocal = caminho(vinculo, paciente);
        var rota = cadastroLocal + "/obito";
        enviar(post(RAIZ + "/pacientes/cadastro-unico/confirmar-vinculo"), adminB, confirmacao(dados)).andExpect(status().isNoContent());
        enviar(post(RAIZ + "/pacientes/cadastro-unico/confirmar-vinculo"), caps, confirmacao(dados)).andExpect(status().isNoContent());
        var global = pacientes.findByIdPublico(paciente).orElseThrow();
        var locais = vinculos.findByPacienteId(global.getId());
        var localB = locais.stream().filter(v -> v.getUnidadeChave().equals("USF:" + usfB.getId())).findFirst().orElseThrow();
        var localCaps = locais.stream().filter(v -> v.getUnidadeChave().equals("CAPS_II")).findFirst().orElseThrow();
        var rotaB = caminho(localB.getIdPublico(), paciente) + "/obito";
        var rotaCaps = caminho(localCaps.getIdPublico(), paciente);
        enviar(patch(caminho(localB.getIdPublico(), paciente) + "/encerrar").param("version", localB.getVersion().toString()),
                adminB, Map.of("motivo", "ALTA_TERAPEUTICA", "statusPaciente", "ALTA_TERAPEUTICA")).andExpect(status().isOk());
        enviar(delete(rotaCaps).param("version", localCaps.getVersion().toString()), caps, null).andExpect(status().isOk());
        var detalhe = RAIZ + "/pacientes/" + paciente + "/detalhe";
        var detalheObito = RAIZ + "/pacientes/" + paciente + "/obito";
        enviar(get(detalhe), caps, null).andExpect(status().isOk()).andExpect(jsonPath("$.paciente.nomeUnidade").value("CAPS II"));
        enviar(get(detalheObito), extra, null).andExpect(status().isNotFound());

        tx.executeWithoutResult(ignorado -> {
            for (var dia : List.of(HOJE, HOJE.plusDays(2))) {
                var oferta = new DisponibilidadeExcecao();
                oferta.setUsuario(em.find(Usuario.class, profissional.getId()));
                oferta.setData(dia);
                oferta.setTurno(TurnoEnum.MANHA);
                oferta.setCapacidade(10);
                em.persist(oferta);
            }
        });
        var historico = marcar(paciente, recepcaoA, "09:00");
        var atendimento = RAIZ + "/agendamentos/" + historico.path("id").asLong();
        enviar(statusIndividual(atendimento, historico, "PRESENTE"), recepcaoA, null).andExpect(status().isOk());
        var reserva = resposta(enviar(post(RAIZ + "/agendamentos"), recepcaoA, Map.of("pacienteId", paciente,
                "usuarioId", profissional.getIdPublico(), "dataAgendamento", HOJE.plusDays(2),
                "horaAtendimento", "09:00", "turnoAgendamento", "MANHA")).andExpect(status().isCreated()));
        var futuro = RAIZ + "/agendamentos/" + reserva.path("id").asLong();
        var outra = criarCadastro(adminA, cadastro("38125389113", "700000000000080", "Colega", usfA));
        UUID colega = uuid(outra, "paciente");
        var grupoHistorico = resposta(enviar(post(RAIZ + "/grupos"), recepcaoA, Map.of(
                "tema", "Histórico sintético de grupo", "coordenadorId", profissional.getIdPublico(),
                "recorrencia", "UNICA", "dataPrimeiraSessao", HOJE.plusDays(1), "horario", "10:00",
                "participantesIds", List.of(paciente, colega))).andExpect(status().isOk()));
        long idSessaoRealizada = grupoHistorico.path("sessoes").get(0).asLong();
        var sessaoRealizada = RAIZ + "/grupos/sessoes/" + idSessaoRealizada;
        var antesDaSessao = sessaoNaAgenda(HOJE.plusDays(1), idSessaoRealizada, clinicoA);
        var grupo = resposta(enviar(post(RAIZ + "/grupos"), recepcaoA, Map.of("tema", "Grupo sintético de óbito",
                "coordenadorId", profissional.getIdPublico(), "recorrencia", "UNICA", "dataPrimeiraSessao", HOJE.plusDays(2),
                "horario", "10:00", "participantesIds", List.of(paciente, uuid(outra, "paciente")))).andExpect(status().isOk()));
        long idSessaoFutura = grupo.path("sessoes").get(0).asLong();
        var sessao = RAIZ + "/grupos/sessoes/" + idSessaoFutura;

        PersistenciaIndicadoresLocaisIntegrationTests.RelogioHistorico.HISTORICO
                .set(Instant.parse("2026-11-25T14:00:00Z"));
        enviar(post(sessaoRealizada + "/confirmacao-ocorrencia"), clinicoA,
                Map.of("ocorreu", true, "version", antesDaSessao.path("version").asInt(), "frequencias",
                    List.of(Map.of("pacienteId", paciente, "statusPresenca", "PRESENTE"),
                            Map.of("pacienteId", colega, "statusPresenca", "PRESENTE")))).andExpect(status().isOk());
        var rotaColega = caminho(uuid(outra, "vinculo"), colega) + "/obito";
        var semData = pedidoObito(null);
        enviar(post(rota), recepcaoA, semData).andExpect(status().isForbidden());
        enviar(post(rota), extra, semData).andExpect(status().isNotFound());
        enviar(post(rota), adminA, pedidoObito(HOJE.plusDays(2))).andExpect(status().isUnprocessableContent());
        var aberta = resposta(enviar(post(rota), clinicoA, semData).andExpect(status().isCreated()));
        String solicitacao = rota + "/solicitacoes/" + uuid(aberta, "id") + "/decisao";
        enviar(post(rota), clinicoA, pedidoObito(null)).andExpect(status().isConflict());
        enviar(get(detalhe), recepcaoA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("ATIVO"));
        enviar(get(futuro), recepcaoA, null).andExpect(status().isOk()).andExpect(jsonPath("$.ocupaVaga").value(true));
        enviar(get(RAIZ + "/notificacoes"), adminA, null).andExpect(status().isOk()).andExpect(jsonPath("$.naoLidas").value(1));
        enviar(get(RAIZ + "/notificacoes"), adminB, null).andExpect(status().isOk()).andExpect(jsonPath("$.naoLidas").value(0));
        enviar(post(solicitacao), clinicoA, Map.of("decisao", "REJEITAR", "justificativa", JUSTIFICATIVA))
                .andExpect(status().isForbidden());
        enviar(post(solicitacao), adminA, Map.of("decisao", "REJEITAR", "justificativa", JUSTIFICATIVA)).andExpect(status().isOk());
        enviar(get(detalheObito), clinicoA, null).andExpect(status().isOk()).andExpect(jsonPath("$.solicitacoes[0].situacao").value("REJEITADO"));

        var pedido = resposta(enviar(post(rota), clinicoA, pedidoObito(HOJE.minusDays(1))).andExpect(status().isCreated()));
        enviar(post(rotaB), clinicoB, pedidoObito(null)).andExpect(status().isCreated());
        String aprovar = rota + "/solicitacoes/" + uuid(pedido, "id") + "/decisao";
        var aprovacao = Map.of("decisao", "APROVAR", "justificativa", JUSTIFICATIVA, "confirmouEfeitos", true);
        jdbc.execute("alter table tb_notificacao_obito add constraint teste_rejeitar_confirmado check (tipo <> 'CONFIRMADO' or destinatario_id <> " + outros.get(0).getId() + ")");
        try {
            var falhou = enviar(post(aprovar), adminA, aprovacao).andReturn().getResponse();
            assertThat(falhou.getStatus()).isGreaterThanOrEqualTo(400);
            enviar(get(futuro), recepcaoA, null).andExpect(status().isOk()).andExpect(jsonPath("$.ocupaVaga").value(true));
            assertThat(sessaoNaAgenda(HOJE.plusDays(2), idSessaoFutura, recepcaoA).path("participantes").size()).isEqualTo(2);
            enviar(get(detalhe), adminA, null).andExpect(status().isOk()).andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("ATIVO"));
        } finally {
            jdbc.execute("alter table tb_notificacao_obito drop constraint teste_rejeitar_confirmado");
        }
        enviar(post(aprovar), adminA, aprovacao).andExpect(status().isOk());
        enviar(post(aprovar), adminA, aprovacao).andExpect(status().isConflict());
        enviar(post(rotaB), adminB, pedidoObito(null)).andExpect(status().isConflict());
        enviar(get(detalheObito), clinicoB, null).andExpect(status().isOk()).andExpect(jsonPath("$.solicitacoes[0].situacao").value("SUPERADO"))
                .andExpect(jsonPath("$.auditoriaLocal").isEmpty());
        var ordem = resposta(enviar(get(detalheObito), recepcaoA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.atual.dataObito").value(HOJE.minusDays(1).toString()))
                .andExpect(jsonPath("$.solicitacoes").isEmpty())).path("atual");
        for (var token : List.of(adminA, adminB, caps))
            enviar(get(detalhe), token, null).andExpect(status().isOk()).andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("OBITO"));
        enviar(get(RAIZ + "/pacientes/busca-ativa").param("requisicao", UUID.randomUUID().toString()), adminA, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.alertas").isEmpty());
        enviar(get(atendimento), recepcaoA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.frequenciaAssistencial").value("PRESENTE")).andExpect(jsonPath("$.frequenciaEmRevisaoObito").value(true));
        enviar(get(futuro), recepcaoA, null).andExpect(status().isOk()).andExpect(jsonPath("$.ocupaVaga").value(false))
                .andExpect(jsonPath("$.frequenciaAssistencial").value("NAO_REGISTRADA"))
                .andExpect(jsonPath("$.motivoCancelamento").value("Óbito do paciente"));
        var sessaoFutura = sessaoNaAgenda(HOJE.plusDays(2), idSessaoFutura, recepcaoA);
        assertThat(sessaoFutura.path("status").asString()).isEqualTo("AGENDADA");
        assertThat(sessaoFutura.path("participantes").size()).isEqualTo(1);
        assertThat(sessaoFutura.path("participantes").get(0).path("pacienteId").asString()).isEqualTo(colega.toString());
        enviar(post(sessao + "/participantes").param("version", sessaoFutura.path("version").asString()),
                recepcaoA, Map.of("pacienteId", paciente)).andExpect(status().isConflict());
        enviar(post(RAIZ + "/grupos/" + grupo.path("grupo").asLong() + "/inscricoes-futuras"),
                clinicoA, Map.of("pacienteId", paciente)).andExpect(status().isConflict());
        enviar(post(RAIZ + "/agendamentos"), recepcaoA, Map.of("pacienteId", paciente,
                "usuarioId", profissional.getIdPublico(), "dataAgendamento", HOJE.plusDays(2),
                "horaAtendimento", "09:30", "turnoAgendamento", "MANHA")).andExpect(status().isConflict());
        enviar(post(RAIZ + "/agendamentos"), clinicoA, reservaEm(paciente, HOJE.plusDays(2), "09:30"))
                .andExpect(status().isConflict());
        enviar(post(RAIZ + "/pacientes/cadastro-unico/confirmar-vinculo"), extra, confirmacao(dados)).andExpect(status().isConflict());
        enviar(patch(rotaCaps + "/reativar").param("version", localCaps.getVersion().toString()), caps,
                Map.of("motivo", JUSTIFICATIVA)).andExpect(status().isConflict());
        var revisoes = RAIZ + "/pendencias/obito/frequencias";
        var revisao = resposta(enviar(get(revisoes), adminA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].fonte").value("SESSAO_GRUPO"))
                .andExpect(jsonPath("$[0].situacao").value("PENDENTE"))
                .andExpect(jsonPath("$[1].fonte").value("ATENDIMENTO_INDIVIDUAL"))).get(1);
        var sessoesHistoricas = sessaoNaAgenda(HOJE.plusDays(1), idSessaoRealizada, clinicoA);
        assertThat(sessoesHistoricas.path("participantes").valueStream()
                .filter(p -> p.path("pacienteId").asString().equals(paciente.toString()))
                .findFirst().orElseThrow().path("frequenciaEmRevisaoObito").asBoolean()).isTrue();
        enviar(get(revisoes), adminB, null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        enviar(post(rota + "/frequencias/" + uuid(revisao, "id") + "/decisao"), adminA,
                Map.of("decisao", "DESCONSIDERAR", "justificativa", JUSTIFICATIVA)).andExpect(status().isOk());

        var caixa = RAIZ + "/notificacoes";
        var notificacao = resposta(enviar(get(caixa), recepcaoA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.naoLidas").value(1)).andExpect(jsonPath("$.itens[0].tipo").value("CONFIRMADO"))).path("itens").get(0);
        enviar(put(caixa + "/" + uuid(notificacao, "id") + "/leitura"), adminA, null).andExpect(status().isNotFound());
        enviar(put(caixa + "/" + uuid(notificacao, "id") + "/leitura"), recepcaoA, null).andExpect(status().isNoContent());
        enviar(get(caixa), recepcaoA, null).andExpect(status().isOk()).andExpect(jsonPath("$.naoLidas").value(0));
        enviar(get(caixa), caps, null).andExpect(status().isOk()).andExpect(jsonPath("$.naoLidas").value(1));
        enviar(get(caixa), extra, null).andExpect(status().isOk()).andExpect(jsonPath("$.itens").isEmpty());
        var correcao = Map.of("registro", uuid(ordem, "id"), "justificativa", JUSTIFICATIVA, "confirmouEfeitos", true);
        enviar(post(rota + "/correcao"), clinicoA, correcao).andExpect(status().isForbidden());
        enviar(post(rota + "/correcao"), adminA, correcao).andExpect(status().isOk());
        enviar(get(detalhe), adminA, null).andExpect(status().isOk()).andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("ATIVO"));
        enviar(get(detalhe), adminB, null).andExpect(status().isOk()).andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("ALTA_TERAPEUTICA"));
        enviar(get(detalhe), caps, null).andExpect(status().isOk()).andExpect(jsonPath("$.paciente.indicadores.statusPaciente").value("INATIVO"));
        enviar(get(futuro), recepcaoA, null).andExpect(status().isOk()).andExpect(jsonPath("$.ocupaVaga").value(false));
        enviar(get(revisoes), adminA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].situacao").value("SEM_EFEITO"))
                .andExpect(jsonPath("$[1].situacao").value("DESCONSIDERADA"));
        enviar(get(caixa), caps, null).andExpect(status().isOk()).andExpect(jsonPath("$.naoLidas").value(2));
        assertThat(jdbc.queryForObject("select count(*) from tb_obito_evento where paciente_id=? and operacao='CONFIRMADO'",
                Long.class, global.getId())).isEqualTo(1);

        var pronto = new CountDownLatch(3);
        try (var executor = Executors.newFixedThreadPool(3)) {
            var um = executor.submit(() -> concorrer(post(rota), adminA, pedidoObito(null), pronto));
            var dois = executor.submit(() -> concorrer(post(rotaB), adminB, pedidoObito(null), pronto));
            var reservaConcorrente = executor.submit(() -> concorrer(post(RAIZ + "/agendamentos"), recepcaoA,
                    Map.of("pacienteId", paciente, "usuarioId", profissional.getIdPublico(), "dataAgendamento", HOJE.plusDays(2),
                            "horaAtendimento", "09:30", "turnoAgendamento", "MANHA"), pronto));
            assertThat(List.of(um.get(10, TimeUnit.SECONDS), dois.get(10, TimeUnit.SECONDS))).containsExactlyInAnyOrder(201, 409);
            assertThat(reservaConcorrente.get(10, TimeUnit.SECONDS)).isIn(201, 409);
        }
        enviar(get(RAIZ + "/agendamentos/agenda/" + HOJE.plusDays(2)), recepcaoA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.ocupaVaga == true)]").isEmpty());
        enviar(get(detalheObito), adminA, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.atual.dataObito").isEmpty());
        enviar(get(revisoes), adminA, null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
        enviar(post(rotaColega), adminA, pedidoObito(HOJE.plusDays(1))).andExpect(status().isCreated());
        enviar(get(revisoes), adminA, null).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
    }

    private JsonNode sessaoNaAgenda(LocalDate dia, long id, String token) throws Exception {
        return resposta(enviar(get(RAIZ + "/grupos/sessoes").param("dataInicio", dia.toString())
                .param("dataFim", dia.toString()), token, null).andExpect(status().isOk())).valueStream()
                .filter(sessao -> sessao.path("id").asLong() == id).findFirst().orElseThrow();
    }

    private static Map<String, Object> pedidoObito(LocalDate data) {
        var pedido = new java.util.HashMap<String,Object>();
        pedido.put("requisicao", UUID.randomUUID());
        pedido.put("dataObito", data);
        pedido.put("dataDesconhecida", data == null);
        pedido.put("fonte", "FAMILIAR");
        pedido.put("justificativa", JUSTIFICATIVA);
        pedido.put("confirmouEfeitos", true);
        return pedido;
    }

    @Test
    void montagemIncompletaOuComDevNaoPublicaRotasEBancoPersistenteFalhaAntesDaConexao() {
        var runner = new ApplicationContextRunner().withUserConfiguration(EscritoresHttpIsolados.class);
        runner.withPropertyValues("spring.profiles.active=test,ensaio-estado-local")
                .run(app -> assertThat(app).doesNotHaveBean(EscritoresVinculoController.Cadastro.class));
        runner.withPropertyValues("spring.profiles.active=test,ensaio-estado-local,escritores-http-local,dev")
                .run(app -> assertThat(app).doesNotHaveBean(EscritoresVinculoController.Cadastro.class));
        runner.withPropertyValues("spring.profiles.active=test,ensaio-estado-local,escritores-http-local",
                "spring.datasource.url=jdbc:h2:file:invalido")
                .run(app -> assertThat(app.getStartupFailure()).hasMessageContaining("banco H2 em memória"));
    }

    private int concorrer(MockHttpServletRequestBuilder req, String token, Object dados, CountDownLatch pronto)
            throws Exception {
        pronto.countDown();
        assertThat(pronto.await(5, TimeUnit.SECONDS)).isTrue();
        return enviar(req, token, dados).andReturn().getResponse().getStatus();
    }

    private UsfReferencia usf() {
        var usf = new UsfReferencia();
        usf.setNomeUsf("USF sintética");
        usf.setCnes(UUID.randomUUID().toString());
        em.persist(usf);
        return usf;
    }

    private Usuario usuario(TipoUsuario perfil, UsfReferencia usf) {
        var ator = new Usuario();
        ator.setNome("Ator sintético");
        ator.setEmail(UUID.randomUUID() + "@test.local");
        ator.setSenha(encoder.encode(SENHA));
        ator.setTipoUsuario(perfil);
        ator.setUnidadeAtuacao(UnidadeAtuacao.USF);
        ator.setUsfAtuacao(usf);
        em.persist(ator);
        return ator;
    }

    private static Map<String, Object> cadastro(String cpf, String cns, String nome, UsfReferencia usf) {
        return new java.util.HashMap<>(Map.ofEntries(Map.entry("cpf", cpf), Map.entry("cns", cns),
                Map.entry("nome", nome + " Pessoa Sintética"), Map.entry("nomeMae", nome + " Responsável Sintética"),
                Map.entry("dataNascimento", "1984-12-05"), Map.entry("sexo", "FEMININO"), Map.entry("racacor", "PARDA"),
                Map.entry("telefone", "81999990001"), Map.entry("situacaoRua", true),
                Map.entry("tipoAcompanhamento", "AMBOS"), Map.entry("usfReferencia", Map.of("id", usf.getId())),
                Map.entry("capsReferencia", "CAPS_AD")));
    }

    private static Map<String, Object> confirmacao(Map<String, Object> dados) {
        return Map.of("cpf", dados.get("cpf"), "cns", dados.get("cns"), "nome", dados.get("nome"),
                "nomeMae", dados.get("nomeMae"), "dataNascimento", dados.get("dataNascimento"),
                "tipoAcompanhamento", "GRUPO_TERAPEUTICO");
    }

    private JsonNode criarCadastro(String token, Map<String, Object> dados) throws Exception {
        return resposta(enviar(post(RAIZ + "/pacientes").param("ignorarSimilaridade", "true"), token, dados)
                .andExpect(status().isCreated()));
    }

    private JsonNode marcar(UUID pessoa, String token, String hora) throws Exception {
        var relogio = PersistenciaIndicadoresLocaisIntegrationTests.RelogioHistorico.HISTORICO;
        var anterior = relogio.get();
        relogio.set(Instant.parse("2026-11-24T10:00:00Z"));
        try {
            return resposta(enviar(post(RAIZ + "/agendamentos"), token, reservaEm(pessoa, HOJE, hora))
                    .andExpect(status().isCreated()));
        } finally {
            if (anterior == null) relogio.remove();
            else relogio.set(anterior);
        }
    }

    private static MockHttpServletRequestBuilder statusIndividual(String rota, JsonNode agenda, String status) {
        return patch(rota + "/status").param("version", agenda.path("version").asString()).param("novoStatus", status);
    }

    private void assertClinicaGlobalAusente(UUID pessoa) {
        var global = pacientes.findByIdPublico(pessoa).orElseThrow();
        assertThat(global.getStatusPaciente()).isNull();
        assertThat(global.getTipoAcompanhamento()).isNull();
        assertThat(global.getClassificacaoRisco()).isNull();
        assertThat(global.getIndicadoresPendentes()).isNull();
        assertThat(global.getGatilhoVisitaAcionado()).isNull();
        assertThat(global.getProfissionalReferencia()).isNull();
        assertThat(global.getDataUltimaPresenca()).isNull();
        assertThat(global.getCountFaltas()).isZero();
    }

    private String login(Usuario ator) throws Exception {
        return resposta(enviar(post("/api/auth/login"), null, Map.of("email", ator.getEmail(), "senha", SENHA))
                .andExpect(status().isOk())).path("token").asString();
    }

    private ResultActions enviar(MockHttpServletRequestBuilder req, String token, Object body) throws Exception {
        if (body != null) req.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        if (token != null) req.header("Authorization", "Bearer " + token);
        return mvc.perform(req);
    }

    private JsonNode resposta(ResultActions envio) throws Exception {
        return json.readTree(envio.andReturn().getResponse().getContentAsByteArray());
    }

    private static UUID uuid(JsonNode resposta, String campo) {
        return UUID.fromString(resposta.path(campo).asString());
    }

    private static String caminho(UUID vinculo, UUID pessoa) {
        return RAIZ + "/pacientes/" + pessoa + "/vinculos/" + vinculo;
    }
}
