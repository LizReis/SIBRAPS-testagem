package com.pet.buscaativa.demonstracao;

import java.util.Objects;
import java.util.function.Supplier;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.ChaveUnidadeAssistencial;
import com.pet.buscaativa.entities.enums.TipoUsuario;

/** Escopo temporário para o executor offline, nunca registrado como bean ou rota. */
final class AtorSintetico {
    private AtorSintetico() {}

    static <T> T executar(Usuario ator, String unidade, Supplier<T> operacao) {
        Objects.requireNonNull(ator);
        Objects.requireNonNull(operacao);
        if (ator.getId() == null || ator.getIdPublico() == null
                || ator.getTipoUsuario() != TipoUsuario.ADMINISTRADOR
                || !Objects.equals(unidade, ChaveUnidadeAssistencial.doUsuarioAtual(ator)))
            throw new IllegalArgumentException("Administrador demonstrativo de outra unidade ou não persistido.");
        var anterior = SecurityContextHolder.getContext();
        if (anterior.getAuthentication() != null)
            throw new IllegalStateException("Executor offline não aceita contexto autenticado existente.");
        try {
            var contexto = SecurityContextHolder.createEmptyContext();
            contexto.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                    ator, null, ator.getAuthorities()));
            SecurityContextHolder.setContext(contexto);
            return operacao.get();
        } finally {
            SecurityContextHolder.setContext(anterior);
        }
    }
}
