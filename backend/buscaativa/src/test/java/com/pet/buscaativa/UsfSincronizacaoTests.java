package com.pet.buscaativa;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.RestTemplate;

import com.pet.buscaativa.entities.UsfReferencia;
import com.pet.buscaativa.repositories.UsfReferenciaRepository;
import com.pet.buscaativa.services.impl.SusApiAdapter;
import com.pet.buscaativa.services.impl.UsfSyncService;

class UsfSincronizacaoTests {
    private static final String ROTA =
            "https://apidadosabertos.saude.gov.br/assistencia-a-saude/unidade-basicas-de-saude";

    @Test
    void coletaMantemSomenteAsUnidadesDoMunicipioSemRepetirCnes() {
        var http = new RestTemplate();
        var server = MockRestServiceServer.bindTo(http).build();
        server.expect(requestTo(ROTA + "?limit=1000&offset=0")).andRespond(withSuccess("""
                {"ubs":[{"ibge":"292870","cnes":"9000001","nome":"USF sintética","bairro":"Centro"},
                        {"ibge":"292870","cnes":" 9000001 ","nome":"Registro repetido"},
                        {"ibge":"123456","cnes":"9000002","nome":"Outro município"}]}
                """, MediaType.APPLICATION_JSON));
        server.expect(requestTo(ROTA + "?limit=1000&offset=1000"))
                .andRespond(withSuccess("{\"ubs\":[]}", MediaType.APPLICATION_JSON));

        assertThat(new SusApiAdapter(http).buscarUsfsSantoAntonio()).singleElement().satisfies(usf -> {
            assertThat(usf.getCnes()).isEqualTo("9000001");
            assertThat(usf.getNomeUsf()).isEqualTo("USF sintética");
            assertThat(usf.getBairro()).isEqualTo("Centro");
        });
        server.verify();
    }

    @Test
    void erroNaPaginacaoNuncaPublicaUmaCargaParcial() {
        var http = new RestTemplate();
        var server = MockRestServiceServer.bindTo(http).build();
        server.expect(requestTo(ROTA + "?limit=1000&offset=0")).andRespond(withSuccess("""
                {"ubs":[{"ibge":"292870","cnes":"9000001","nome":"USF sintética"}]}
                """, MediaType.APPLICATION_JSON));
        server.expect(requestTo(ROTA + "?limit=1000&offset=1000")).andRespond(withServerError());

        assertThatThrownBy(() -> new SusApiAdapter(http).buscarUsfsSantoAntonio())
                .isInstanceOf(HttpServerErrorException.class);
        server.verify();
    }

    @Test
    void sincronizacaoAtualizaPeloCnesPreservaOIdEOsRegistrosNaFalha() {
        var portal = mock(SusApiAdapter.class);
        var unidades = mock(UsfReferenciaRepository.class);
        var anterior = new UsfReferencia(10L, "9000001", "Nome anterior", "Bairro existente", null, null, null);
        var recebida = new UsfReferencia(null, "9000001", "Nome atualizado", null, null, null, null);
        when(unidades.findAllByOrderByIdAsc()).thenReturn(List.of(anterior));
        when(portal.buscarUsfsSantoAntonio()).thenReturn(List.of(recebida))
                .thenThrow(new IllegalStateException("falha sintética"));
        var sincronizacao = new UsfSyncService(portal, unidades);

        sincronizacao.sincronizarUsfsDoSus();
        sincronizacao.sincronizarUsfsDoSus();

        verify(unidades).saveAll(argThat(registros ->
                registros.iterator().next() == anterior && anterior.getId() == 10L));
        assertThat(anterior.getNomeUsf()).isEqualTo("Nome atualizado");
        assertThat(anterior.getBairro()).isEqualTo("Bairro existente");
    }
}
