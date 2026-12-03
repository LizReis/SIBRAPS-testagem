package com.pet.buscaativa.entities.dto;

import java.util.UUID;

import com.pet.buscaativa.entities.enums.StatusPresencaGrupo;

public record ParticipanteSessaoDTO(
        UUID pacienteId,
        String nomePaciente,
        StatusPresencaGrupo statusPresenca,
        boolean frequenciaEmRevisaoObito, boolean frequenciaDesconsideradaObito, boolean encerradaPorObito
) {
    public ParticipanteSessaoDTO(UUID pacienteId, String nomePaciente, StatusPresencaGrupo statusPresenca) {
        this(pacienteId, nomePaciente, statusPresenca, false, false, false);
    }
}