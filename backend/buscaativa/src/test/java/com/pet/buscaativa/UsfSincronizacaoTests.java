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
import com.pet.buscaativa.services.impl.UsfBaseLocal;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mock.env.MockEnvironment;
import java.nio.charset.StandardCharsets;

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
        var base = mock(UsfBaseLocal.class);
        var sincronizacao = new UsfSyncService(portal, unidades, base);

        sincronizacao.sincronizarUsfsDoSus();
        sincronizacao.sincronizarUsfsDoSus();

        verify(unidades).saveAll(argThat(registros ->
                registros.iterator().next() == anterior && anterior.getId() == 10L));
        assertThat(anterior.getNomeUsf()).isEqualTo("Nome atualizado");
        assertThat(anterior.getBairro()).isEqualTo("Bairro existente");
        verifyNoInteractions(base);
    }

    private UsfBaseLocal baseSintetica(String json) {
        return new UsfBaseLocal(new ByteArrayResource(json.getBytes(StandardCharsets.UTF_8)), new MockEnvironment());
    }

    @Test
    void apiIndisponivelComBancoVazioUsaCopiaLocalValidada() {
        var api = mock(SusApiAdapter.class);
        var repo = mock(UsfReferenciaRepository.class);
        when(api.buscarUsfsSantoAntonio()).thenThrow(new org.springframework.web.client.ResourceAccessException("falha sintética"));
        when(repo.findAllByOrderByIdAsc()).thenReturn(List.of());
        var base = baseSintetica("""
                {"ubs":[{"ibge":"292870","cnes":"9000001","nome":"USF sintética A"},
                        {"ibge":"292870","cnes":"9000002","nome":"USF sintética B"}]}
                """);
        new UsfSyncService(api, repo, base).sincronizarUsfsDoSus();
        verify(repo).saveAll(argThat(it -> {
            var lista = new java.util.ArrayList<UsfReferencia>();
            it.forEach(lista::add);
            return lista.size() == 2 && lista.get(0).getCnes().equals("9000001")
                    && lista.get(1).getCnes().equals("9000002");
        }));
    }

    @Test
    void respostaVaziaTambemUsaContingenciaSemApagarRegistros() {
        var api = mock(SusApiAdapter.class);
        var repo = mock(UsfReferenciaRepository.class);
        var base = mock(UsfBaseLocal.class);
        var unidade = new UsfReferencia(null, "9000001", "USF sintética", null, null, null, null);
        when(api.buscarUsfsSantoAntonio()).thenReturn(List.of());
        when(repo.findAllByOrderByIdAsc()).thenReturn(List.of()).thenReturn(List.of(unidade));
        when(base.carregar()).thenReturn(List.of(unidade));
        var servico = new UsfSyncService(api, repo, base);
        servico.sincronizarUsfsDoSus();
        servico.sincronizarUsfsDoSus();
        verify(base, times(1)).carregar();
        verify(repo, times(1)).saveAll(List.of(unidade));
        verify(repo, never()).deleteAll();
    }

    @Test
    void baseComMunicipioDiferenteOuCnesDuplicadoNaoPodeSerImportada() {
        assertThatThrownBy(() -> baseSintetica("""
                {"ubs":[{"ibge":"123456","cnes":"9000001","nome":"Outro município"}]}
                """).carregar()).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> baseSintetica("""
                {"ubs":[{"ibge":"292870","cnes":"9000001","nome":"A"},
                        {"ibge":"292870","cnes":"9000001","nome":"B"}]}
                """).carregar()).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void baseRealNaoEhCarregadaNosPerfisDeTeste() {
        var resource = new ByteArrayResource("dados que não devem ser lidos".getBytes(StandardCharsets.UTF_8));
        for (String perfil : List.of("test", "validacao-manual-ci")) {
            var ambiente = new MockEnvironment();
            ambiente.setActiveProfiles(perfil);
            assertThat(new UsfBaseLocal(resource, ambiente).carregar()).isEmpty();
        }
    }
    @Test
    void copiaOficialDistribuidaPossuiTrintaCnesDistintosDoMunicipio() {
        var arquivo = new org.springframework.core.io.ClassPathResource("dados/usfs-santo-antonio-de-jesus.json");
        var base = new UsfBaseLocal(arquivo, new MockEnvironment());
        var unidades = base.carregar();
        assertThat(unidades).hasSize(30);
        assertThat(unidades).extracting(UsfReferencia::getCnes).doesNotHaveDuplicates()
                .contains("2520117", "2514699", "8032106");
        assertThat(unidades).allSatisfy(u -> {
            assertThat(u.getCnes()).matches("[0-9]{7}");
            assertThat(u.getNomeUsf()).isNotBlank();
        });
    }
}
