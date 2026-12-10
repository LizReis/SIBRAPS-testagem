package com.pet.buscaativa;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.DriverManager;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.entities.enums.UnidadeAtuacao;
import com.pet.buscaativa.repositories.UsfReferenciaRepository;
import com.pet.buscaativa.repositories.UsuarioRepository;
import com.pet.buscaativa.services.impl.SusApiAdapter;
import com.pet.buscaativa.services.impl.UsfSyncService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@EnabledIfEnvironmentVariable(named = "SIBRAPS_PG_TEST", matches = "true")
class PostgresqlOperacionalTests {
    // Somente serviço PostgreSQL descartável, local e isolado. Não lê DB_URL.
    private static final String SERVIDOR = "jdbc:postgresql://127.0.0.1:55432/";
    private static final String ADMIN = "administrador@test.local";
    private static final Instant ANTES = Instant.parse("2026-11-24T11:00:00Z");
    private static final java.util.concurrent.atomic.AtomicBoolean SUS_ONLINE = new java.util.concurrent.atomic.AtomicBoolean();
    private static final AtomicReference<Instant> INSTANTE = new AtomicReference<>(ANTES);
    private final String senha = UUID.randomUUID().toString();
    private final String jwt = Base64.getEncoder().encodeToString(SecurityTestSupport.randomBytes());
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient cliente = HttpClient.newHttpClient();

    @TestConfiguration(proxyBeanMethods = false)
    @Profile("supabase")
    @ConditionalOnProperty(name = "sibraps.testes.postgresql", havingValue = "true")
    static class InfraestruturaSintetica {
        @Bean @Primary SusApiAdapter susIndisponivel() {
            return new SusApiAdapter(null) {
                @Override public List<UsfReferencia> buscarUsfsSantoAntonio() {
                    if (!SUS_ONLINE.get()) throw new IllegalStateException("Indisponibilidade simulada");
                    var unidade = new UsfReferencia();
                    unidade.setCnes("2520117");
                    unidade.setNomeUsf("Nome de retorno sintético da API");
                    return List.of(unidade);
                }
            };
        }

        @Bean @Primary Clock relogio() {
            return new Clock() {
                @Override public ZoneId getZone() { return ZoneId.of("America/Bahia"); }
                @Override public Clock withZone(ZoneId zona) { return Clock.fixed(instant(), zona); }
                @Override public Instant instant() { return INSTANTE.get(); }
            };
        }
    }

    @Test
    void persisteECumpreAsRegrasOperacionaisAposReinicio() throws Exception {
        INSTANTE.set(ANTES);
        String banco = nomeBanco();
        comando("postgres", "create database " + banco);
        try {
            validarFluxo(banco);
        } finally {
            comando("postgres", "drop database " + banco);
            INSTANTE.set(ANTES);
            SUS_ONLINE.set(false);
        }
    }

    private void validarFluxo(String banco) throws Exception {
        String paciente;
        UUID unidadeExterna;
        long reserva;
        long totalAuditoria;
        try (var app = iniciar(banco, true)) {
            var sql = app.getBean(JdbcTemplate.class);
            assertThat(contar(sql, "select count(*) from flyway_schema_history where success and version in ('33','34')")).isEqualTo(2);
            assertThat(contar(sql, "select count(*) from tb_usuario")).isEqualTo(1);
            assertThat(sql.queryForObject("select ssl from pg_stat_ssl where pid=pg_backend_pid()", Boolean.class)).isTrue();
            assertThat(contar(sql, "select count(*) from tb_paciente")).isZero();
            var unidades = app.getBean(UsfReferenciaRepository.class);
            assertThat(unidades.count()).isEqualTo(30);
            var ids = unidades.findAllByOrderByIdAsc().stream().map(UsfReferencia::getId).toList();
            app.getBean(UsfSyncService.class).sincronizarUsfsDoSus();
            assertThat(unidades.findAllByOrderByIdAsc()).extracting(UsfReferencia::getId).containsExactlyElementsOf(ids);
            SUS_ONLINE.set(true);
            app.getBean(UsfSyncService.class).sincronizarUsfsDoSus();
            app.getBean(UsfSyncService.class).sincronizarUsfsDoSus();
            SUS_ONLINE.set(false);
            app.getBean(UsfSyncService.class).sincronizarUsfsDoSus();
            assertThat(unidades.findAllByOrderByIdAsc()).extracting(UsfReferencia::getId).containsExactlyElementsOf(ids);
            var local = unidades.findAllByOrderByIdAsc().stream().filter(u -> u.getCnes().equals("2520117")).findFirst().orElseThrow();
            assertThat(local.getNomeUsf()).isEqualTo("Nome de retorno sintético da API");
            var outroLocal = unidades.findAllByOrderByIdAsc().stream().filter(u -> !u.getId().equals(local.getId())).findFirst().orElseThrow();
            var profissional = criarUsuario(app, "profissional@test.local", TipoUsuario.PROFISSIONAL, local);
            var externo = criarUsuario(app, "externo@test.local", TipoUsuario.ADMINISTRADOR, outroLocal);
            unidadeExterna = externo.getIdPublico();
            String admin = login(app, ADMIN);
            String prof = login(app, profissional.getEmail());
            var novo = concorrer(app, "/api/pacientes?ignorarSimilaridade=true", admin, prof, cadastro(local.getId()));
            paciente = json.readTree(novo.body()).path("paciente").asString();
            String vinculo = json.readTree(novo.body()).path("vinculo").asString();
            assertThat(contar(sql, "select count(*) from tb_paciente where cpf_normalizado='11144477735' and cns_normalizado='800000000000001'")).isEqualTo(1);
            assertThat(contar(sql, "select count(*) from tb_vinculo_assistencial")).isEqualTo(1);
            for (var chave : Map.of("cpf", "111.444.777-35", "cns", "80000 0000000001").entrySet()) {
                assertThatThrownBy(() -> sql.update("insert into tb_paciente(id_publico,count_faltas,situacao_rua,"
                        + chave.getKey() + ") values (?,0,false,?)", UUID.randomUUID(), chave.getValue()))
                        .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
            }
            verificar(app, "GET", "/api/pacientes/" + paciente + "/prontuario", login(app, externo.getEmail()), null, 404);

            sql.update("insert into tb_disponibilidade_excecao(usuario_id,data,turno,capacidade) values (?,date '2026-11-25',1,4),(?,date '2026-11-26',1,4)",
                    profissional.getId(), profissional.getId());
            var pedido = Map.<String,Object>of("pacienteId", paciente, "usuarioId", profissional.getIdPublico(),
                    "dataAgendamento", "2026-11-25", "turnoAgendamento", "MANHA", "horaAtendimento", "09:00");
            var agendado = json.readTree(concorrer(app, "/api/agendamentos", admin, prof, pedido).body());
            reserva = agendado.path("id").asLong();
            String rota = "/api/agendamentos/" + reserva;
            INSTANTE.set(Instant.parse("2026-11-25T16:00:00Z"));
            var falta = verificar(app, "PATCH", rota + "/status?novoStatus=FALTOU&version=" + agendado.path("version").asInt(), prof, null, 200);
            var remarcar = new HashMap<>(pedido);
            remarcar.put("dataAgendamento", "2026-11-26");
            remarcar.put("agendamentoOriginalId", reserva);
            remarcar.put("situacaoAtendimento", "REMARCADO");
            remarcar.put("version", falta.path("version").asInt());
            var sucessor = verificar(app, "POST", "/api/agendamentos", prof, remarcar, 201);
            assertThat(sucessor.path("agendamentoOriginalId").asLong()).isEqualTo(reserva);
            var original = verificar(app, "GET", rota, admin, null, 200);
            verificar(app, "PATCH", rota + "/frequencia/correcao", prof, Map.of("novaFrequencia", "PRESENTE",
                    "version", original.path("version").asInt(), "justificativa", "Correção sintética validada pela equipe."), 200);
            var desatualizada = verificar(app, "PATCH", rota + "/frequencia/correcao", prof, Map.of("novaFrequencia", "FALTOU",
                    "version", falta.path("version").asInt(), "justificativa", "Versão sintética obsoleta."), 422);
            assertThat(desatualizada.path("code").asString()).isEqualTo("STALE_VERSION");

            var antes = contar(sql, "select count(*) from tb_movimento_evidencia_clinica");
            var tx = new TransactionTemplate(app.getBean(PlatformTransactionManager.class));
            tx.executeWithoutResult(status -> {
                sql.update("update tb_paciente set situacao_rua=false");
                assertThat(contar(sql, "select count(*) from tb_movimento_evidencia_clinica")).isEqualTo(antes + 1);
                status.setRollbackOnly();
            });
            assertThat(contar(sql, "select count(*) from tb_movimento_evidencia_clinica")).isEqualTo(antes);
            assertThatThrownBy(() -> sql.update("delete from tb_auditoria_correcao_frequencia"))
                    .isInstanceOf(DataIntegrityViolationException.class);

            verificar(app, "POST", "/api/pacientes/" + paciente + "/vinculos/" + vinculo + "/obito",
                    admin, Map.of("requisicao", UUID.randomUUID(), "dataObito", "2026-11-25",
                            "dataDesconhecida", false, "fonte", "DOCUMENTO", "descricaoFonte", "Documento sintético", "justificativa", "Documento sintético conferido pela unidade.",
                            "confirmouEfeitos", true), 201);
            assertThat(contar(sql, "select count(*) from tb_obito_ativo")).isEqualTo(1);
            assertThat(contar(sql, "select count(*) from tb_agendamento where id=" + sucessor.path("id").asLong()
                    + " and situacao_reserva='CANCELADA' and frequencia_assistencial='NAO_REGISTRADA'")).isEqualTo(1);
            totalAuditoria = contar(sql, "select count(*) from tb_agendamento_aud");
            assertThat(totalAuditoria).isPositive();
            conferirAssinatura(sql, "TB_AGENDAMENTO", reserva);
        }
        var fonte = new org.springframework.jdbc.datasource.DriverManagerDataSource(url(banco), "postgres", senha);
        fonte.setSchema("sibraps");
        var marco = com.pet.buscaativa.migration.MarcoHistoricoOffline.registrar(fonte, ZoneId.of("America/Bahia"));
        assertThat(marco.vinculos()).isEqualTo(1);
        try (var app = iniciar(banco, false)) {
            var sql = app.getBean(JdbcTemplate.class);
            assertThat(contar(sql, "select count(*) from flyway_schema_history where success and version in ('33','34')")).isEqualTo(2);
            assertThat(contar(sql, "select count(*) from tb_agendamento_aud")).isEqualTo(totalAuditoria);
            assertThat(contar(sql, "select count(*) from tb_usuario")).isEqualTo(3);
            assertThat(contar(sql, "select count(*) from tb_usf_referencia")).isEqualTo(30);
            assertThat(contar(sql, "select count(*) from tb_agendamento where id=" + reserva)).isEqualTo(1);
            verificar(app, "GET", "/api/pacientes/" + paciente + "/obito", login(app, ADMIN), null, 200);
            assertThat(app.getBean(UsuarioRepository.class).findAll()).extracting(Usuario::getIdPublico).contains(unidadeExterna);
        }
    }

    private static void conferirAssinatura(JdbcTemplate sql, String tabela, long id) {
        var colunas = com.pet.buscaativa.migration.AssinaturaEvidenciaClinica.FONTES.get(tabela);
        String assinatura = sql.queryForObject("select " + String.join(",", colunas) + " from " + tabela + " where id=?",
                (rs, n) -> {
                    var dados = new Object[colunas.size()];
                    for (int i = 0; i < dados.length; i++) dados[i] = rs.getObject(i + 1);
                    return com.pet.buscaativa.migration.AssinaturaEvidenciaClinica.calcular(tabela, dados);
                }, id);
        assertThat(sql.queryForObject("""
                select assinatura_atual from tb_movimento_evidencia_clinica
                where fonte=? and registro_atual=? order by id desc limit 1
                """, String.class, tabela, id)).isEqualTo(assinatura);
    }

    @Test
    void recusaConfiguracaoInvalidaESchemaDesconhecido() throws Exception {
        String banco = nomeBanco();
        comando("postgres", "create database " + banco);
        try {
            assertThatThrownBy(() -> iniciar(banco, false, "--spring.datasource.url=" + SERVIDOR + banco + "?sslmode=disable"))
                    .hasStackTraceContaining("DB_URL deve indicar PostgreSQL");
            comando(banco, "create schema sibraps; create table sibraps.desconhecida(id integer primary key)");
            comando(banco, "insert into sibraps.desconhecida values (1)");
            assertThatThrownBy(() -> iniciar(banco, false)).hasStackTraceContaining("migração");
            try (var c = DriverManager.getConnection(url(banco), "postgres", senha);
                 var st = c.createStatement(); var rs = st.executeQuery("select count(*) from sibraps.desconhecida")) {
                assertThat(rs.next()).isTrue();
                assertThat(rs.getInt(1)).isEqualTo(1);
                assertThat(c.getMetaData().getDatabaseProductName()).isEqualTo("PostgreSQL");
            }
        } finally {
            comando("postgres", "drop database " + banco);
        }
    }

    private HttpResponse<String> concorrer(ConfigurableApplicationContext app, String rota, String a, String b,
            Map<String, Object> dados) throws Exception {
        var largada = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var primeiro = executor.submit(() -> { largada.await(); return http(app, "POST", rota, a, dados); });
            var segundo = executor.submit(() -> { largada.await(); return http(app, "POST", rota, b, dados); });
            largada.countDown();
            var resultados = List.of(primeiro.get(20, TimeUnit.SECONDS), segundo.get(20, TimeUnit.SECONDS));
            assertThat(resultados.stream().map(HttpResponse::statusCode).toList()).containsExactlyInAnyOrder(201, 409);
            return resultados.stream().filter(r -> r.statusCode() == 201).findFirst().orElseThrow();
        }
    }

    private ConfigurableApplicationContext iniciar(String banco, boolean provisionar, String... extras) {
        var args = new java.util.ArrayList<>(List.of("--spring.config.location=file:src/main/resources/",
                "--spring.profiles.active=supabase", "--server.port=0", "--spring.main.banner-mode=off",
                "--logging.level.root=WARN", "--spring.datasource.url=" + url(banco),
                "--spring.datasource.username=postgres", "--spring.datasource.password=" + senha,
                "--JWT_SECRET_BASE64=" + jwt, "--sibraps.historico.automatico.habilitado=false",
                "--sibraps.testes.postgresql=true",
                "--SIBRAPS_PROVISIONAR_ADMIN=" + provisionar, "--SIBRAPS_ADMIN_EMAIL=" + ADMIN,
                "--SIBRAPS_ADMIN_SENHA=" + senha, "--SIBRAPS_ADMIN_CNES=2520117"));
        args.addAll(List.of(extras));
        return new SpringApplicationBuilder(BuscaativaApplication.class, InfraestruturaSintetica.class)
                .registerShutdownHook(false).run(args.toArray(String[]::new));
    }

    private Usuario criarUsuario(ConfigurableApplicationContext app, String email, TipoUsuario perfil,
                                  UsfReferencia unidade) {
        var usuario = new Usuario();
        usuario.setNome("Ator sintético");
        usuario.setEmail(email);
        usuario.setSenha(app.getBean(PasswordEncoder.class).encode(senha));
        usuario.setTipoUsuario(perfil);
        usuario.setUnidadeAtuacao(UnidadeAtuacao.USF);
        usuario.setUsfAtuacao(unidade);
        return app.getBean(UsuarioRepository.class).saveAndFlush(usuario);
    }

    private String login(ConfigurableApplicationContext app, String email) throws Exception {
        return verificar(app, "POST", "/api/auth/login", null, Map.of("email", email, "senha", senha), 200)
                .path("token").asString();
    }

    private JsonNode verificar(ConfigurableApplicationContext app, String metodo, String rota, String token,
                               Map<String, Object> dados, int esperado) throws Exception {
        var resposta = http(app, metodo, rota, token, dados);
        assertThat(resposta.statusCode()).as("%s %s (%s)", metodo, rota, resposta.body()).isEqualTo(esperado);
        return resposta.body().isEmpty() ? json.createObjectNode() : json.readTree(resposta.body());
    }

    private HttpResponse<String> http(ConfigurableApplicationContext app, String metodo, String rota, String token,
                                       Map<String, Object> dados) throws Exception {
        int porta = ((WebServerApplicationContext) app).getWebServer().getPort();
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + porta + rota))
                .timeout(java.time.Duration.ofSeconds(15));
        if (token != null) req.header("Authorization", "Bearer " + token);
        if (dados != null) req.header("Content-Type", "application/json");
        return cliente.send(req.method(metodo, dados == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(dados))).build(), HttpResponse.BodyHandlers.ofString());
    }

    private static Map<String, Object> cadastro(long unidade) {
        return Map.ofEntries(Map.entry("cpf", "11144477735"), Map.entry("cns", "800000000000001"),
                Map.entry("nome", "Pessoa Sintética"), Map.entry("nomeMae", "Mãe Sintética"),
                Map.entry("dataNascimento", "1984-12-05"), Map.entry("sexo", "FEMININO"), Map.entry("racacor", "PARDA"),
                Map.entry("telefone", "81900000001"), Map.entry("situacaoRua", true),
                Map.entry("tipoAcompanhamento", "AMBOS"), Map.entry("usfReferencia", Map.of("id", unidade)),
                Map.entry("capsReferencia", "CAPS_AD"));
    }

    private static long contar(JdbcTemplate sql, String consulta) {
        return sql.queryForObject(consulta, Long.class);
    }

    private void comando(String banco, String ddl) throws Exception {
        try (var c = DriverManager.getConnection(url(banco), "postgres", senha);
             var st = c.createStatement()) {
            st.execute(ddl);
        }
    }

    private static String nomeBanco() { return "sibraps_teste_" + UUID.randomUUID().toString().replace("-", ""); }
    private static String url(String banco) { return SERVIDOR + banco + "?sslmode=require"; }
}
