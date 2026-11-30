package com.pet.buscaativa.services.impl;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import com.pet.buscaativa.entities.Paciente;
import com.pet.buscaativa.entities.Usuario;
import com.pet.buscaativa.entities.VinculoAssistencial;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.services.exceptions.ConflictException;
import com.pet.buscaativa.services.exceptions.ResourceNotFoundException;
import com.pet.buscaativa.services.exceptions.ValidationException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import lombok.RequiredArgsConstructor;

@Service
@Profile("!test | (test & ensaio-estado-local)")
@RequiredArgsConstructor
public class RegistroObitoGlobalService {
    private final AtoresEstadoClinicoLocalEnsaio atores;
    private final AgendaAssistencialLocks locks;
    private final AutorizacaoVinculoAssistencialService autorizacao;
    private final EstadoObitoGlobal estado;
    private final EfeitosObitoGlobal efeitos;
    private final NotificacoesObitoService notificacoes;
    private final JdbcTemplate jdbc;
    private final EntityManager em;
    private final Clock clock;

    public enum Fonte { FAMILIAR, DOCUMENTO, INSTITUCIONAL, OUTRA }
    public enum Decisao { APROVAR, REJEITAR }
    public enum Revisao { DESCONSIDERAR, REVERTER }
    public record Dados(UUID requisicao, LocalDate dataObito, boolean dataDesconhecida, Fonte fonte,
            String descricaoFonte, String justificativa, boolean confirmouEfeitos) {}
    public record Analise(Decisao decisao, String justificativa, Boolean confirmouEfeitos) {}
    public record Correcao(UUID registro, String justificativa, boolean confirmouEfeitos) {}
    public record AnaliseFrequencia(Revisao decisao, String justificativa) {}
    public record Resultado(UUID id, String situacao) {}
    public record Solicitacao(UUID id, UUID paciente, UUID vinculo, String nome, LocalDate dataObito, Fonte fonte,
            String descricaoFonte, String justificativa, String solicitante, OffsetDateTime solicitadaEm,
            String situacao, String justificativaDecisao, OffsetDateTime decididaEm) {}
    public record Frequencia(UUID id, UUID paciente, UUID vinculo, String nome, String fonte, Long registro,
            Long sessao, LocalDate dataOcorrencia, String frequenciaOriginal, String situacao,
            String justificativaDecisao, OffsetDateTime decididaEm) {}
    public record EventoLocal(UUID id, String operacao, String responsavel, OffsetDateTime registradoEm,
            LocalDate dataObito, String justificativa) {}
    public record Detalhe(EstadoObitoGlobal.Registro atual, List<Solicitacao> solicitacoes,
            List<EventoLocal> auditoriaLocal) {}

    private record Alvo(Paciente paciente, Usuario ator, String unidade, List<VinculoAssistencial> vinculos) {}
    private record Pedido(UUID id, Long solicitante, String unidade, LocalDate dataObito,
            Fonte fonte, String descricaoFonte, String justificativa) {}

    @Transactional
    public Resultado registrar(UUID paciente, UUID vinculo, Dados dados) {
        var contexto = atores.autorizar(false);
        var alvo = bloquear(paciente, vinculo, contexto);
        validar(dados, alvo.paciente());
        estado.exigirSemObito(alvo.paciente());
        if (Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from tb_obito_evento where id=?)",
                Boolean.class, dados.requisicao()))) throw new ConflictException("Registro de óbito já processado.");

        if (contexto.perfil() == TipoUsuario.ADMINISTRADOR) {
            confirmar(alvo, dados.requisicao(), null, dados.dataObito(), dados.fonte(),
                    textoOpcional(dados.descricaoFonte(), 1000), justificativa(dados.justificativa()));
            return new Resultado(dados.requisicao(), "CONFIRMADO");
        }
        if (pedidosAbertos(alvo.paciente().getId()).stream().anyMatch(p -> p.unidade().equals(alvo.unidade())))
            throw new ConflictException("Já existe uma solicitação pendente nesta unidade.");
        gravar(dados.requisicao(), alvo, alvo.unidade(), "SOLICITADO", null, dados.dataObito(), dados.fonte(),
                textoOpcional(dados.descricaoFonte(), 1000), justificativa(dados.justificativa()));
        notificacoes.distribuir(dados.requisicao(), "SOLICITADO", Set.of(alvo.unidade()), true);
        return new Resultado(dados.requisicao(), "PENDENTE");
    }

    @Transactional
    public Resultado decidir(UUID paciente, UUID vinculo, UUID solicitacao, Analise dados) {
        var alvo = bloquear(paciente, vinculo, atores.autorizar(true));
        if (dados == null || dados.decisao() == null) throw new ValidationException("Informe a decisão.");
        var motivo = justificativa(dados.justificativa());
        if (dados.decisao() == Decisao.APROVAR && !Boolean.TRUE.equals(dados.confirmouEfeitos()))
            throw new ValidationException("Confirme os efeitos globais do registro.");
        var existente = jdbc.queryForObject("""
                select exists(select 1 from tb_obito_evento where id=? and paciente_id=? and unidade_chave=?
                    and operacao='SOLICITADO')
                """, Boolean.class, solicitacao, alvo.paciente().getId(), alvo.unidade());
        if (!Boolean.TRUE.equals(existente)) throw naoEncontrado();
        var pedido = pedidosAbertos(alvo.paciente().getId()).stream().filter(p -> solicitacao.equals(p.id()))
                .findFirst().orElseThrow(() -> new ConflictException("Solicitação já decidida."));
        var operacao = dados.decisao() == Decisao.APROVAR ? "APROVADO" : "REJEITADO";
        var decisao = fecharPedido(alvo, pedido, operacao, motivo);
        if (dados.decisao() == Decisao.APROVAR) {
            estado.exigirSemObito(alvo.paciente());
            confirmar(alvo, UUID.randomUUID(), decisao, pedido.dataObito(), pedido.fonte(),
                    pedido.descricaoFonte(), pedido.justificativa());
        }
        return new Resultado(decisao, operacao);
    }

    @Transactional
    public Resultado corrigir(UUID paciente, UUID vinculo, Correcao dados) {
        var alvo = bloquear(paciente, vinculo, atores.autorizar(true));
        if (dados == null || dados.registro() == null || !dados.confirmouEfeitos())
            throw new ValidationException("Confirme a correção do registro global.");
        var atual = estado.atual(alvo.paciente().getId());
        if (atual == null || !atual.id().equals(dados.registro()))
            throw new ConflictException("O registro atual foi alterado. Atualize o detalhe do paciente.");
        var evento = UUID.randomUUID();
        gravar(evento, alvo, alvo.unidade(), "CORRIGIDO", atual.id(), null, null, null,
                justificativa(dados.justificativa()));
        jdbc.update("delete from tb_obito_ativo where paciente_id=? and evento_id=?", alvo.paciente().getId(), atual.id());
        efeitos.registrarCorrecao(evento, alvo.vinculos());
        notificacoes.distribuir(evento, "CORRIGIDO", unidades(alvo), false);
        return new Resultado(evento, "CORRIGIDO");
    }

    @Transactional(readOnly = true, isolation = Isolation.SERIALIZABLE)
    public Detalhe detalhe(UUID paciente) {
        var contexto = atores.autorizarOperacional();
        var local = autorizacao.exigirVinculoLocal(paciente);
        if (!ProjecaoClinicaVinculoService.chaveCanonica(local)) throw naoEncontrado();
        var atual = estado.atual(local.getPaciente().getId());
        if (!estado.disponivel() || contexto.perfil() == TipoUsuario.RECEPCAO)
            return new Detalhe(atual, List.of(), List.of());
        Long solicitante = contexto.perfil() == TipoUsuario.PROFISSIONAL
                ? escopoId(contexto.ator()) : null;
        var pedidos = listarSolicitacoes(contexto.unidade(), paciente, solicitante, 0, 50);
        List<EventoLocal> trilha = contexto.perfil() == TipoUsuario.ADMINISTRADOR ? jdbc.query("""
                select e.id,e.operacao,u.nome,e.registrado_em,e.data_obito,e.justificativa
                from tb_obito_evento e join tb_usuario u on u.id=e.ator_id
                where e.paciente_id=? and e.unidade_chave=?
                    and e.operacao in ('CONFIRMADO','CORRIGIDO')
                order by e.registrado_em desc,e.id desc
                """, (rs, n) -> new EventoLocal(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        rs.getObject(4, OffsetDateTime.class), rs.getObject(5, LocalDate.class), rs.getString(6)),
                local.getPaciente().getId(), contexto.unidade()) : List.of();
        return new Detalhe(atual, pedidos, trilha);
    }

    @Transactional(readOnly = true, isolation = Isolation.SERIALIZABLE)
    public List<Solicitacao> solicitacoes(int pagina) {
        var contexto = atores.autorizar(true);
        return estado.disponivel() ? listarSolicitacoes(contexto.unidade(), null, null, deslocamento(pagina), 20) : List.of();
    }

    @Transactional(readOnly = true, isolation = Isolation.SERIALIZABLE)
    public List<Frequencia> frequencias(int pagina) {
        var contexto = atores.autorizar(true);
        if (!estado.disponivel()) return List.of();
        return jdbc.query("""
                select f.id,p.id_publico,v.id_publico,p.nome,f.fonte,f.registro_id,sp.sessao_grupo_id,
                       f.data_ocorrencia,f.frequencia_original,f.situacao,e.justificativa,e.registrado_em
                from vw_obito_frequencia_revisao f
                join tb_vinculo_assistencial v on v.id=f.vinculo_id and v.paciente_id=f.paciente_id
                    and v.unidade_chave=f.unidade_chave
                join tb_paciente p on p.id=f.paciente_id
                left join tb_sessao_grupo_participante sp on f.fonte='SESSAO_GRUPO'
                    and sp.id=f.registro_id and sp.paciente_id=p.id
                left join tb_obito_frequencia_decisao d on d.sequencia=(
                    select max(x.sequencia) from tb_obito_frequencia_decisao x where x.frequencia_id=f.id)
                left join tb_obito_evento e on e.id=d.evento_id
                where f.unidade_chave=?
                order by case when f.situacao='PENDENTE' then 0 else 1 end,f.data_ocorrencia desc,f.id
                limit 20 offset ?
                """, (rs, n) -> new Frequencia(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getObject(3, UUID.class), rs.getString(4), rs.getString(5), rs.getLong(6),
                        rs.getObject(7, Long.class), rs.getObject(8, LocalDate.class), rs.getString(9),
                        rs.getString(10), rs.getString(11), rs.getObject(12, OffsetDateTime.class)),
                contexto.unidade(), deslocamento(pagina));
    }

    @Transactional
    public Resultado revisarFrequencia(UUID paciente, UUID vinculo, UUID revisao, AnaliseFrequencia dados) {
        var alvo = bloquear(paciente, vinculo, atores.autorizar(true));
        if (dados == null || dados.decisao() == null) throw new ValidationException("Informe a decisão.");
        var atual = jdbc.query("""
                select situacao from vw_obito_frequencia_revisao where id=? and paciente_id=? and unidade_chave=?
                """, (rs, n) -> rs.getString(1), revisao, alvo.paciente().getId(), alvo.unidade()).stream()
                .findFirst().orElseThrow(RegistroObitoGlobalService::naoEncontrado);
        boolean desconsiderar = dados.decisao() == Revisao.DESCONSIDERAR;
        if (!atual.equals(desconsiderar ? "PENDENTE" : "DESCONSIDERADA"))
            throw new ConflictException("Esta revisão já mudou de situação.");
        var operacao = desconsiderar ? "FREQUENCIA_DESCONSIDERADA" : "FREQUENCIA_REVERTIDA";
        var evento = UUID.randomUUID();
        gravar(evento, alvo, alvo.unidade(), operacao, null, null, null, null, justificativa(dados.justificativa()));
        jdbc.update("insert into tb_obito_frequencia_decisao(evento_id,frequencia_id) values (?,?)", evento, revisao);
        return new Resultado(evento, operacao);
    }

    private Alvo bloquear(UUID paciente, UUID vinculo, AtoresEstadoClinicoLocalEnsaio.Contexto contexto) {
        if (!estado.disponivel()) throw new ConflictException("Estrutura do registro global de óbito indisponível.");
        var vinculoLocal = autorizacao.exigirVinculoIdentificado(paciente, vinculo);
        if (!ProjecaoClinicaVinculoService.chaveCanonica(vinculoLocal)) throw naoEncontrado();
        var pessoa = locks.travarPaciente(paciente);
        var usuario = locks.travarUsuario(contexto.ator());
        var ator = atores.validar(contexto, null, java.util.Map.of(contexto.ator(), usuario)).ator();
        if (!ator.isEnabled()) throw new AccessDeniedException("Usuário sem autorização.");
        var locais = em.createQuery("""
                select v from VinculoAssistencial v where v.paciente.id=:id order by v.idPublico
                """, VinculoAssistencial.class).setParameter("id", pessoa.getId()).getResultList();
        if (locais.stream().noneMatch(v -> v.getIdPublico().equals(vinculo) && v.getUnidadeChave().equals(contexto.unidade())))
            throw naoEncontrado();
        // A identidade estabiliza tanto o conjunto completo quanto o estado local em cada unidade.
        locais.forEach(v -> em.refresh(v, LockModeType.PESSIMISTIC_WRITE));
        return new Alvo(pessoa, ator, contexto.unidade(), locais.stream()
                .filter(ProjecaoClinicaVinculoService::chaveCanonica).toList());
    }

    private void confirmar(Alvo alvo, UUID evento, UUID origem, LocalDate dia, Fonte fonte,
            String descricaoFonte, String justificativa) {
        var instante = gravar(evento, alvo, alvo.unidade(), "CONFIRMADO", origem, dia, fonte, descricaoFonte, justificativa);
        jdbc.update("insert into tb_obito_ativo(paciente_id,evento_id) values (?,?)", alvo.paciente().getId(), evento);
        efeitos.registrar(evento, alvo.paciente(), alvo.vinculos(), dia, instante.toLocalDateTime());
        for (var aberto : pedidosAbertos(alvo.paciente().getId()))
            fecharPedido(alvo, aberto, "SUPERADO", "Óbito já confirmado administrativamente.");
        notificacoes.distribuir(evento, "CONFIRMADO", unidades(alvo), false);
    }

    private UUID fecharPedido(Alvo alvo, Pedido pedido, String operacao, String motivo) {
        var id = UUID.randomUUID();
        // Uma decisão automática suprida pela confirmação registra a unidade do
        // administrador no evento; ao destinatário chega somente a situação.
        gravar(id, alvo, alvo.unidade(), operacao, pedido.id(), null, null, null, motivo);
        jdbc.update("insert into tb_obito_solicitacao_fechamento(solicitacao_id,decisao_id) values (?,?)", pedido.id(), id);
        notificacoes.informarSolicitante(id, operacao, pedido.solicitante(), pedido.unidade());
        return id;
    }

    private OffsetDateTime gravar(UUID id, Alvo alvo, String unidade, String operacao, UUID origem,
            LocalDate dia, Fonte fonte, String descricaoFonte, String justificativa) {
        var instante = OffsetDateTime.now(clock).truncatedTo(ChronoUnit.MICROS);
        jdbc.update("""
                insert into tb_obito_evento(id,paciente_id,ator_id,unidade_chave,operacao,origem_id,
                    registrado_em,data_obito,fonte,descricao_fonte,justificativa) values (?,?,?,?,?,?,?,?,?,?,?)
                """, id, alvo.paciente().getId(), alvo.ator().getId(), unidade, operacao, origem, instante,
                dia, fonte == null ? null : fonte.name(), descricaoFonte, justificativa);
        return instante;
    }

    private List<Pedido> pedidosAbertos(Long paciente) {
        return jdbc.query("""
                select e.id,e.ator_id,e.unidade_chave,e.data_obito,e.fonte,e.descricao_fonte,e.justificativa
                from tb_obito_evento e where e.paciente_id=? and e.operacao='SOLICITADO'
                and not exists(select 1 from tb_obito_solicitacao_fechamento f where f.solicitacao_id=e.id)
                order by e.registrado_em,e.id
                """, (rs, n) -> new Pedido(rs.getObject(1, UUID.class), rs.getLong(2), rs.getString(3),
                        rs.getObject(4, LocalDate.class), Fonte.valueOf(rs.getString(5)), rs.getString(6), rs.getString(7)),
                paciente);
    }

    private List<Solicitacao> listarSolicitacoes(String unidade, UUID paciente, Long solicitante, long offset, int limite) {
        var sql = """
                select e.id,p.id_publico,v.id_publico,p.nome,e.data_obito,e.fonte,e.descricao_fonte,e.justificativa,
                    u.nome,e.registrado_em,coalesce(d.operacao,'PENDENTE'),d.justificativa,d.registrado_em
                from tb_obito_evento e join tb_paciente p on p.id=e.paciente_id
                join tb_vinculo_assistencial v on v.paciente_id=p.id and v.unidade_chave=e.unidade_chave
                join tb_usuario u on u.id=e.ator_id
                left join tb_obito_solicitacao_fechamento f on f.solicitacao_id=e.id
                left join tb_obito_evento d on d.id=f.decisao_id
                where e.unidade_chave=? and e.operacao='SOLICITADO'
                """;
        var parametros = new java.util.ArrayList<Object>();
        parametros.add(unidade);
        if (paciente != null) {
            sql += " and p.id_publico=?";
            parametros.add(paciente);
        }
        if (solicitante != null) {
            sql += " and e.ator_id=?";
            parametros.add(solicitante);
        }
        parametros.add(limite);
        parametros.add(offset);
        return jdbc.query(sql + " order by case when d.id is null then 0 else 1 end,e.registrado_em desc,e.id limit ? offset ?",
                (rs, n) -> new Solicitacao(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                        rs.getString(4), rs.getObject(5, LocalDate.class), Fonte.valueOf(rs.getString(6)), rs.getString(7),
                        rs.getString(8), rs.getString(9), rs.getObject(10, OffsetDateTime.class), rs.getString(11),
                        rs.getString(12), rs.getObject(13, OffsetDateTime.class)), parametros.toArray());
    }

    private Long escopoId(UUID ator) {
        return jdbc.queryForObject("select id from tb_usuario where id_publico=?", Long.class, ator);
    }

    private void validar(Dados dados, Paciente paciente) {
        if (dados == null || dados.requisicao() == null || dados.fonte() == null || !dados.confirmouEfeitos())
            throw new ValidationException("Informe a fonte e confirme os efeitos globais do registro.");
        var data = dados.dataObito();
        if (dados.dataDesconhecida() != (data == null) || data != null && (data.isAfter(LocalDate.now(clock))
                || paciente.getDataNascimento() != null && data.isBefore(paciente.getDataNascimento())))
            throw new ValidationException("Informe uma data de óbito válida ou marque que é desconhecida.");
        var complemento = textoOpcional(dados.descricaoFonte(), 1000);
        if (dados.fonte() == Fonte.OUTRA && complemento == null)
            throw new ValidationException("Descreva a outra fonte da informação.");
        justificativa(dados.justificativa());
    }

    private static String justificativa(String texto) {
        var motivo = textoOpcional(texto, 2000);
        if (motivo == null) throw new ValidationException("Informe uma justificativa.");
        return motivo;
    }

    private static String textoOpcional(String texto, int limite) {
        if (texto == null || texto.isBlank()) return null;
        if (texto.length() > limite || texto.codePoints().anyMatch(c -> Character.isISOControl(c) && c != '\n' && c != '\t'))
            throw new ValidationException("O texto informado excede o limite ou possui caracteres inválidos.");
        return texto.strip();
    }

    private static Set<String> unidades(Alvo alvo) {
        var unidades = new LinkedHashSet<String>();
        for (var local : alvo.vinculos()) unidades.add(local.getUnidadeChave());
        return unidades;
    }

    private static long deslocamento(int pagina) {
        if (pagina < 0) throw new ValidationException("Paginação inválida.");
        return 20L * pagina;
    }

    private static ResourceNotFoundException naoEncontrado() {
        return new ResourceNotFoundException("Registro não encontrado nesta unidade.");
    }
}
