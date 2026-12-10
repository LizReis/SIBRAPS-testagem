package com.pet.buscaativa.demonstracao;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import com.pet.buscaativa.entities.Endereco;
import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.dto.PacienteDTO;
import com.pet.buscaativa.entities.enums.*;

/** Geração pura: não grava registros nem consulta documentos ou serviços externos. */
public final class CadastroSintetico {
    private CadastroSintetico() {}

    public enum Moradia { ENDERECO, RUA_COM_REFERENCIA, RUA_SEM_REFERENCIA }
    public record Identidade(int ordinal, String nome, String mae, LocalDate nascimento,
            SexoEnum sexo, RacaCorEnum raca, String cpf, String cns, String telefone,
            Moradia moradia, TipoAcompanhamento acompanhamento) {
        public PacienteDTO dto(UsfReferencia usf, CapsEnum caps, UUID referencia) {
            Objects.requireNonNull(usf);
            Objects.requireNonNull(caps);
            Endereco endereco = switch (moradia) {
                case ENDERECO -> new Endereco(null, "Santo Antônio de Jesus", "BA",
                        "Bairro DEMO " + (ordinal % 9 + 1), "Logradouro fictício " + (ordinal % 31 + 1),
                        Integer.toString(ordinal), "Somente demonstração", "00000000");
                case RUA_COM_REFERENCIA -> new Endereco(null, "Santo Antônio de Jesus", "BA",
                        null, null, null, "Ponto fictício " + ordinal, null);
                case RUA_SEM_REFERENCIA -> null;
            };
            return new PacienteDTO(null, nome, mae, nascimento, null, sexo, raca, cns, cpf,
                    telefone, endereco, moradia != Moradia.ENDERECO, acompanhamento,
                    null, null, usf, caps, referencia, null);
        }
    }
    public record Conta(PlanoPopulacaoSintetica.Unidade unidade, TipoUsuario perfil, String nome, String email) {}

    public static List<Identidade> identidades(LocalDate inicio) {
        Objects.requireNonNull(inicio);
        var resultado = new ArrayList<Identidade>();
        for (var p : PlanoPopulacaoSintetica.gerar()) {
            int n = p.ordinal();
            var sexo = n % 97 == 0 ? SexoEnum.NAO_INFORMADO : n % 89 == 0 ? SexoEnum.OUTRO
                    : n % 83 == 0 ? SexoEnum.INTERSEXO : n % 2 == 0 ? SexoEnum.FEMININO : SexoEnum.MASCULINO;
            var moradia = n % 19 == 0 ? Moradia.RUA_SEM_REFERENCIA
                    : n % 13 == 0 ? Moradia.RUA_COM_REFERENCIA : Moradia.ENDERECO;
            var tipo = p.cenario() == PlanoPopulacaoSintetica.Cenario.GRUPO
                    ? TipoAcompanhamento.GRUPO_TERAPEUTICO
                    : n % 3 == 0 ? TipoAcompanhamento.AMBOS : TipoAcompanhamento.INDIVIDUAL;
            int idade = n % 17 == 0 ? 12 + n % 6 : 18 + n % 65;
            resultado.add(new Identidade(n, String.format(Locale.ROOT, "Pessoa DEMO %04d", n),
                    String.format(Locale.ROOT, "Mãe DEMO %04d", n),
                    inicio.minusYears(idade).minusDays(n % 365), sexo,
                    RacaCorEnum.values()[(n - 1) % RacaCorEnum.values().length],
                    cpf(n), cns(n), String.format(Locale.ROOT, "000%08d", n), moradia, tipo));
        }
        return List.copyOf(resultado);
    }

    /** Planeja contas sem senhas; reaproveitar o administrador inicial na unidade correspondente. */
    public static List<Conta> contas() {
        var resultado = new ArrayList<Conta>();
        for (int i = 0; i < PlanoPopulacaoSintetica.USFS + PlanoPopulacaoSintetica.CAPS; i++) {
            boolean caps = i >= PlanoPopulacaoSintetica.USFS;
            var unidade = new PlanoPopulacaoSintetica.Unidade(caps, caps ? i - PlanoPopulacaoSintetica.USFS : i);
            adicionar(resultado, unidade, TipoUsuario.ADMINISTRADOR, 1);
            adicionar(resultado, unidade, TipoUsuario.RECEPCAO, 1);
            for (int j = 1; j <= (i < 2 ? 5 : 4); j++) adicionar(resultado, unidade, TipoUsuario.PROFISSIONAL, j);
        }
        return List.copyOf(resultado);
    }
    private static void adicionar(List<Conta> contas, PlanoPopulacaoSintetica.Unidade unidade, TipoUsuario perfil, int n) {
        String id = perfil.name().toLowerCase(Locale.ROOT) + "-" + (unidade.caps() ? "caps" : "usf")
                + (unidade.indice() + 1) + "-" + n;
        contas.add(new Conta(unidade, perfil, "DEMO " + id, id + "@sibraps.test"));
    }
    // Documentos matematicamente válidos não são necessariamente reservados.
    // Utilizar exclusivamente no ambiente sintético; nunca consultar serviços externos.
    private static String cpf(int n) {
        String base = String.format(Locale.ROOT, "990%06d", n);
        String primeiro = base + digitoCpf(base);
        return primeiro + digitoCpf(primeiro);
    }
    private static int digitoCpf(String base) {
        int soma = 0;
        for (int i = 0; i < base.length(); i++) soma += (base.charAt(i) - '0') * (base.length() + 1 - i);
        int resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    }
    private static String cns(int n) {
        for (int k = 0; k < 11; k++) {
            String base = String.format(Locale.ROOT, "899000%06d%02d", n, k);
            int soma = 0;
            for (int i = 0; i < base.length(); i++) soma += (base.charAt(i) - '0') * (15 - i);
            int dv = (11 - soma % 11) % 11;
            if (dv < 10) return base + dv;
        }
        throw new IllegalStateException("Documento de teste não gerado.");
    }
}
