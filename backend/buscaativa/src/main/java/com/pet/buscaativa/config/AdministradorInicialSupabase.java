package com.pet.buscaativa.config;

import java.util.Locale;

import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.entities.enums.UnidadeAtuacao;
import com.pet.buscaativa.repositories.UsuarioRepository;
import com.pet.buscaativa.repositories.UsfReferenciaRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("supabase")
@ConditionalOnProperty(name = "SIBRAPS_PROVISIONAR_ADMIN", havingValue = "true")
public class AdministradorInicialSupabase implements ApplicationRunner {
    private final Environment ambiente;
    private final JdbcTemplate jdbc;
    private final UsuarioRepository usuarios;
    private final UsfReferenciaRepository unidades;
    private final PasswordEncoder encoder;

    public AdministradorInicialSupabase(Environment ambiente, JdbcTemplate jdbc, UsuarioRepository usuarios,
                                       UsfReferenciaRepository unidades, PasswordEncoder encoder) {
        this.ambiente = ambiente;
        this.jdbc = jdbc;
        this.usuarios = usuarios;
        this.unidades = unidades;
        this.encoder = encoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments argumentos) {
        String email = ambiente.getProperty("SIBRAPS_ADMIN_EMAIL", "").strip().toLowerCase(Locale.ROOT);
        String senha = ambiente.getProperty("SIBRAPS_ADMIN_SENHA", "");
        String cnes = ambiente.getProperty("SIBRAPS_ADMIN_CNES", "");
        if (email.length() > 255 || !email.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")
                || !senha.matches("[ -~]{16,72}") || senha.isBlank() || !cnes.matches("[0-9]{7}")) {
            throw new IllegalStateException("Informe SIBRAPS_ADMIN_EMAIL, SIBRAPS_ADMIN_SENHA (16–72 ASCII) e SIBRAPS_ADMIN_CNES.");
        }
        // A trava evita que dois processos inicializem contas concorrentes.
        jdbc.execute("LOCK TABLE tb_usuario IN SHARE ROW EXCLUSIVE MODE");
        if (usuarios.count() != 0) {
            throw new IllegalStateException("Já existem contas. Desative SIBRAPS_PROVISIONAR_ADMIN para iniciar normalmente.");
        }
        var unidade = unidades.findAllByOrderByIdAsc().stream().filter(usf -> cnes.equals(usf.getCnes())).findFirst()
                .orElseThrow(() -> new IllegalStateException("O CNES informado ainda não está disponível no SIBRAPS."));
        var usuario = new Usuario();
        usuario.setNome("Administrador inicial");
        usuario.setEmail(email);
        usuario.setSenha(encoder.encode(senha));
        usuario.setTipoUsuario(TipoUsuario.ADMINISTRADOR);
        usuario.setUnidadeAtuacao(UnidadeAtuacao.USF);
        usuario.setUsfAtuacao(unidade);
        usuarios.saveAndFlush(usuario);
    }
}
