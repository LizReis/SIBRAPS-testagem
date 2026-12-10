package com.pet.buscaativa.services.impl;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import com.pet.buscaativa.entities.Paciente;
import com.pet.buscaativa.entities.VinculoAssistencial;
import com.pet.buscaativa.services.exceptions.ConflictException;
import lombok.RequiredArgsConstructor;

/** Projeção atual da identidade. O estado assistencial persistido no vínculo continua local. */
@Component
@RequiredArgsConstructor
public class EstadoObitoGlobal {
    private final JdbcTemplate jdbc;
    private volatile boolean estruturaVerificada;

    public record Registro(UUID id, LocalDate dataObito, OffsetDateTime registradoEm) {}
    record Revisao(String fonte, Long registro, String situacao) {}

    boolean disponivel() {
        // Ensaios de migração com schemas anteriores permanecem legíveis. O banco
        // operacional exige V33 na inicialização, antes de publicar as rotas.
        if (!estruturaVerificada) estruturaVerificada = Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from information_schema.tables
                    where table_schema=current_schema() and upper(table_name)='TB_OBITO_ATIVO')
                """, Boolean.class));
        return estruturaVerificada;
    }

    public Registro atual(Long paciente) {
        if (paciente == null || !disponivel()) return null;
        return jdbc.query("""
                select e.id,e.data_obito,e.registrado_em from tb_obito_ativo a
                join tb_obito_evento e on a.evento_id=e.id and e.paciente_id=a.paciente_id
                where a.paciente_id=?
                """, (rs, n) -> new Registro(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class),
                        rs.getObject(3, OffsetDateTime.class)), paciente).stream().findFirst().orElse(null);
    }

    public void exigirSemObito(Paciente paciente) {
        if (atual(paciente.getId()) != null)
            throw new ConflictException("Paciente com óbito confirmado. Ação assistencial indisponível.");
    }

    boolean permiteNovaFrequencia(Paciente paciente, LocalDate data, java.time.LocalTime hora) {
        var registro = atual(paciente.getId());
        if (registro == null) return true;
        if (data == null || hora == null) return false;
        if (registro.dataObito() != null) return !data.isAfter(registro.dataObito());
        return LocalDateTime.of(data, hora).isBefore(registro.registradoEm().toLocalDateTime());
    }

    List<Revisao> revisoesEfetivas(VinculoAssistencial vinculo) {
        if (!disponivel()) return List.of();
        return jdbc.query("""
                select fonte,registro_id,situacao from vw_obito_frequencia_revisao
                where vinculo_id=? and paciente_id=? and unidade_chave=? and situacao<>'SEM_EFEITO'
                """, (rs, n) -> new Revisao(rs.getString(1), rs.getLong(2), rs.getString(3)),
                vinculo.getId(), vinculo.getPaciente().getId(), vinculo.getUnidadeChave());
    }

    public boolean reservaCanceladaPorObito(Long id) {
        return id != null && disponivel() && Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from tb_obito_efeito where tipo='RESERVA' and registro_id=?)
                """, Boolean.class, id));
    }

    boolean participacaoEncerrada(Long id) {
        return id != null && disponivel() && Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from tb_obito_efeito where tipo='PARTICIPACAO' and registro_id=?)
                """, Boolean.class, id));
    }
}
