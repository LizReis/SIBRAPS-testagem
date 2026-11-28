package com.pet.buscaativa.services.impl;

import java.util.LinkedHashMap;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import com.pet.buscaativa.entities.SusResponseWrapper;
import com.pet.buscaativa.entities.UsfReferencia;

@Service
public class SusApiAdapter {
    private static final String API_URL = "https://apidadosabertos.saude.gov.br/assistencia-a-saude/unidade-basicas-de-saude";
    private static final String IBGE_SAJ = "292870";
    private static final int LIMITE = 1000;
    private static final int MAXIMO_PAGINAS = 100;

    private final RestTemplate restTemplate;

    public SusApiAdapter(RestTemplate restTemplate) {
        this.restTemplate = restTemplate;
    }

    public List<UsfReferencia> buscarUsfsSantoAntonio() {
        var unidades = new LinkedHashMap<String, UsfReferencia>();
        for (int pagina = 0; pagina < MAXIMO_PAGINAS; pagina++) {
            var resposta = restTemplate.getForObject(API_URL + "?limit={limit}&offset={offset}",
                    SusResponseWrapper.class, LIMITE, pagina * LIMITE);
            if (resposta == null || resposta.getUbs() == null)
                throw new IllegalStateException("Resposta da API do SUS sem a lista de unidades.");
            if (resposta.getUbs().isEmpty()) return List.copyOf(unidades.values());

            for (var dto : resposta.getUbs()) {
                if (!IBGE_SAJ.equals(dto.getIbge()) || dto.getCnes() == null || dto.getCnes().isBlank()
                        || dto.getNome() == null || dto.getNome().isBlank()) continue;

                var usf = new UsfReferencia();
                usf.setCnes(dto.getCnes().trim());
                usf.setNomeUsf(dto.getNome().trim());
                usf.setBairro(dto.getBairro());
                usf.setLogradouro(dto.getLogradouro());
                usf.setLatitude(dto.getLatitude());
                usf.setLongitude(dto.getLongitude());
                unidades.putIfAbsent(usf.getCnes(), usf);
            }
        }
        throw new IllegalStateException("A API do SUS não concluiu a paginação.");
    }
}
