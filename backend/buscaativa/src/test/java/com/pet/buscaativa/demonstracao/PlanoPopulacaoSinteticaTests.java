package com.pet.buscaativa.demonstracao;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.Test;

class PlanoPopulacaoSinteticaTests {
    @Test
    void distribuiIdentidadesVinculosECenariosSemAcessarBanco() {
        var plano = PlanoPopulacaoSintetica.gerar();
        assertThat(plano).hasSize(500).doesNotHaveDuplicates();
        assertThat(plano).extracting(PlanoPopulacaoSintetica.Pessoa::ordinal)
                .doesNotHaveDuplicates();
        assertThat(plano).isEqualTo(PlanoPopulacaoSintetica.gerar());
        assertThat(plano.stream().filter(p -> !p.inicial().caps() && p.compartilhada() == null).count()).isEqualTo(300);
        assertThat(plano.stream().filter(p -> p.inicial().caps()).count()).isEqualTo(100);
        assertThat(plano.stream().filter(p -> p.compartilhada() != null).count()).isEqualTo(100);
        assertThat(plano.stream().filter(p -> p.transferencia() != null).count()).isEqualTo(50);
        assertThat(plano.stream().mapToInt(p -> 1 + (p.compartilhada() == null ? 0 : 1)
                + (p.transferencia() == null ? 0 : 1)).sum()).isEqualTo(650);
        assertThat(plano).allSatisfy(p -> {
            assertThat(p.inicial().indice()).isBetween(0, p.inicial().caps() ? 2 : 8);
            if (p.compartilhada() != null) {
                assertThat(p.compartilhada().caps()).isTrue();
                assertThat(p.compartilhada().indice()).isBetween(0, 2);
            }
            if (p.transferencia() != null) {
                assertThat(p.transferencia().caps()).isFalse();
                assertThat(p.transferencia()).isNotEqualTo(p.inicial());
                assertThat(p.transferencia().indice()).isBetween(0, 8);
            }
        });
        assertThat(plano.stream().map(PlanoPopulacaoSintetica.Pessoa::cenario).distinct().count())
                .isEqualTo(PlanoPopulacaoSintetica.Cenario.values().length);
    }
}
