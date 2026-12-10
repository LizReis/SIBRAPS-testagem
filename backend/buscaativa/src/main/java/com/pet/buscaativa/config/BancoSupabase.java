package com.pet.buscaativa.config;

import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.flywaydb.core.Flyway;
import org.springframework.core.env.Environment;

public final class BancoSupabase {
    private static final String SCHEMA = "sibraps";

    private BancoSupabase() {}

    static void validarConfiguracao(Environment ambiente) {
        if (ambiente.matchesProfiles("test", "dev", "validacao-manual", "validacao-manual-ci")
                || !"org.postgresql.Driver".equals(ambiente.getProperty("spring.datasource.driver-class-name"))
                || !SCHEMA.equals(ambiente.getProperty("spring.datasource.hikari.schema"))
                || !SCHEMA.equals(ambiente.getProperty("spring.jpa.properties.hibernate.default_schema"))) {
            throw new IllegalStateException("Use o perfil supabase isolado e o schema sibraps.");
        }
        validarUrl(ambiente.getProperty("spring.datasource.url", ""));
        com.pet.buscaativa.services.impl.JwtKeyPolicy.production().validarConfiguracao(
                ambiente.getProperty("JWT_SECRET_BASE64"));
        for (String propriedade : new String[]{"spring.datasource.username", "spring.datasource.password"}) {
            String valor = ambiente.getProperty(propriedade, "");
            if (valor.isBlank() || valor.startsWith("${")) {
                throw new IllegalStateException("Defina DB_USERNAME e DB_PASSWORD para o perfil supabase.");
            }
        }
    }

    public static void validarUrl(String url) {
        if (!url.matches("jdbc:postgresql://(?:[a-zA-Z0-9.-]+|\\[[a-fA-F0-9:]+\\])(?::[0-9]{1,5})?/[a-zA-Z0-9_-]+\\?sslmode=(?:require|verify-full)(?:&sslrootcert=[a-zA-Z0-9./_%~-]+)?")) {
            throw new IllegalStateException("DB_URL deve indicar PostgreSQL com sslmode=require ou verify-full, sem credenciais no URL.");
        }
    }

    static void preparar(DataSource fonte, boolean migrar) {
        try {
            var jdbc = new JdbcTemplate(fonte);
            Boolean legado = jdbc.queryForObject("""
                    select to_regclass('public.tb_paciente') is not null
                        or to_regclass('public.tb_usuario') is not null
                        or to_regclass('public.sibraps_agenda_schema_history') is not null
                    """, Boolean.class);
            if (Boolean.TRUE.equals(legado))
                throw new IllegalStateException("Foi encontrado um schema SIBRAPS fora do schema dedicado.");
            var flyway = Flyway.configure().dataSource(fonte)
                    .defaultSchema(SCHEMA).schemas(SCHEMA).createSchemas(migrar)
                    .locations("classpath:agenda-migration/postgresql")
                    .baselineOnMigrate(false).cleanDisabled(true)
                    .ignoreMigrationPatterns(new String[0]).load();
            if (migrar) flyway.migrate();
            flyway.validate();
            if (flyway.info().current() == null || flyway.info().pending().length != 0)
                throw new IllegalStateException("Migrações PostgreSQL pendentes.");
            com.pet.buscaativa.migration.PostgresqlSchemaGuard.verificar(fonte);
        } catch (RuntimeException erro) {
            if (fonte instanceof com.zaxxer.hikari.HikariDataSource pool) pool.close();
            // A causa JDBC, mensagens do servidor e URLs não devem vazar para logs de inicialização.
            if (erro instanceof org.flywaydb.core.api.FlywayException flyway
                    && flyway.getErrorCode() != null) {
                throw new IllegalStateException("PostgreSQL: falha de conexão ou migração (" + flyway.getErrorCode()
                        + "). Confira DB_URL, TLS, permissões e o histórico Flyway do schema sibraps.");
            }
            throw new IllegalStateException("PostgreSQL: confira conectividade TLS, credenciais, privilégios, "
                    + "migrações pendentes e integridade do schema sibraps.");
        }
    }
}
