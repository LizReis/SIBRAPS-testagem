package com.pet.buscaativa.services.impl;

import static com.pet.buscaativa.entities.enums.StatusPresencaGrupo.FALTOU;
import static com.pet.buscaativa.entities.enums.StatusPresencaGrupo.NAO_REGISTRADA;
import static com.pet.buscaativa.entities.enums.StatusPresencaGrupo.PRESENTE;

import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.context.annotation.Profile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.pet.buscaativa.entities.AuditoriaCorrecaoFrequencia;
import com.pet.buscaativa.entities.HistoricoPaciente;
import com.pet.buscaativa.entities.SessaoGrupo;
import com.pet.buscaativa.entities.SessaoGrupoParticipante;
import com.pet.buscaativa.entities.enums.FrequenciaAssistencial;
import com.pet.buscaativa.entities.enums.StatusPresencaGrupo;
import com.pet.buscaativa.entities.enums.StatusSessaoGrupo;
import com.pet.buscaativa.entities.enums.TipoUsuario;
import com.pet.buscaativa.migration.PlanoCoordenacaoEscritaClinica.Descoberta;
import com.pet.buscaativa.services.PoliticaJustificativaCorrecao;
import com.pet.buscaativa.services.PoliticaTemporalFrequencia;
import com.pet.buscaativa.services.exceptions.ConflictException;
import com.pet.buscaativa.services.exceptions.ResourceNotFoundException;
import com.pet.buscaativa.services.exceptions.ValidationException;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import lombok.RequiredArgsConstructor;

@Service
@Profile("!test | (test & ensaio-estado-local)")
@RequiredArgsConstructor
public class FrequenciaColetivaLocalEnsaioService {
    private final AtoresEstadoClinicoLocalEnsaio atores;
    private final CoordenacaoEscritaClinicaEnsaio coordenacao;
    private final GrupoTerapeuticoServiceImpl guardasGrupo;
    private final HistoricoFrequenciaLocalEnsaio historico;
    private final PersistenciaIndicadoresVinculoEnsaioService indicadores;
    private final PoliticaJustificativaCorrecao justificativas;
    private final PoliticaTemporalFrequencia temporal;
    private final EscopoUnidadeService escopo;
    private final EntityManager em;
    private final Clock clock;
    private final EstadoObitoGlobal obitos;
    private final EvidenciaStatusVinculo evidenciaEstado;
    private final DesignacaoSessaoService designacoes;

    record Sessao(Long id, Long grupo, UUID coordenador, UUID responsavel,
            Integer versaoGrupo, Integer versaoSessao, StatusSessaoGrupo status) {}
    record Participante(Long id, UUID paciente, StatusPresencaGrupo frequencia) {}
    record Composicao(Sessao sessao, List<Participante> participantes) {}
    record Mudanca(SessaoGrupoParticipante participante, StatusPresencaGrupo antes,
            StatusPresencaGrupo depois, HistoricoPaciente historico) {}

    @Transactional
    public int confirmar(Long sessao, int versao, Map<UUID, StatusPresencaGrupo> frequencias) {
        return executar(sessao, versao, frequencias, null, false);
    }

    @Transactional
    public int corrigir(Long sessao, int versao, Map<UUID, StatusPresencaGrupo> frequencias, String justificativa) {
        return executar(sessao, versao, frequencias, justificativa, true);
    }

    private int executar(Long id, int versao, Map<UUID, StatusPresencaGrupo> entradas,
            String justificativa, boolean correcao) {
        if (entradas == null || correcao && entradas.isEmpty()
                || entradas.entrySet().stream().anyMatch(e -> e.getKey() == null || e.getValue() != PRESENTE && e.getValue() != FALTOU))
            throw new ValidationException("Informe frequências válidas da sessão.");
        var frequencias = Map.copyOf(entradas);
        var contexto = atores.autorizar(false);
        var recursos = coordenacao.bloquear(() -> descobrir(id, contexto), contexto, null);
        var ator = recursos.atores().ator();
        var sessao = recursos.sessoes().get(id);
        var coordenador = sessao.getGrupo().getCoordenador();
        if (sessao.getStatus() != (correcao ? StatusSessaoGrupo.REALIZADA : StatusSessaoGrupo.AGENDADA)
                || AvaliacaoProvenienciaClinica.origemSessao(sessao) != AvaliacaoProvenienciaClinica.Situacao.COMPROVADA)
            throw new ConflictException("A sessão não tem estado ou proveniência compatível.");
        var responsavel = correcao ? sessao.getResponsavelAtendimento() : designacoes.paraConfirmacao(sessao);
        if (!AtoresEstadoClinicoLocalEnsaio.elegivel(coordenador, contexto.unidade(), false)
                || ator.getTipoUsuario() != TipoUsuario.ADMINISTRADOR && !ator.getId().equals(responsavel.getId()))
            throw new AccessDeniedException("Usuário sem autorização para esta sessão.");
        CoordenacaoEscritaClinicaEnsaio.validarVersao(versao, sessao.getVersion());
        temporal.validarSessao(sessao, correcao);
        if (!recursos.vinculos().keySet().containsAll(frequencias.keySet()))
            throw new ValidationException("Uma frequência informada não pertence à sessão.");
        if (!correcao) guardasGrupo.validarRealizacaoColetiva(sessao);

        var mudancas = new ArrayList<Mudanca>();
        for (var registro : recursos.relacoes().participantes().stream()
                .sorted(Comparator.comparing(Participante::paciente)).toList()) {
            var p = em.find(SessaoGrupoParticipante.class, registro.id());
            if (p == null) throw CoordenacaoEscritaClinicaEnsaio.mudou();
            em.refresh(p);
            if (!id.equals(p.getSessaoGrupo().getId()) || !registro.paciente().equals(p.getPaciente().getIdPublico())
                    || registro.frequencia() != p.getStatusPresenca()) throw CoordenacaoEscritaClinicaEnsaio.mudou();
            if (!correcao && (obitos.participacaoEncerrada(p.getId()) || !obitos.permiteNovaFrequencia(
                    p.getPaciente(), sessao.getDataSessao(), sessao.getHorario()))) {
                if (frequencias.containsKey(registro.paciente()))
                    throw new ConflictException("Frequência incompatível com o registro de óbito.");
                continue;
            }
            var destino = frequencias.getOrDefault(registro.paciente(), correcao ? p.getStatusPresenca() : FALTOU);
            if (correcao && p.getStatusPresenca() == destino) continue;
            if (correcao && (p.getStatusPresenca() != PRESENTE && p.getStatusPresenca() != FALTOU))
                throw new ConflictException("Frequência anterior não comprovada.");
            var local = recursos.vinculos().get(registro.paciente());
            if (correcao) historico.exigirSemResolucaoAtiva(local,LinhaDoTempoFrequenciasVinculoService.Fonte.SESSAO_GRUPO,p.getId());
            if (destino == PRESENTE) guardasGrupo.validarPresencaColetiva(p.getPaciente(), sessao, local);
            var anterior = correcao ? FrequenciaAssistencial.valueOf(p.getStatusPresenca().name())
                    : FrequenciaAssistencial.NAO_REGISTRADA;
            mudancas.add(new Mudanca(p, p.getStatusPresenca(), destino, historico.coletivo(p, local, anterior)));
        }
        if (correcao && mudancas.isEmpty()) return sessao.getVersion();
        String motivo = correcao ? justificativas.validar(justificativa) : null;
        if (correcao) em.lock(sessao, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        else {
            sessao.setMotivoCancelamento(null);
            sessao.confirmarRealizacao(responsavel);
        }
        var empatesAnteriores = new java.util.HashSet<UUID>();
        if (correcao) for (var m : mudancas) {
            var paciente = m.participante().getPaciente().getIdPublico();
            if (indicadores.empateConhecidoAntesDaCorrecao(recursos.vinculos().get(paciente)))
                empatesAnteriores.add(paciente);
        }
        mudancas.forEach(m -> m.participante().setStatusPresenca(m.depois()));
        em.flush();
        var avaliacoes = mudancas.stream().map(m -> {
            var paciente = m.participante().getPaciente().getIdPublico();
            return indicadores.avaliarAposCorrecao(recursos.vinculos().get(paciente), empatesAnteriores.contains(paciente));
        }).toList();
        // Fatos válidos não dependem da conclusão dos indicadores: o mesmo
        // contrato conservador da frequência individual preserva o cache
        // inconclusivo e sinaliza pendência quando cabível. Falha de validação
        // factual ou persistência ainda reverte toda a sessão.
        avaliacoes.forEach(a -> indicadores.aplicar(a, ator));

        var instante = clock.instant().truncatedTo(ChronoUnit.MICROS);
        var unidade = escopo.unidadePainel().valor();
        for (var m : mudancas) {
            var p = m.participante();
            historico.registrarGrupo(p, m.historico(), correcao
                    ? "Frequência do grupo corrigida no ensaio." : "Frequência do grupo confirmada no ensaio.");
            if (correcao)
                em.persist(new AuditoriaCorrecaoFrequencia(null, sessao, p, p.getPaciente(), ator, responsavel, unidade,
                        FrequenciaAssistencial.valueOf(m.antes().name()), FrequenciaAssistencial.valueOf(m.depois().name()),
                        motivo, instante, versao, sessao.getVersion()));
        }
        em.flush();
        avaliacoes.forEach(a -> historico.renumerar(a.vinculo()));
        return sessao.getVersion();
    }

    /** Operações de inscrição sem produzir fatos clínicos. */
    @Transactional
    public int adicionarParticipante(Long id, int versao, UUID paciente) {
        return editarParticipante(id, versao, paciente, true);
    }

    @Transactional
    public int removerParticipante(Long id, int versao, UUID paciente) {
        return editarParticipante(id, versao, paciente, false);
    }

    private int editarParticipante(Long id, int versao, UUID paciente, boolean incluir) {
        if (paciente == null) throw new ValidationException("Informe o paciente.");
        var contexto = atores.autorizarOperacional();
        var recursos = coordenacao.bloquear(() -> descobrir(id, contexto, paciente), contexto, null);
        var sessao = recursos.sessoes().get(id);
        conferirSessaoAgendada(sessao, contexto);
        CoordenacaoEscritaClinicaEnsaio.validarVersao(versao, sessao.getVersion());
        guardasGrupo.validarSessaoEditavel(sessao);
        var existente = sessao.getParticipantes().stream()
                .filter(p -> paciente.equals(p.getPaciente().getIdPublico())).findFirst();
        if (incluir) {
            if (existente.isPresent()) throw new ConflictException("Paciente já inscrito na sessão.");
            var local = recursos.vinculos().get(paciente);
            if (!evidenciaEstado.analisar(local).comprovada())
                throw new ConflictException("Estado local do acompanhamento pendente de comprovação.");
            guardasGrupo.validarNovaParticipacao(local.getPaciente(), sessao.getDataSessao(),
                    sessao.getHorario(), sessao.getId(), local);
            var p = new SessaoGrupoParticipante();
            p.setPaciente(local.getPaciente());
            p.setSessaoGrupo(sessao);
            p.setStatusPresenca(NAO_REGISTRADA);
            em.persist(p);
            sessao.getParticipantes().add(p);
        } else {
            var p = existente.orElseThrow(() -> new ResourceNotFoundException("Participante não encontrado."));
            sessao.getParticipantes().remove(p);
            em.remove(p);
        }
        em.lock(sessao, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        em.flush();
        return sessao.getVersion();
    }

    @Transactional
    public int registrarProvisoria(Long id, int versao, UUID paciente, StatusPresencaGrupo frequencia) {
        if (paciente == null || frequencia == null) throw new ValidationException("Informe a frequência provisória.");
        var contexto = atores.autorizar(false);
        var recursos = coordenacao.bloquear(() -> descobrir(id, contexto, paciente), contexto, null);
        var sessao = recursos.sessoes().get(id);
        conferirSessaoAgendada(sessao, contexto);
        exigirResponsavelDaSessao(sessao, recursos.atores().ator());
        designacoes.exigirSemRevisao(sessao);
        CoordenacaoEscritaClinicaEnsaio.validarVersao(versao, sessao.getVersion());
        temporal.validarSessao(sessao, false);
        var p = sessao.getParticipantes().stream().filter(x -> paciente.equals(x.getPaciente().getIdPublico()))
                .findFirst().orElseThrow(() -> new ResourceNotFoundException("Participante não encontrado."));
        if (p.getStatusPresenca() == frequencia) return sessao.getVersion();
        if (obitos.participacaoEncerrada(p.getId()) || !obitos.permiteNovaFrequencia(
                p.getPaciente(), sessao.getDataSessao(), sessao.getHorario()))
            throw new ConflictException("Frequência incompatível com o registro de óbito.");
        p.setStatusPresenca(frequencia);
        em.lock(sessao, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        em.flush();
        return sessao.getVersion();
    }

    @Transactional
    public void conferirStatusAgendado(Long id, Integer versao, StatusSessaoGrupo destino) {
        var contexto = atores.autorizar(false);
        var recursos = coordenacao.bloquear(() -> descobrir(id, contexto), contexto, null);
        var sessao = recursos.sessoes().get(id);
        conferirSessaoAgendada(sessao, contexto);
        exigirResponsavelDaSessao(sessao, recursos.atores().ator());
        if (versao != null) CoordenacaoEscritaClinicaEnsaio.validarVersao(versao, sessao.getVersion());
        if (destino != StatusSessaoGrupo.AGENDADA)
            throw new ValidationException("Use a confirmação de ocorrência para realizar ou cancelar uma sessão.");
    }

    @Transactional
    public int cancelar(Long id, int versao, String motivo) {
        if (motivo != null && motivo.length() > 1000) throw new ValidationException("Motivo de cancelamento excede o limite.");
        var contexto = atores.autorizar(false);
        var recursos = coordenacao.bloquear(() -> descobrir(id, contexto), contexto, null);
        var sessao = recursos.sessoes().get(id);
        conferirSessaoAgendada(sessao, contexto);
        exigirResponsavelDaSessao(sessao, recursos.atores().ator());
        designacoes.exigirSemRevisao(sessao);
        CoordenacaoEscritaClinicaEnsaio.validarVersao(versao, sessao.getVersion());
        sessao.getParticipantes().forEach(p -> p.setStatusPresenca(NAO_REGISTRADA));
        sessao.setMotivoCancelamento(motivo);
        sessao.setStatus(StatusSessaoGrupo.CANCELADA);
        em.flush();
        return sessao.getVersion();
    }

    private static void conferirSessaoAgendada(SessaoGrupo sessao, AtoresEstadoClinicoLocalEnsaio.Contexto contexto) {
        if (sessao.getStatus() != StatusSessaoGrupo.AGENDADA
                || !contexto.unidade().equals(sessao.getUnidadeOrigemChave())
                || !contexto.unidade().equals(sessao.getGrupo().getUnidadeOrigemChave())
                || !AtoresEstadoClinicoLocalEnsaio.elegivel(sessao.getGrupo().getCoordenador(), contexto.unidade(), false))
            throw new ConflictException("Sessão não possui estado e origem compatíveis.");
    }

    private static void exigirResponsavelDaSessao(SessaoGrupo sessao, com.pet.buscaativa.entities.Usuario ator) {
        if (ator.getTipoUsuario() != TipoUsuario.ADMINISTRADOR
                && !ator.getId().equals(sessao.getGrupo().getCoordenador().getId()))
            throw new AccessDeniedException("Usuário sem autorização para esta sessão.");
    }

    private Descoberta<Composicao> descobrir(Long id, AtoresEstadoClinicoLocalEnsaio.Contexto contexto) {
        return descobrir(id, contexto, null);
    }

    private Descoberta<Composicao> descobrir(Long id, AtoresEstadoClinicoLocalEnsaio.Contexto contexto, UUID adicional) {
        if (id == null) throw new ResourceNotFoundException("Sessão não encontrada.");
        var sessao = em.createQuery("""
                select new com.pet.buscaativa.services.impl.FrequenciaColetivaLocalEnsaioService$Sessao(
                    s.id, g.id, g.coordenador.idPublico, r.idPublico, g.version, s.version, s.status)
                from SessaoGrupo s join s.grupo g left join s.responsavelAtendimento r
                where s.id = :id and s.unidadeOrigemChave = :unidade and g.unidadeOrigemChave = :unidade
                """, Sessao.class).setParameter("id", id).setParameter("unidade", contexto.unidade())
                .getResultList().stream().findFirst().orElseThrow(() -> new ResourceNotFoundException("Sessão não encontrada."));
        var participantes = em.createQuery("""
                select new com.pet.buscaativa.services.impl.FrequenciaColetivaLocalEnsaioService$Participante(
                    p.id, p.paciente.idPublico, p.statusPresenca)
                from SessaoGrupoParticipante p where p.sessaoGrupo.id = :id order by p.id
                """, Participante.class).setParameter("id", id).getResultList();
        var pacientes = new java.util.TreeSet<UUID>();
        participantes.forEach(p -> pacientes.add(p.paciente()));
        if (adicional != null) pacientes.add(adicional);
        var idsPacientes = List.copyOf(pacientes);
        var locais = pacientes.isEmpty() ? List.<CoordenacaoEscritaClinicaEnsaio.IdentidadeVinculo>of()
                : coordenacao.identificar(idsPacientes, contexto.unidade(), true);
        return CoordenacaoEscritaClinicaEnsaio.descoberta(locais, idsPacientes, contexto, null,
                sessao.responsavel() == null ? List.of(sessao.coordenador()) : List.of(sessao.coordenador(), sessao.responsavel()),
                List.of(sessao.grupo()), List.of(sessao.id()), List.of(), new Composicao(sessao, List.copyOf(participantes)));
    }
}
