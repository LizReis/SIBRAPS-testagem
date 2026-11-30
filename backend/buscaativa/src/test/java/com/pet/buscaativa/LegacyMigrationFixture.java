package com.pet.buscaativa;

import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.io.*;
import java.util.*;
import javax.sql.DataSource;
import org.h2.tools.RunScript;
import org.h2.util.ScriptReader;
import com.pet.buscaativa.migration.AgendaMigrationTool;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;

final class LegacyMigrationFixture {
    private LegacyMigrationFixture() {}
    static DriverManagerDataSource empty(Path path) {
        return new DriverManagerDataSource("jdbc:h2:file:" + path.toAbsolutePath(), "sa", UUID.randomUUID().toString());
    }
    static DriverManagerDataSource legacy(Path path) throws Exception {
        return fromSql(path, "legacy-agenda-v0.sql");
    }
    static DriverManagerDataSource fromSql(Path path, String fixture) throws Exception {
        var source = empty(path);
        try (var connection = source.getConnection(); var reader = new InputStreamReader(
                Objects.requireNonNull(LegacyMigrationFixture.class.getResourceAsStream("/fixtures/" + fixture)), StandardCharsets.UTF_8)) {
            RunScript.execute(connection, reader);
        }
        return source;
    }
    static org.flywaydb.core.api.output.MigrateResult migrarAte(DataSource source, String versao) {
        return org.flywaydb.core.Flyway.configure().dataSource(source).table("sibraps_agenda_schema_history")
                .locations("classpath:agenda-migration/h2").baselineOnMigrate(true).baselineVersion("0")
                .javaMigrations(new com.pet.buscaativa.migration.V2__identificar_frequencias_legadas(),
                        new com.pet.buscaativa.migration.V6__identificar_responsabilidade_historica())
                .target(versao).cleanDisabled(true).load().migrate();
    }
    static DriverManagerDataSource esquemaLegado(Path path) throws Exception {
        var source = empty(path);
        try (var connection = source.getConnection();
                var sql = connection.createStatement();
                var reader = new ScriptReader(new InputStreamReader(Objects.requireNonNull(
                        LegacyMigrationFixture.class.getResourceAsStream("/fixtures/legacy-agenda-v0.sql")),
                        StandardCharsets.UTF_8))) {
            reader.setSkipRemarks(true);
            String comando;
            while ((comando = reader.readStatement()) != null) {
                var ddl = comando.stripLeading();
                if (ddl.startsWith("CREATE MEMORY TABLE ") || ddl.startsWith("ALTER TABLE "))
                    sql.execute(ddl);
            }
        }
        return source;
    }

    static void migrarDaV17AteV33(DataSource banco) throws Exception {
        AgendaMigrationTool.migrarTransicao(banco);
        AgendaMigrationTool.migrarCoberturaHistorica(banco);
        AgendaMigrationTool.migrarMarcoHistorico(banco);
        AgendaMigrationTool.migrarEvidenciaClinica(banco);
        AgendaMigrationTool.migrarFechamentoAutomatico(banco);
        AgendaMigrationTool.migrarResolucaoFrequencia(banco);
        AgendaMigrationTool.migrarReversaoResolucao(banco);
        AgendaMigrationTool.migrarAplicacaoPendencia(banco);
        AgendaMigrationTool.migrarEvidenciaResolucao(banco);
        AgendaMigrationTool.migrarProvaOrigem(banco);
        AgendaMigrationTool.migrarAplicacaoOrigem(banco);
        AgendaMigrationTool.migrarReversaoOrigem(banco);
        AgendaMigrationTool.migrarReaberturaOrigem(banco);
        AgendaMigrationTool.migrarEvidenciaOrigem(banco);
        AgendaMigrationTool.migrarDesignacaoSessao(banco);
        AgendaMigrationTool.migrarObitoGlobal(banco);
    }

    /** Prepara uma fixture histórica gravável antes de usar o mapeamento JPA atual. */
    static void prepararMapeamentoAtualDeSessao(DataSource source) {
        // Apenas o DDL aditivo da sessão, sem avançar a versão histórica ensaiada.
        var script = new ClassPathResource(
                "agenda-migration/h2/V32__designacao_profissional_sessao.sql");
        new ResourceDatabasePopulator(script).execute(source);
    }

    static void prepararObitoGlobal(DataSource source) {
        new ResourceDatabasePopulator(new ClassPathResource(
                "agenda-migration/h2/V33__registro_global_obito.sql")).execute(source);
    }

    static Map<String, List<String>> columns(DataSource source) {
        var jdbc = new JdbcTemplate(source); var result = new TreeMap<String, List<String>>();
        for (String table : jdbc.queryForList("select table_name from information_schema.tables where table_schema='PUBLIC'", String.class)) {
            result.put(table, jdbc.queryForList("select column_name from information_schema.columns where table_schema='PUBLIC' and table_name=? order by ordinal_position", String.class, table));
        }
        return result;
    }
    static Map<String, List<Map<String, Object>>> snapshot(DataSource source, Map<String, List<String>> columns) {
        var jdbc = new JdbcTemplate(source); var result = new TreeMap<String, List<Map<String, Object>>>();
        columns.forEach((table, names) -> {
            var selected = names.stream().map(LegacyMigrationFixture::quote).collect(java.util.stream.Collectors.joining(","));
            result.put(table, jdbc.queryForList("select " + selected + " from " + quote(table) + " order by " + selected));
        });
        return result;
    }
    static void backup(DataSource source, Path path) throws Exception {
        try (var connection = source.getConnection(); var statement = connection.createStatement()) {
            statement.execute("SCRIPT TO '" + path.toAbsolutePath().toString().replace("'", "''") + "'");
        }
    }
    static DriverManagerDataSource restore(Path path, Path script) throws Exception {
        var source = empty(path);
        try (var connection = source.getConnection(); var reader = Files.newBufferedReader(script)) { RunScript.execute(connection, reader); }
        return source;
    }
    private static String quote(String name) { return "\"" + name.replace("\"", "\"\"") + "\""; }
}
