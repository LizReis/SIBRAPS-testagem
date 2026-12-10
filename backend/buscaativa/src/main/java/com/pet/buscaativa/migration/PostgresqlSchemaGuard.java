package com.pet.buscaativa.migration;

import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;

/** Verifica as proteções físicas mesmo se alguém modificar o schema fora do Flyway. */
public final class PostgresqlSchemaGuard {
    private PostgresqlSchemaGuard() {}

    public static void verificar(DataSource fonte) {
        var jdbc = new JdbcTemplate(fonte);
        Boolean protegida = jdbc.queryForObject("""
                with esperados(tabela, gatilho, funcao, tipo) as (values
                        ('tb_aplicacao_origem_historica', 'tr_aplicacao_origem_append_only', 'trilha_append_only', 27),
                        ('tb_aplicacao_pendencia_resolucao', 'tr_aplicacao_pendencia_append_only', 'trilha_append_only', 27),
                        ('tb_auditoria_busca_ativa', 'tr_busca_ativa_append_only', 'trilha_append_only', 27),
                        ('tb_auditoria_correcao_frequencia', 'tr_correcao_append_only', 'trilha_append_only', 27),
                        ('tb_decisao_revisao_proveniencia', 'tr_decisao_revisao_append_only', 'trilha_append_only', 27),
                        ('tb_evento_estado_clinico_vinculo', 'tr_evento_estado_clinico_append_only', 'trilha_append_only', 27),
                        ('tb_vinculo_assistencial', 'tr_evidencia_clinica_f1', 'movimento_evidencia', 29),
                        ('tb_paciente', 'tr_evidencia_clinica_f2', 'movimento_evidencia', 29),
                        ('tb_agendamento', 'tr_evidencia_clinica_f3', 'movimento_evidencia', 29),
                        ('tb_grupo_terapeutico', 'tr_evidencia_clinica_f4', 'movimento_evidencia', 29),
                        ('tb_sessao_grupo', 'tr_evidencia_clinica_f5', 'movimento_evidencia', 29),
                        ('tb_sessao_grupo_participante', 'tr_evidencia_clinica_f6', 'movimento_evidencia', 29),
                        ('tb_evento_estado_clinico_vinculo', 'tr_evidencia_clinica_f7', 'movimento_evidencia', 29),
                        ('tb_movimento_evidencia_clinica', 'tr_evidencia_clinica_protecao1', 'trilha_append_only', 27),
                        ('tb_base_evidencia_clinica', 'tr_evidencia_clinica_protecao2', 'trilha_append_only', 27),
                        ('tb_item_base_evidencia_clinica', 'tr_evidencia_clinica_protecao3', 'trilha_append_only', 27),
                        ('tb_evidencia_origem_historica', 'tr_evidencia_origem_append_only', 'trilha_append_only', 27),
                        ('tb_evidencia_resolucao_historica', 'tr_evidencia_resolucao_append_only', 'trilha_append_only', 27),
                        ('tb_movimento_inventario_historico', 'tr_inventario_historico_append_only', 'trilha_append_only', 27),
                        ('tb_vinculo_assistencial', 'tr_inventario_historico_movimento', 'movimento_inventario', 29),
                        ('tb_marco_tecnico_historico', 'tr_marco_tecnico_historico_append_only', 'trilha_append_only', 27),
                        ('tb_observacao_historico_mensal', 'tr_observacao_historico_append_only', 'trilha_append_only', 27),
                        ('tb_pendencia_revisao_proveniencia', 'tr_pendencia_revisao_append_only', 'trilha_append_only', 27),
                        ('tb_prova_aprovacao_origem', 'tr_prova_origem_append_only', 'trilha_append_only', 27),
                        ('tb_reabertura_origem_historica', 'tr_reabertura_origem_append_only', 'trilha_append_only', 27),
                        ('tb_auditoria_regularizacao_cancelamento', 'tr_regularizacao_append_only', 'trilha_append_only', 27),
                        ('tb_resolucao_frequencia_local', 'tr_resolucao_frequencia_append_only', 'trilha_append_only', 27),
                        ('tb_reversao_origem_historica', 'tr_reversao_origem_append_only', 'trilha_append_only', 27),
                        ('tb_reversao_resolucao_frequencia', 'tr_reversao_resolucao_append_only', 'trilha_append_only', 27)
                )
                select not exists (
                    select 1 from esperados e where not exists (
                        select 1 from pg_catalog.pg_trigger t
                        join pg_catalog.pg_class c on c.oid = t.tgrelid
                        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                        join pg_catalog.pg_proc p on p.oid = t.tgfoid and p.pronamespace = n.oid
                        where n.nspname = 'sibraps' and c.relname = e.tabela
                          and t.tgname = e.gatilho and p.proname = e.funcao
                          and t.tgtype = e.tipo and t.tgenabled in ('O', 'A')
                    )
                )
                """, Boolean.class);
        if (!Boolean.TRUE.equals(protegida))
            throw new IllegalStateException("Triggers de evidência ou de auditoria ausentes ou desativados.");
        Long restricoes = jdbc.queryForObject("""
                select count(*) from pg_catalog.pg_constraint
                where connamespace = 'sibraps'::regnamespace and convalidated
                  and conname in ('uk_paciente_cpf_normalizado', 'uk_paciente_cns_normalizado',
                      'uk_excecao_usuario_data_turno', 'fk_regularizacao_identidade')
                """, Long.class);
        Long documentais = jdbc.queryForObject("""
                select count(*) from information_schema.columns
                where table_schema = 'sibraps' and table_name = 'tb_paciente' and is_generated = 'ALWAYS'
                  and ((column_name = 'cpf_normalizado' and generation_expression = ?)
                    or (column_name = 'cns_normalizado' and generation_expression = ?))
                """, Long.class, expressao("cpf"), expressao("cns"));
        if (restricoes != 4 || documentais != 2)
            throw new IllegalStateException("Restrições de identidade documental e assistencial incompletas.");
        Boolean exposta = jdbc.queryForObject("""
                select exists (select 1 from pg_roles
                    where rolname in ('anon', 'authenticated', 'service_role', 'authenticator')
                      and has_schema_privilege(oid, 'sibraps', 'USAGE'))
                """, Boolean.class);
        if (Boolean.TRUE.equals(exposta))
            throw new IllegalStateException("Permissões do schema sibraps expõem a API de dados.");
        ObitoGlobalSchemaGuard.verificar(fonte);
    }

    private static String expressao(String documento) {
        return "NULLIF(regexp_replace((" + documento + ")::text, '[^0-9]'::text, ''::text, 'g'::text), ''::text)";
    }
}
