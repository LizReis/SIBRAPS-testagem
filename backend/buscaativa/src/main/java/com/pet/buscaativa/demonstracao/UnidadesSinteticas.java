package com.pet.buscaativa.demonstracao;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.enums.UnidadeAtuacao;

/** Resolve slots demonstrativos por CNES, nunca pela ordem de IDs do banco. */
public final class UnidadesSinteticas {
    private UnidadesSinteticas() {}
    public static final List<String> CNES = List.of("2520117", "7510462", "3924548",
            "9645349", "7683774", "2514699", "2519690", "3924564", "3727904");
    public record Destino(UnidadeAtuacao tipo, UsfReferencia usf) {}
    public static Map<PlanoPopulacaoSintetica.Unidade, Destino> resolver(List<UsfReferencia> referencias) {
        Objects.requireNonNull(referencias);
        var resultado = new LinkedHashMap<PlanoPopulacaoSintetica.Unidade, Destino>();
        for (int i = 0; i < CNES.size(); i++) {
            String cnes = CNES.get(i);
            var candidatos = referencias.stream().filter(u -> cnes.equals(u.getCnes())).toList();
            if (candidatos.size() != 1 || candidatos.getFirst().getId() == null
                    || candidatos.getFirst().getId() <= 0)
                throw new IllegalStateException("Referência CNES ausente, duplicada ou não persistida: " + cnes);
            resultado.put(new PlanoPopulacaoSintetica.Unidade(false, i),
                    new Destino(UnidadeAtuacao.USF, candidatos.getFirst()));
        }
        var modalidades = List.of(UnidadeAtuacao.CAPS_AD, UnidadeAtuacao.CAPS_I, UnidadeAtuacao.CAPS_II);
        for (int i = 0; i < modalidades.size(); i++)
            resultado.put(new PlanoPopulacaoSintetica.Unidade(true, i), new Destino(modalidades.get(i), null));
        return Map.copyOf(resultado);
    }
}
