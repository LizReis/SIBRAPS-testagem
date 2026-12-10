-- Equivalentes PostgreSQL dos triggers Java da cadeia H2.
CREATE FUNCTION trilha_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    RAISE EXCEPTION 'A trilha clínica não permite alteração ou exclusão.' USING ERRCODE = '23514';
END
$$;

CREATE FUNCTION movimento_inventario() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND (OLD.id, OLD.paciente_id, OLD.unidade_chave)
        IS NOT DISTINCT FROM (NEW.id, NEW.paciente_id, NEW.unidade_chave) THEN
        RETURN NULL;
    END IF;
    INSERT INTO sibraps.tb_movimento_inventario_historico
        (operacao, vinculo_anterior, paciente_anterior, unidade_anterior,
         vinculo_atual, paciente_atual, unidade_atual)
    VALUES (CASE TG_OP WHEN 'INSERT' THEN 'INCLUSAO' WHEN 'DELETE' THEN 'EXCLUSAO' ELSE 'ALTERACAO' END,
            OLD.id, OLD.paciente_id, OLD.unidade_chave, NEW.id, NEW.paciente_id, NEW.unidade_chave);
    RETURN NULL;
END
$$;

-- Mesmo enquadramento UTF-8, tamanho big-endian e marcador null da assinatura V21.
CREATE FUNCTION enquadrar_evidencia(valor text) RETURNS bytea
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
    SELECT CASE WHEN valor IS NULL THEN int4send(-1)
        ELSE int4send(octet_length(convert_to(valor, 'UTF8'))) || convert_to(valor, 'UTF8') END
$$;

CREATE FUNCTION assinatura_evidencia(fonte text, linha jsonb, colunas text[]) RETURNS text
LANGUAGE plpgsql STABLE STRICT SET search_path = pg_catalog AS $$
DECLARE
    campo text;
    valor text;
    dados bytea := sibraps.enquadrar_evidencia('SIBRAPS-COBERTURA-V21') || sibraps.enquadrar_evidencia(upper(fonte));
BEGIN
    FOREACH campo IN ARRAY colunas LOOP
        valor := linha ->> campo;
        IF campo IN ('hora_atendimento', 'horario') THEN
            valor := regexp_replace(valor, '^([0-9]{2}:[0-9]{2}):00$', '\1');
        ELSIF campo = 'ocorrido_em' AND valor IS NOT NULL THEN
            valor := to_char(valor::timestamptz AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US');
            valor := regexp_replace(valor, '\.000000$', '');
            valor := regexp_replace(valor, '(\.[0-9]{3})000$', '\1');
            valor := regexp_replace(valor, ':00$', '') || 'Z';
        END IF;
        dados := dados || sibraps.enquadrar_evidencia(upper(campo)) || sibraps.enquadrar_evidencia(valor);
    END LOOP;
    RETURN encode(sha256(dados), 'hex');
END
$$;

CREATE FUNCTION movimento_evidencia() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    anterior text := sibraps.assinatura_evidencia(TG_TABLE_NAME, to_jsonb(OLD), TG_ARGV);
    atual text := sibraps.assinatura_evidencia(TG_TABLE_NAME, to_jsonb(NEW), TG_ARGV);
BEGIN
    IF anterior IS NOT DISTINCT FROM atual THEN RETURN NULL; END IF;
    INSERT INTO sibraps.tb_movimento_evidencia_clinica
        (fonte, operacao, registro_anterior, registro_atual, assinatura_anterior, assinatura_atual)
    VALUES (upper(TG_TABLE_NAME), CASE TG_OP WHEN 'INSERT' THEN 'INCLUSAO'
                 WHEN 'DELETE' THEN 'EXCLUSAO' ELSE 'ALTERACAO' END,
            OLD.id, NEW.id, anterior, atual);
    RETURN NULL;
END
$$;

CREATE TRIGGER tr_aplicacao_origem_append_only BEFORE UPDATE OR DELETE ON tb_aplicacao_origem_historica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_aplicacao_pendencia_append_only BEFORE UPDATE OR DELETE ON tb_aplicacao_pendencia_resolucao
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_busca_ativa_append_only BEFORE UPDATE OR DELETE ON tb_auditoria_busca_ativa
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_correcao_append_only BEFORE UPDATE OR DELETE ON tb_auditoria_correcao_frequencia
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_decisao_revisao_append_only BEFORE UPDATE OR DELETE ON tb_decisao_revisao_proveniencia
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_evento_estado_clinico_append_only BEFORE UPDATE OR DELETE ON tb_evento_estado_clinico_vinculo
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_evidencia_clinica_f1 AFTER INSERT OR UPDATE OR DELETE ON tb_vinculo_assistencial
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'id_publico', 'paciente_id', 'unidade_atuacao', 'usf_atuacao_id', 'unidade_chave', 'status_paciente', 'tipo_acompanhamento', 'count_faltas', 'data_ultima_presenca', 'classificacao_risco', 'gatilho_visita', 'indicadores_pendentes', 'pendencia_empate_local');
CREATE TRIGGER tr_evidencia_clinica_f2 AFTER INSERT OR UPDATE OR DELETE ON tb_paciente
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'situacao_rua');
CREATE TRIGGER tr_evidencia_clinica_f3 AFTER INSERT OR UPDATE OR DELETE ON tb_agendamento
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'paciente_id', 'usuario_id', 'unidade_origem_chave', 'agendamento_original_id', 'data_agendamento', 'hora_atendimento', 'remarcacao_apos_falta', 'situacao_reserva', 'frequencia_assistencial', 'migracao_pendente');
CREATE TRIGGER tr_evidencia_clinica_f4 AFTER INSERT OR UPDATE OR DELETE ON tb_grupo_terapeutico
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'unidade_origem_chave');
CREATE TRIGGER tr_evidencia_clinica_f5 AFTER INSERT OR UPDATE OR DELETE ON tb_sessao_grupo
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'grupo_id', 'unidade_origem_chave', 'data_sessao', 'horario', 'status', 'responsavel_atendimento_id', 'responsabilidade_pendente', 'motivo_responsabilidade_pendente', 'origem_responsabilidade');
CREATE TRIGGER tr_evidencia_clinica_f6 AFTER INSERT OR UPDATE OR DELETE ON tb_sessao_grupo_participante
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'paciente_id', 'sessao_grupo_id', 'status_presenca');
CREATE TRIGGER tr_evidencia_clinica_f7 AFTER INSERT OR UPDATE OR DELETE ON tb_evento_estado_clinico_vinculo
    FOR EACH ROW EXECUTE FUNCTION movimento_evidencia('id', 'vinculo_id', 'unidade_chave', 'ator_id', 'ocorrido_em', 'natureza', 'status_anterior', 'status_resultante', 'motivo', 'descricao');
CREATE TRIGGER tr_evidencia_clinica_protecao1 BEFORE UPDATE OR DELETE ON tb_movimento_evidencia_clinica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_evidencia_clinica_protecao2 BEFORE UPDATE OR DELETE ON tb_base_evidencia_clinica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_evidencia_clinica_protecao3 BEFORE UPDATE OR DELETE ON tb_item_base_evidencia_clinica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_evidencia_origem_append_only BEFORE UPDATE OR DELETE ON tb_evidencia_origem_historica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_evidencia_resolucao_append_only BEFORE UPDATE OR DELETE ON tb_evidencia_resolucao_historica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_inventario_historico_append_only BEFORE UPDATE OR DELETE ON tb_movimento_inventario_historico
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_inventario_historico_movimento AFTER INSERT OR UPDATE OR DELETE ON tb_vinculo_assistencial
    FOR EACH ROW EXECUTE FUNCTION movimento_inventario();
CREATE TRIGGER tr_marco_tecnico_historico_append_only BEFORE UPDATE OR DELETE ON tb_marco_tecnico_historico
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_observacao_historico_append_only BEFORE UPDATE OR DELETE ON tb_observacao_historico_mensal
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_pendencia_revisao_append_only BEFORE UPDATE OR DELETE ON tb_pendencia_revisao_proveniencia
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_prova_origem_append_only BEFORE UPDATE OR DELETE ON tb_prova_aprovacao_origem
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_reabertura_origem_append_only BEFORE UPDATE OR DELETE ON tb_reabertura_origem_historica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_regularizacao_append_only BEFORE UPDATE OR DELETE ON tb_auditoria_regularizacao_cancelamento
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_resolucao_frequencia_append_only BEFORE UPDATE OR DELETE ON tb_resolucao_frequencia_local
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_reversao_origem_append_only BEFORE UPDATE OR DELETE ON tb_reversao_origem_historica
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();
CREATE TRIGGER tr_reversao_resolucao_append_only BEFORE UPDATE OR DELETE ON tb_reversao_resolucao_frequencia
    FOR EACH ROW EXECUTE FUNCTION trilha_append_only();

-- O schema da aplicação fica fora da API pública. Revoga grants herdados dos defaults do projeto.
REVOKE ALL ON ALL TABLES IN SCHEMA sibraps FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA sibraps FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sibraps FROM PUBLIC;
DO $$
DECLARE papel text;
BEGIN
    FOR papel IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role', 'authenticator') LOOP
        EXECUTE format('REVOKE ALL ON SCHEMA sibraps FROM %I', papel);
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA sibraps FROM %I', papel);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA sibraps FROM %I', papel);
        EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA sibraps FROM %I', papel);
    END LOOP;
END
$$;
