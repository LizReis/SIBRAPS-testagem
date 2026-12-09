package com.pet.buscaativa.services.impl;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

import com.pet.buscaativa.entities.SusResponseWrapper;
import com.pet.buscaativa.entities.UsfReferencia;
import tools.jackson.databind.ObjectMapper;

/** Cópia oficial filtrada, somente para contingência em banco sem referências. */
@Component
public class UsfBaseLocal {
    private final Resource arquivo;
    private final Environment ambiente;

    public UsfBaseLocal(
            @Value("${sibraps.usf.base-local:classpath:dados/usfs-santo-antonio-de-jesus.json}") Resource arquivo,
            Environment ambiente) {
        this.arquivo = arquivo;
        this.ambiente = ambiente;
    }

    public List<UsfReferencia> carregar() {
        // A CI e as suítes de teste nunca recebem unidades reais da contingência.
        if (ambiente.acceptsProfiles(Profiles.of("test", "validacao-manual-ci"))) return List.of();
        if (!arquivo.exists()) return List.of();

        try (var entrada = arquivo.getInputStream()) {
            var resposta = new ObjectMapper().readValue(entrada, SusResponseWrapper.class);
            if (resposta == null || resposta.getUbs() == null || resposta.getUbs().isEmpty())
                throw new IllegalStateException("Base de contingência sem unidades.");
            var cnesVistos = new HashSet<String>();
            var unidades = new ArrayList<UsfReferencia>();
            for (var dto : resposta.getUbs()) {
                if (dto == null || !"292870".equals(dto.getIbge()) ||
                        dto.getCnes() == null || !dto.getCnes().matches("[0-9]{7}") ||
                        dto.getNome() == null || dto.getNome().isBlank() ||
                        !cnesVistos.add(dto.getCnes()))
                    throw new IllegalStateException("Base de contingência inválida ou com CNES duplicado.");
                var unidade = new UsfReferencia();
                unidade.setCnes(dto.getCnes());
                unidade.setNomeUsf(dto.getNome().trim());
                unidade.setBairro(dto.getBairro());
                unidade.setLogradouro(dto.getLogradouro());
                unidade.setLatitude(dto.getLatitude());
                unidade.setLongitude(dto.getLongitude());
                unidades.add(unidade);
            }
            return List.copyOf(unidades);
        } catch (IOException e) {
            throw new IllegalStateException("Não foi possível ler a base local de USFs.", e);
        }
    }
}
