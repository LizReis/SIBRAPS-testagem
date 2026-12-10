package com.pet.buscaativa.demonstracao;

import static org.assertj.core.api.Assertions.*;
import java.util.ArrayList;
import java.util.Collections;
import org.junit.jupiter.api.Test;
import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.enums.UnidadeAtuacao;

class UnidadesSinteticasTests {
    @Test
    void resolvePorCnesIndependentementeDaOrdemDosIds() {
        var unidades = new ArrayList<UsfReferencia>();
        long id = 100;
        for (String cnes : UnidadesSinteticas.CNES) {
            var u = new UsfReferencia();
            u.setId(id++);
            u.setCnes(cnes);
            unidades.add(u);
        }
        Collections.reverse(unidades);
        var mapa = UnidadesSinteticas.resolver(unidades);
        assertThat(mapa).hasSize(12);
        assertThat(mapa.get(new PlanoPopulacaoSintetica.Unidade(false, 0)).usf().getId()).isEqualTo(100L);
        assertThat(mapa.get(new PlanoPopulacaoSintetica.Unidade(true, 0)).tipo()).isEqualTo(UnidadeAtuacao.CAPS_AD);
        assertThat(mapa.get(new PlanoPopulacaoSintetica.Unidade(true, 2)).usf()).isNull();
        unidades.removeFirst();
        assertThatThrownBy(() -> UnidadesSinteticas.resolver(unidades)).isInstanceOf(IllegalStateException.class);
    }
}
