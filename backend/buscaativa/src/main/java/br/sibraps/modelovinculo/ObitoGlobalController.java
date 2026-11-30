package br.sibraps.modelovinculo;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import com.pet.buscaativa.services.impl.NotificacoesObitoService;
import com.pet.buscaativa.services.impl.RegistroObitoGlobalService;
import com.pet.buscaativa.services.impl.RegistroObitoGlobalService.*;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping(EscritoresVinculoController.RAIZ)
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMINISTRADOR','PROFISSIONAL','RECEPCAO')")
public class ObitoGlobalController {
    private static final String VINCULO = "/pacientes/{paciente}/vinculos/{vinculo}/obito";
    private static final String ADMIN = "hasRole('ADMINISTRADOR')";
    private final RegistroObitoGlobalService registros;
    private final NotificacoesObitoService notificacoes;

    @GetMapping("/pacientes/{paciente}/obito")
    Detalhe detalhe(@PathVariable UUID paciente) {
        return registros.detalhe(paciente);
    }

    @PostMapping(VINCULO)
    @PreAuthorize("hasAnyRole('ADMINISTRADOR','PROFISSIONAL')")
    @ResponseStatus(HttpStatus.CREATED)
    Resultado registrar(@PathVariable UUID paciente, @PathVariable UUID vinculo, @RequestBody Dados dados) {
        return registros.registrar(paciente, vinculo, dados);
    }

    @PostMapping(VINCULO + "/solicitacoes/{solicitacao}/decisao")
    @PreAuthorize(ADMIN)
    Resultado decidir(@PathVariable UUID paciente, @PathVariable UUID vinculo, @PathVariable UUID solicitacao,
            @RequestBody Analise analise) {
        return registros.decidir(paciente, vinculo, solicitacao, analise);
    }

    @PostMapping(VINCULO + "/correcao")
    @PreAuthorize(ADMIN)
    Resultado corrigir(@PathVariable UUID paciente, @PathVariable UUID vinculo, @RequestBody Correcao correcao) {
        return registros.corrigir(paciente, vinculo, correcao);
    }

    @GetMapping("/pendencias/obito/solicitacoes")
    @PreAuthorize(ADMIN)
    List<Solicitacao> solicitacoes(@RequestParam(defaultValue = "0") int pagina) {
        return registros.solicitacoes(pagina);
    }

    @GetMapping("/pendencias/obito/frequencias")
    @PreAuthorize(ADMIN)
    List<Frequencia> frequencias(@RequestParam(defaultValue = "0") int pagina) {
        return registros.frequencias(pagina);
    }

    @PostMapping(VINCULO + "/frequencias/{revisao}/decisao")
    @PreAuthorize(ADMIN)
    Resultado revisar(@PathVariable UUID paciente, @PathVariable UUID vinculo, @PathVariable UUID revisao,
            @RequestBody AnaliseFrequencia analise) {
        return registros.revisarFrequencia(paciente, vinculo, revisao, analise);
    }

    @GetMapping("/notificacoes")
    NotificacoesObitoService.Caixa notificacoes() {
        return notificacoes.listar();
    }

    @PutMapping("/notificacoes/{id}/leitura")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void ler(@PathVariable UUID id) {
        notificacoes.ler(id);
    }
}
