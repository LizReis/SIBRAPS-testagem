package com.pet.buscaativa.entities.dto;
import java.time.Instant;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.UUID;
import com.pet.buscaativa.entities.AuditoriaBuscaAtiva;
import com.pet.buscaativa.entities.enums.*;

public record AuditoriaBuscaAtivaDTO(UUID id,UUID pacienteId,UUID usuarioId,TipoUsuario perfil,String unidade,
        TipoEventoBuscaAtiva tipoEvento,UUID idRequisicao,Instant ocorridoEm,String situacao,ClassificacaoRisco risco,
        boolean gatilhoConfirmado,boolean indicadoresPendentes,boolean situacaoRua,int quantidade,String destino,String descricao,
        @JsonInclude(JsonInclude.Include.NON_NULL) String nomeAutor,
        @JsonInclude(JsonInclude.Include.NON_NULL) String nomePaciente,
        @JsonInclude(JsonInclude.Include.NON_NULL) String nomeUnidade) {
    public AuditoriaBuscaAtivaDTO(AuditoriaBuscaAtiva evento) {
        this(evento, null, null, null);
    }

    public AuditoriaBuscaAtivaDTO(AuditoriaBuscaAtiva evento, String nomeAutor, String nomePaciente, String nomeUnidade) {
        this(evento.getId(), evento.getPaciente() == null ? null : evento.getPaciente().getIdPublico(),
                evento.getAtor().getIdPublico(), evento.getPerfil(), evento.getUnidade(), evento.getTipoEvento(),
                evento.getChaveRequisicao(), evento.getOcorridoEm(), evento.getSituacao(), evento.getRisco(),
                evento.isGatilhoConfirmado(), evento.isIndicadoresPendentes(), evento.isSituacaoRua(),
                evento.getQuantidade(), evento.getDestino(), evento.getDescricao(), nomeAutor, nomePaciente, nomeUnidade);
    }
}
