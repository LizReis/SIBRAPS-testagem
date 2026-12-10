package com.pet.buscaativa.demonstracao;

import static org.assertj.core.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.context.SecurityContextHolder;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.enums.*;

class AtorSinteticoTests {
    @Test
    void restauraContextoMesmoEmFalha() {
        SecurityContextHolder.clearContext();
        var ator = administrador();
        try {
            assertThat(AtorSintetico.executar(ator, "CAPS_AD",
                    () -> SecurityContextHolder.getContext().getAuthentication().getPrincipal())).isSameAs(ator);
            assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
            assertThatThrownBy(() -> AtorSintetico.executar(ator, "CAPS_AD", () -> {
                throw new IllegalStateException("falha de teste");
            })).isInstanceOf(IllegalStateException.class);
            assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
            assertThatThrownBy(() -> AtorSintetico.executar(ator, "CAPS_I", () -> true))
                    .isInstanceOf(IllegalArgumentException.class);
            ator.setTipoUsuario(TipoUsuario.RECEPCAO);
            assertThatThrownBy(() -> AtorSintetico.executar(ator, "CAPS_AD", () -> true))
                    .isInstanceOf(IllegalArgumentException.class);
        } finally { SecurityContextHolder.clearContext(); }
    }
    private Usuario administrador() {
        var u = new Usuario();
        u.setId(1L);
        u.setIdPublico(UUID.randomUUID());
        u.setEmail("admin-demo@sibraps.test");
        u.setTipoUsuario(TipoUsuario.ADMINISTRADOR);
        u.setUnidadeAtuacao(UnidadeAtuacao.CAPS_AD);
        return u;
    }
}
