package com.pet.buscaativa;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;

import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.pet.buscaativa.entities.Disponibilidade;
import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.entities.enums.TurnoEnum;
import com.pet.buscaativa.entities.enums.UnidadeAtuacao;
import com.pet.buscaativa.migration.AgendaMigrationTool;
import com.pet.buscaativa.repositories.DisponibilidadeRepository;
import com.pet.buscaativa.repositories.UsfReferenciaRepository;
import com.pet.buscaativa.repositories.UsuarioRepository;

/** Lançador local. Fica no classpath de testes junto do esquema sintético V0. */
public final class ValidacaoManualOperacional {
    private ValidacaoManualOperacional() {}

    public static void main(String[] args) throws Exception {
        boolean ci = args.length == 1 && "--ci".equals(args[0]);
        if (args.length != 0 && !ci) throw new IllegalArgumentException("Argumento de lançamento desconhecido.");

        String senha = System.getenv("SIBRAPS_DEV_FIXTURE_PASSWORD");
        if (senha == null || senha.length() < 16 || senha.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new IllegalArgumentException("Defina SIBRAPS_DEV_FIXTURE_PASSWORD com 16 a 72 bytes.");
        if (System.getenv("JWT_SECRET_BASE64") == null)
            throw new IllegalArgumentException("Defina JWT_SECRET_BASE64 antes de iniciar a validação.");

        var pasta = Files.createTempDirectory("sibraps-operacional-");
        var banco = LegacyMigrationFixture.esquemaLegado(pasta.resolve("validacao"));
        AgendaMigrationTool.migrar(banco);
        AgendaMigrationTool.migrarIdentidade(banco);
        LegacyMigrationFixture.migrarDaV17AteV32(banco);

        System.setProperty("spring.devtools.restart.enabled", "false");
        var builder = new SpringApplicationBuilder(BuscaativaApplication.class);
        if (ci) builder.sources(InfraestruturaCi.class);
        var app = builder.run(
                "--spring.config.location=file:src/main/resources/application.properties",
                "--spring.profiles.active=" + (ci ? "validacao-manual,validacao-manual-ci" : "validacao-manual"),
                "--spring.profiles.include=",
                "--spring.devtools.restart.enabled=false",
                "--server.address=127.0.0.1", "--server.port=8080",
                "--sibraps.usf.sincronizar=true",
                "--spring.datasource.url=" + banco.getUrl(),
                "--spring.datasource.username=" + banco.getUsername(),
                "--spring.datasource.password=" + banco.getPassword());
        try {
            criarContas(app, senha);
        } catch (RuntimeException e) {
            app.close();
            throw e;
        }
    }

    private static void criarContas(ConfigurableApplicationContext app, String senha) {
        var usfs = app.getBean(UsfReferenciaRepository.class).findAllByOrderByNomeUsfAsc();
        var unidadeA = usfs.isEmpty() ? null : usfs.getFirst();
        var unidadeB = usfs.size() < 2 ? null : usfs.get(1);
        criarContas(app, senha, "a", unidadeA, UnidadeAtuacao.CAPS_AD);
        criarContas(app, senha, "b", unidadeB, UnidadeAtuacao.CAPS_II);
    }

    private static void criarContas(ConfigurableApplicationContext app, String senha,
            String grupo, UsfReferencia usf, UnidadeAtuacao alternativa) {
        var usuarios = app.getBean(UsuarioRepository.class);
        var senhas = app.getBean(PasswordEncoder.class);
        var disponibilidades = app.getBean(DisponibilidadeRepository.class);
        for (var perfil : TipoUsuario.values()) {
            String nome = perfil.name().toLowerCase(Locale.ROOT) + "." + grupo;
            var usuario = new Usuario();
            usuario.setNome(nome + " demonstrativo");
            usuario.setEmail(nome + "@test.local");
            usuario.setSenha(senhas.encode(senha));
            usuario.setTipoUsuario(perfil);
            usuario.setUnidadeAtuacao(usf == null ? alternativa : UnidadeAtuacao.USF);
            usuario.setUsfAtuacao(usf);
            usuarios.save(usuario);

            if (perfil == TipoUsuario.PROFISSIONAL) {
                for (var dia : DayOfWeek.values()) {
                    var horario = new Disponibilidade();
                    horario.setUsuario(usuario);
                    horario.setDiaDaSemana(dia);
                    horario.setTurno(TurnoEnum.MANHA);
                    horario.setCapacidade(6);
                    disponibilidades.save(horario);
                }
            }
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    @Profile("validacao-manual-ci")
    static class InfraestruturaCi {
        @Bean
        @Primary
        Clock relogioCi() {
            return Clock.fixed(Instant.parse("2026-11-24T11:00:00Z"), ZoneId.of("America/Bahia"));
        }

        @Bean
        @Primary
        SusApiAdapterFixture susSimulado() {
            return new SusApiAdapterFixture();
        }
    }

    static class SusApiAdapterFixture extends com.pet.buscaativa.services.impl.SusApiAdapter {
        SusApiAdapterFixture() { super(null); }

        @Override
        public List<UsfReferencia> buscarUsfsSantoAntonio() {
            return List.of(usf("9000001", "USF sintética A"), usf("9000002", "USF sintética B"));
        }

        private static UsfReferencia usf(String cnes, String nome) {
            var usf = new UsfReferencia();
            usf.setCnes(cnes);
            usf.setNomeUsf(nome);
            return usf;
        }
    }
}
