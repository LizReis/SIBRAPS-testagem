package com.pet.buscaativa.services.impl;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import com.pet.buscaativa.entities.ChaveUnidadeAssistencial;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.repositories.UsuarioRepository;
import com.pet.buscaativa.services.exceptions.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;

@Service
@Profile("!test | (test & ensaio-estado-local)")
@RequiredArgsConstructor
public class NotificacoesObitoService {
    private final JdbcTemplate jdbc;
    private final UsuarioRepository usuarios;
    private final EscopoUnidadeService escopo;
    private final AtoresEstadoClinicoLocalEnsaio atores;
    private final EstadoObitoGlobal estado;
    private final Clock clock;

    public record Notificacao(UUID id, String tipo, String paciente, UUID pacienteId, UUID vinculo,
            OffsetDateTime registradaEm, boolean lida) {}
    public record Caixa(long naoLidas, List<Notificacao> itens) {}

    void distribuir(UUID evento, String tipo, Set<String> unidades, boolean somenteAdministradores) {
        for (var usuario : usuarios.findAll()) {
            if (!usuario.isEnabled() || usuario.getTipoUsuario() == null
                    || somenteAdministradores && usuario.getTipoUsuario() != TipoUsuario.ADMINISTRADOR) continue;
            var unidade = unidade(usuario);
            if (unidade != null && unidades.contains(unidade))
                inserir(evento, tipo, usuario.getId(), unidade);
        }
    }

    void informarSolicitante(UUID evento, String tipo, Long usuario, String unidade) {
        usuarios.findById(usuario).filter(Usuario::isEnabled)
                .filter(u -> u.getTipoUsuario() == TipoUsuario.PROFISSIONAL && unidade.equals(unidade(u)))
                .ifPresent(u -> inserir(evento, tipo, u.getId(), unidade));
    }

    private void inserir(UUID evento, String tipo, Long usuario, String unidade) {
        jdbc.update("""
                insert into tb_notificacao_obito(id,evento_id,destinatario_id,unidade_chave,tipo)
                values (?,?,?,?,?)
                """, UUID.randomUUID(), evento, usuario, unidade, tipo);
    }

    @Transactional(readOnly = true, isolation = Isolation.SERIALIZABLE)
    public Caixa listar() {
        var contexto = atores.autorizarOperacional();
        if (!estado.disponivel()) return new Caixa(0,List.of());
        var usuario = escopo.usuarioLogado().getId();
        String from = """
                from tb_notificacao_obito n join tb_obito_evento e on e.id=n.evento_id
                join tb_paciente p on p.id=e.paciente_id
                join tb_vinculo_assistencial v on v.paciente_id=p.id and v.unidade_chave=n.unidade_chave
                where n.destinatario_id=? and n.unidade_chave=?
                and (n.tipo<>'SOLICITADO' or ?='ADMINISTRADOR')
                and (n.tipo not in ('APROVADO','REJEITADO','SUPERADO') or ?='PROFISSIONAL')
                """;
        var perfil = contexto.perfil().name();
        var naoLidas = jdbc.queryForObject("select count(*) " + from + " and n.lida_em is null", Long.class,
                usuario, contexto.unidade(), perfil, perfil);
        var itens = jdbc.query("""
                select n.id,n.tipo,p.nome,p.id_publico,v.id_publico,e.registrado_em,n.lida_em is not null
                """ + from + " order by (n.lida_em is null) desc,e.registrado_em desc,n.id limit 50",
                (rs, n) -> new Notificacao(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        rs.getObject(4, UUID.class), rs.getObject(5, UUID.class),
                        rs.getObject(6, OffsetDateTime.class), rs.getBoolean(7)),
                usuario, contexto.unidade(), perfil, perfil);
        return new Caixa(naoLidas, itens);
    }

    @Transactional
    public void ler(UUID id) {
        var contexto = atores.autorizarOperacional();
        if (!estado.disponivel() || jdbc.update("""
                update tb_notificacao_obito n set lida_em=coalesce(lida_em,?)
                where n.id=? and n.destinatario_id=? and n.unidade_chave=?
                and (n.tipo<>'SOLICITADO' or ?='ADMINISTRADOR')
                and (n.tipo not in ('APROVADO','REJEITADO','SUPERADO') or ?='PROFISSIONAL')
                and exists(select 1 from tb_obito_evento e join tb_vinculo_assistencial v on v.paciente_id=e.paciente_id
                    where e.id=n.evento_id and v.unidade_chave=n.unidade_chave)
                """, OffsetDateTime.now(clock), id, escopo.usuarioLogado().getId(), contexto.unidade(),
                contexto.perfil().name(), contexto.perfil().name()) != 1)
            throw new ResourceNotFoundException("Notificação não encontrada.");
    }

    private static String unidade(Usuario usuario) {
        try {
            return ChaveUnidadeAssistencial.doUsuarioAtual(usuario);
        } catch (IllegalArgumentException | NullPointerException semLotacao) {
            return null;
        }
    }
}
