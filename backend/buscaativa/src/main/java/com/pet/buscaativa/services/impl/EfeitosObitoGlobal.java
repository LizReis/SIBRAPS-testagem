package com.pet.buscaativa.services.impl;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import com.pet.buscaativa.entities.Agendamento;
import com.pet.buscaativa.entities.Paciente;
import com.pet.buscaativa.entities.SessaoGrupo;
import com.pet.buscaativa.entities.SessaoGrupoParticipante;
import com.pet.buscaativa.entities.VinculoAssistencial;
import com.pet.buscaativa.entities.enums.FrequenciaAssistencial;
import com.pet.buscaativa.entities.enums.SituacaoAtendimento;
import com.pet.buscaativa.entities.enums.SituacaoReserva;
import com.pet.buscaativa.entities.enums.StatusPresencaGrupo;
import com.pet.buscaativa.entities.enums.StatusSessaoGrupo;
import com.pet.buscaativa.repositories.AgendamentoRepository;
import com.pet.buscaativa.repositories.GrupoTerapeuticoRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import lombok.RequiredArgsConstructor;

@Component
@Profile("!test | (test & ensaio-estado-local)")
@RequiredArgsConstructor
class EfeitosObitoGlobal {
    private final EntityManager em;
    private final JdbcTemplate jdbc;
    private final GrupoTerapeuticoRepository grupos;
    private final AgendamentoRepository agenda;
    private final LinhaDoTempoFrequenciasVinculoService frequencias;
    private final EstadoObitoGlobal estado;

    void registrar(UUID evento, Paciente paciente, List<VinculoAssistencial> vinculos,
            LocalDate dataObito, LocalDateTime agora) {
        for (var vinculo : vinculos) {
            efeito(evento, "VINCULO", vinculo.getId(), vinculo.getUnidadeChave(),
                    vinculo.getStatusPaciente() == null ? null : vinculo.getStatusPaciente().name(), "OBITO");
            if (dataObito != null) abrirRevisoes(evento, vinculo, dataObito);
        }
        encerrarParticipacoes(evento, paciente.getId(), agora);
        cancelarReservas(evento, paciente.getId(), agora);
        em.flush();
    }

    void registrarCorrecao(UUID evento, List<VinculoAssistencial> vinculos) {
        for (var vinculo : vinculos)
            efeito(evento, "VINCULO", vinculo.getId(), vinculo.getUnidadeChave(), "OBITO",
                    vinculo.getStatusPaciente() == null ? "NAO_COMPROVADO" : vinculo.getStatusPaciente().name());
    }

    private void abrirRevisoes(UUID evento, VinculoAssistencial vinculo, LocalDate dataObito) {
        // Partir de fatos brutos com origem comprovada, preservando até os fatos que
        // já possuem revisão por outro motivo. A data efetiva não contém horário.
        for (var fato : frequencias.examinar(vinculo, false).diagnostico().eventosComOrigemLocal()) {
            var dia = fato.ocorridoEm().toLocalDate();
            if (!dia.isAfter(dataObito)) continue;
            String original = fato.presente() ? "PRESENTE" : "FALTOU";
            jdbc.update("""
                    insert into tb_obito_frequencia(id,evento_id,vinculo_id,paciente_id,unidade_chave,fonte,
                        registro_id,data_ocorrencia,frequencia_original) values (?,?,?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), evento, vinculo.getId(), vinculo.getPaciente().getId(),
                    vinculo.getUnidadeChave(), fato.fonte().name(), fato.registroId(), dia, original);
        }
    }

    private void encerrarParticipacoes(UUID evento, Long paciente, LocalDateTime agora) {
        var inscricoes = em.createQuery("""
                select p from SessaoGrupoParticipante p join fetch p.sessaoGrupo s
                where p.paciente.id=:paciente and s.status=:agendada and s.dataSessao>=:hoje
                order by s.id
                """, SessaoGrupoParticipante.class).setParameter("paciente", paciente)
                .setParameter("agendada", StatusSessaoGrupo.AGENDADA).setParameter("hoje", agora.toLocalDate())
                .getResultList().stream().filter(p -> futuro(p.getSessaoGrupo().getDataSessao(),
                        p.getSessaoGrupo().getHorario(), agora)).toList();
        inscricoes.stream().map(p -> p.getSessaoGrupo().getGrupo().getId()).distinct().sorted()
                .forEach(id -> grupos.findByIdForUpdate(id).orElseThrow(CoordenacaoEscritaClinicaEnsaio::mudou));
        for (var inscricao : inscricoes) {
            var sessao = em.find(SessaoGrupo.class, inscricao.getSessaoGrupo().getId(), LockModeType.PESSIMISTIC_WRITE);
            em.refresh(sessao, LockModeType.PESSIMISTIC_WRITE);
            if (sessao.getStatus() != StatusSessaoGrupo.AGENDADA
                    || !futuro(sessao.getDataSessao(), sessao.getHorario(), agora)
                    || estado.participacaoEncerrada(inscricao.getId())) continue;
            efeito(evento, "PARTICIPACAO", inscricao.getId(), sessao.getUnidadeOrigemChave(),
                    inscricao.getStatusPresenca().name(), "ENCERRADA_POR_OBITO");
            if (inscricao.getStatusPresenca() == StatusPresencaGrupo.NAO_REGISTRADA)
                sessao.getParticipantes().removeIf(p -> p.getId().equals(inscricao.getId()));
            em.lock(sessao, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        }
    }

    private void cancelarReservas(UUID evento, Long paciente, LocalDateTime agora) {
        var ids = em.createQuery("""
                select a.id from Agendamento a where a.paciente.id=:paciente and a.dataAgendamento>=:hoje
                    and a.situacaoReserva in :situacoes and a.frequenciaAssistencial=:semFrequencia
                order by a.id
                """, Long.class).setParameter("paciente", paciente).setParameter("hoje", agora.toLocalDate())
                .setParameter("situacoes", List.of(SituacaoReserva.AGENDADA, SituacaoReserva.REMARCADA))
                .setParameter("semFrequencia", FrequenciaAssistencial.NAO_REGISTRADA).getResultList();
        for (var id : ids) {
            Agendamento reserva = agenda.findByIdForUpdate(id).orElseThrow(CoordenacaoEscritaClinicaEnsaio::mudou);
            em.refresh(reserva, LockModeType.PESSIMISTIC_WRITE);
            if (!reserva.temEstadoCanonicoIdentificado() || !futuro(reserva.getDataAgendamento(), reserva.getHoraAtendimento(), agora)
                    || reserva.getFrequenciaAssistencial() != FrequenciaAssistencial.NAO_REGISTRADA
                    || reserva.getSituacaoReserva() != SituacaoReserva.AGENDADA
                    && reserva.getSituacaoReserva() != SituacaoReserva.REMARCADA) continue;
            efeito(evento, "RESERVA", reserva.getId(), reserva.getUnidadeOrigemChave(),
                    reserva.getSituacaoReserva().name(), "CANCELADA_POR_OBITO");
            reserva.setSituacaoAtendimento(SituacaoAtendimento.CANCELADO);
        }
    }

    private void efeito(UUID evento, String tipo, Long registro, String unidade, String anterior, String atual) {
        jdbc.update("""
                insert into tb_obito_efeito(evento_id,tipo,registro_id,unidade_chave,estado_anterior,estado_resultante)
                values (?,?,?,?,?,?)
                """, evento, tipo, registro, unidade, anterior, atual);
    }

    private static boolean futuro(LocalDate dia, LocalTime hora, LocalDateTime agora) {
        return dia != null && (dia.isAfter(agora.toLocalDate()) || dia.equals(agora.toLocalDate())
                && hora != null && hora.isAfter(agora.toLocalTime()));
    }
}
