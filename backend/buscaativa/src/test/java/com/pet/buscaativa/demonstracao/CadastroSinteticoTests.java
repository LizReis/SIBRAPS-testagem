package com.pet.buscaativa.demonstracao;

import static org.assertj.core.api.Assertions.assertThat;
import java.time.LocalDate;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.entities.enums.CapsEnum;
import com.pet.buscaativa.entities.enums.TipoUsuario;

class CadastroSinteticoTests {
    @Test
    void geraIdentidadesUnicasEValidaDto() {
        var inicio = LocalDate.of(2025, 12, 1);
        var pessoas = CadastroSintetico.identidades(inicio);
        assertThat(pessoas).hasSize(500).isEqualTo(CadastroSintetico.identidades(inicio));
        assertThat(pessoas).extracting(CadastroSintetico.Identidade::cpf).doesNotHaveDuplicates();
        assertThat(pessoas).extracting(CadastroSintetico.Identidade::cns).doesNotHaveDuplicates();
        assertThat(pessoas).extracting(CadastroSintetico.Identidade::nome).doesNotHaveDuplicates();
        assertThat(pessoas.stream().map(CadastroSintetico.Identidade::moradia).distinct().count()).isEqualTo(3);
        try (var fabrica = Validation.buildDefaultValidatorFactory()) {
            var validador = fabrica.getValidator();
            for (var pessoa : pessoas) {
                assertThat(pessoa.nascimento()).isBefore(inicio);
                assertThat(validador.validate(pessoa.dto(new UsfReferencia(), CapsEnum.CAPS_AD, null)))
                        .as("DTO demonstrativo %s", pessoa.ordinal()).isEmpty();
            }
        }
    }
    @Test
    void planejaContasSemSenhas() {
        var contas = CadastroSintetico.contas();
        assertThat(contas).hasSize(74).isEqualTo(CadastroSintetico.contas());
        assertThat(contas).extracting(CadastroSintetico.Conta::email).doesNotHaveDuplicates();
        assertThat(contas.stream().filter(c -> c.perfil() == TipoUsuario.ADMINISTRADOR).count()).isEqualTo(12);
        assertThat(contas.stream().filter(c -> c.perfil() == TipoUsuario.PROFISSIONAL).count()).isEqualTo(50);
        assertThat(contas.stream().filter(c -> c.perfil() == TipoUsuario.RECEPCAO).count()).isEqualTo(12);
        assertThat(contas.stream().map(CadastroSintetico.Conta::unidade).distinct().count()).isEqualTo(12);
    }
}
