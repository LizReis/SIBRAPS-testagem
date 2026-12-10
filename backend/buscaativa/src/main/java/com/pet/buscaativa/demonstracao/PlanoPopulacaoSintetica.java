package com.pet.buscaativa.demonstracao;

import java.util.ArrayList;
import java.util.List;

/**
 * Plano determinístico, sem acesso a banco, sem dados pessoais e sem efeito na
 * inicialização da aplicação. Índices de unidade são slots, não IDs do banco.
 */
public final class PlanoPopulacaoSintetica {
    public static final String VERSAO = "demo-v1";
    public static final int TOTAL = 500;
    public static final int USFS = 9;
    public static final int CAPS = 3;

    private PlanoPopulacaoSintetica() {}

    public enum Cenario {
        REGULAR, FALTAS, FALTA_E_REMARCACAO, CORRECAO, CANCELAMENTO,
        GRUPO, ALTA, ABANDONO, INATIVACAO, TRANSFERENCIA, REATIVACAO, OBITO
    }

    public record Unidade(boolean caps, int indice) {}
    public record Pessoa(int ordinal, Unidade inicial, Unidade compartilhada,
                         Unidade transferencia, Cenario cenario) {}

    public static List<Pessoa> gerar() {
        var pessoas = new ArrayList<Pessoa>(TOTAL);
        for (int i = 0; i < TOTAL; i++) {
            var usf = new Unidade(false, i % USFS);
            var caps = new Unidade(true, i % CAPS);
            // 300 apenas USF, 100 apenas CAPS, 100 compartilhados.
            var inicial = i >= 300 && i < 400 ? caps : usf;
            var compartilhada = i >= 400 ? caps : null;
            // 50 transferências dentro das USFs: não alteram a categoria USF/CAPS.
            var transferencia = i < 50 ? new Unidade(false, (i + 1) % USFS) : null;
            var cenario = transferencia != null ? Cenario.TRANSFERENCIA
                    : switch (i % 20) {
                        case 0, 1, 2, 3, 4, 5, 6, 7 -> Cenario.REGULAR;
                        case 8, 9 -> Cenario.FALTAS;
                        case 10, 11 -> Cenario.FALTA_E_REMARCACAO;
                        case 12 -> Cenario.CORRECAO;
                        case 13 -> Cenario.CANCELAMENTO;
                        case 14 -> Cenario.GRUPO;
                        case 15 -> Cenario.ALTA;
                        case 16 -> Cenario.ABANDONO;
                        case 17 -> Cenario.INATIVACAO;
                        case 18 -> Cenario.REATIVACAO;
                        default -> Cenario.OBITO;
                    };
            pessoas.add(new Pessoa(i + 1, inicial, compartilhada, transferencia, cenario));
        }
        return List.copyOf(pessoas);
    }
}
