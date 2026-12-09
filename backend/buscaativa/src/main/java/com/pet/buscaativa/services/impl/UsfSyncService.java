package com.pet.buscaativa.services.impl;

import java.util.LinkedHashMap;
import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.repositories.UsfReferenciaRepository;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@ConditionalOnProperty(name = "sibraps.usf.sincronizar", havingValue = "true", matchIfMissing = true)
@Service
@RequiredArgsConstructor
public class UsfSyncService {
    private final SusApiAdapter susApiAdapter;
    private final UsfReferenciaRepository usfRepository;
    private final UsfBaseLocal baseLocal;

    @PostConstruct
    @Scheduled(cron = "0 0 3 * * SUN")
    public synchronized void sincronizarUsfsDoSus() {
        List<UsfReferencia> recebidas;
        try {
            recebidas = susApiAdapter.buscarUsfsSantoAntonio();
        } catch (RuntimeException e) {
            log.warn("Falha ao sincronizar USFs; registros existentes serão mantidos. Tipo: {}", e.getClass().getSimpleName());
            carregarContingenciaSeBancoVazio();
            return;
        }

        if (recebidas == null || recebidas.isEmpty()) {
            log.warn("A API do SUS não retornou USFs para Santo Antônio de Jesus.");
            carregarContingenciaSeBancoVazio();
            return;
        }

        try {
            var existentes = new LinkedHashMap<String, UsfReferencia>();
            for (var unidade : usfRepository.findAllByOrderByIdAsc()) {
                if (unidade.getCnes() != null) existentes.putIfAbsent(unidade.getCnes().trim(), unidade);
            }
            var atualizadas = new LinkedHashMap<String, UsfReferencia>();
            for (var recebida : recebidas) {
                String cnes = recebida.getCnes();
                var destino = existentes.getOrDefault(cnes, recebida);
                destino.setNomeUsf(recebida.getNomeUsf());
                if (recebida.getBairro() != null) destino.setBairro(recebida.getBairro());
                if (recebida.getLogradouro() != null) destino.setLogradouro(recebida.getLogradouro());
                if (recebida.getLatitude() != null) destino.setLatitude(recebida.getLatitude());
                if (recebida.getLongitude() != null) destino.setLongitude(recebida.getLongitude());
                atualizadas.put(cnes, destino);
            }
            usfRepository.saveAll(atualizadas.values());
            log.info("Sincronização de USFs concluída pela API do SUS. Unidades recebidas: {}", atualizadas.size());
        } catch (RuntimeException e) {
            log.warn("Falha ao persistir a sincronização de USFs. Tipo: {}", e.getClass().getSimpleName());
        }
    }

    private void carregarContingenciaSeBancoVazio() {
        try {
            // Dados já persistidos podem ser mais recentes que a cópia distribuída.
            if (!usfRepository.findAllByOrderByIdAsc().isEmpty()) return;
            var unidades = baseLocal.carregar();
            if (unidades.isEmpty()) {
                log.warn("Sem USFs no banco e sem base local de contingência disponível.");
                return;
            }
            usfRepository.saveAll(unidades);
            log.warn("API do SUS indisponível ou vazia: utilizadas {} USFs da cópia local oficial.", unidades.size());
        } catch (RuntimeException e) {
            log.warn("Não foi possível carregar a contingência de USFs. Tipo: {}", e.getClass().getSimpleName());
        }
    }
}
