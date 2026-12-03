package com.pet.buscaativa.migration;

import java.sql.SQLException;
import javax.sql.DataSource;

public final class ObitoGlobalSchemaGuard {
    private ObitoGlobalSchemaGuard() {}

    public static void verificar(DataSource fonte) {
        try (var conexao = fonte.getConnection(); var consulta = conexao.createStatement()) {
            for (var tabela : new String[]{"tb_obito_evento", "tb_obito_ativo", "tb_obito_solicitacao_fechamento",
                    "tb_obito_efeito", "tb_obito_frequencia", "tb_obito_frequencia_decisao", "vw_obito_frequencia_revisao",
                    "tb_notificacao_obito"}) {
                try (var estruturas = consulta.executeQuery("select 1 from " + tabela + " where 1=0")) {
                    // A consulta exige que a estrutura física e as dependências da visão estejam presentes.
                }
            }
        } catch (SQLException erro) {
            throw new IllegalStateException("Banco operacional requer o registro global de óbito V33 completo.", erro);
        }
    }
}
