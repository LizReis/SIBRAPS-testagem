import { opcoesInativacaoVinculo, rotuloSituacaoVinculo } from '../../shared/situacao-vinculo';
import { RegistroObito } from './registro-obito';
import { UiDialog } from '../../shared/ui-dialog';
import { interpretarErroHttp } from '../../services/erro-http';
import {
    CommonModule
} from '@angular/common';
import {
    ChangeDetectorRef,
    DestroyRef,
    Component,
    ViewChild,
    OnInit
} from '@angular/core';
import {
    FormsModule
} from '@angular/forms';
import {
    ActivatedRoute,
    Router,
    RouterLink
} from '@angular/router';
import {
    PacienteDetalhe,
    PacienteService
} from '../../services/paciente/paciente-service';
import {
    UsuarioLogadoService
} from '../../services/usuario-logado-service';
import { contratoExperimental } from '../../services/configuracao-contrato';
import { ProfissionalService, UsuarioReferencia } from '../../services/profissional/profissional-service';
import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest, distinctUntilChanged, map, Subscription } from 'rxjs';
import { podeCriarAgendamento, podeEditarPaciente } from '../../auth/permissoes';

@Component({
    selector: 'app-detalhe-paciente',
    standalone: true,
    imports: [CommonModule, FormsModule, RouterLink, UiDialog, RegistroObito],
    templateUrl: './detalhe-paciente.html',
    styleUrls: ['./detalhe-paciente.css', '../../shared/ui-dialog.css']
})
export class DetalhePaciente implements OnInit {
    detalhe?: PacienteDetalhe;
    id = '';
    private vinculo: string | null = null;
    private referenciasConsulta?: Subscription;
    private comando?: Subscription;
    private profissional = false;
    carregando = true;
    erro = '';
    modal: '' | 'encerrar' | 'busca' = '';
    acaoAdministrativa: '' | 'configurar' | 'reativar' | 'inativar' = '';
    readonly contratoExperimental = contratoExperimental;
    podeAdministrar = false;
    modalidade = '';
    referencia: string | null | undefined;
    referenciasDisponiveis = false;
    gatilhoAcaoAdministrativa: HTMLElement | null = null;
    referencias: UsuarioReferencia[] = [];
    motivoReativacao = '';
    motivoInativacao = '';
    descricaoInativacao = '';
    readonly opcoesInativacao = [...opcoesInativacaoVinculo, { valor: 'OBITO', rotulo: 'Óbito' }];
    @ViewChild(RegistroObito) private registroObito?: RegistroObito;
    gatilhoModal: HTMLElement | null = null;
    readonly rotuloSituacaoVinculo = rotuloSituacaoVinculo;
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly destroy = inject(DestroyRef);
    private consulta?: Subscription;
    private readonly profissionais = contratoExperimental ? inject(ProfissionalService) : null;
    motivo = '';
    descricao = '';
    salvando = false;
    sucesso = '';
    erroModal = '';
    podeGerenciar = false;
    podeEditar = false;
    podeAgendar = false;
    vinculoDesatualizado = false;
    constructor(private route: ActivatedRoute, private router: Router, private service: PacienteService, usuario: UsuarioLogadoService) {
        usuario.obterUsuarioLogado().pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: u => {
                this.podeGerenciar = ['ADMINISTRADOR', 'PROFISSIONAL'].includes(u.tipoUsuario);
                this.podeEditar = podeEditarPaciente(u.tipoUsuario);
                this.profissional = u.tipoUsuario === 'PROFISSIONAL';
                this.podeAgendar = podeCriarAgendamento(u.tipoUsuario);
                this.podeAdministrar = contratoExperimental && u.tipoUsuario === 'ADMINISTRADOR';
                this.cdr.markForCheck();
            },
            error: () => {
                this.podeGerenciar = this.podeEditar = this.podeAdministrar = this.podeAgendar = false;
                this.cdr.markForCheck();
            },
        });
    }
    ngOnInit() {
        combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
            map(([params, query]) => ({ id: params.get('id') ?? '', vinculo: query.get('vinculo') })),
            distinctUntilChanged((a, b) => a.id === b.id && a.vinculo === b.vinculo),
            takeUntilDestroyed(this.destroy),
        ).subscribe(({ id, vinculo }) => {
            this.id = id;
            this.vinculo = vinculo;
            this.referenciasConsulta?.unsubscribe();
            this.comando?.unsubscribe();
            this.salvando = false;
            this.modal = this.acaoAdministrativa = '';
            this.sucesso = '';
            this.carregar();
        });
    }
    carregar() {
        if (this.salvando) return;
        this.consulta?.unsubscribe();
        this.detalhe = undefined;
        this.carregando = !!this.id;
        this.erro = this.id ? '' : 'Usuário não informado.';
        this.cdr.markForCheck();
        if (!this.id) return;
        this.consulta = this.service.buscarDetalhe(this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: d => {
                if (this.vinculo && d.paciente.local?.vinculo !== this.vinculo) {
                    this.detalhe = undefined;
                    this.erro = 'O recurso solicitado não foi encontrado.';
                    this.carregando = false;
                    this.cdr.markForCheck();
                    return;
                }
                this.erro = '';
                this.detalhe = d;
                this.carregando = false;
                this.vinculoDesatualizado = false;
                this.cdr.markForCheck();
            },
            error: e => {
                this.detalhe = undefined;
                this.erro = interpretarErroHttp(e, { padrao: 'Não foi possível carregar os dados deste usuário.' }).mensagem;
                this.carregando = false;
                this.cdr.markForCheck();
            }
        })
    }
    get p() {
        return this.detalhe?.paciente
    }
    get podeAgendarParaPessoa(): boolean {
        return this.podeAgendar && this.ativo && (!this.profissional ||
            this.p?.tipoAcompanhamento === 'INDIVIDUAL' || this.p?.tipoAcompanhamento === 'AMBOS');
    }
    get ativo() {
        return this.p?.statusPaciente === 'ATIVO'
    }
    iniciais() {
        return (this.p?.nome || '').split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase()
    }
    idade() {
        if (!this.p) return 0;
        const n = new Date(this.p.dataNascimento + 'T00:00:00'),
            h = new Date();
        let i = h.getFullYear() - n.getFullYear();
        if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) i--;
        return i
    }
    label(v?: string | null) {
        return (v || 'Não informado').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, x => x.toUpperCase())
    }
    data(v?: string) {
        return v ? new Intl.DateTimeFormat('pt-BR').format(new Date(v + 'T00:00:00')) : 'Sem presença registrada'
    }
    mask(v: string | undefined, t: 'cpf' | 'cns') {
        const d = (v || '').replace(/\D/g, '');
        return t === 'cpf' ? `•••.${d.slice(3, 6)}.${d.slice(6, 9)}-••` : `•••••••••${d.slice(-6)}`
    }
    abrirEncerramento(evento: MouseEvent): void {
        this.erroModal = this.motivo = this.descricao = '';
        this.gatilhoModal = evento.currentTarget instanceof HTMLElement ? evento.currentTarget : null;
        this.modal = 'encerrar';
    }

    private abrirRegistroObito(gatilho: EventTarget | null): void {
        this.modal = this.acaoAdministrativa = '';
        this.registroObito?.abrir('registrar', gatilho);
    }

    obitoAtualizado(mensagem: string): void {
        this.sucesso = mensagem;
        this.carregar();
    }

    encerrar() {
        if (contratoExperimental && this.motivo === 'OBITO' && this.podeGerenciar && this.ativo && !this.salvando) {
            this.abrirRegistroObito(this.gatilhoModal);
            return;
        }
        if (this.salvando || this.carregando || this.vinculoDesatualizado || !this.podeGerenciar || !this.ativo
            || !this.motivo || this.motivo === 'OUTRO' && !this.descricao.trim()) return;
        this.erroModal = '';
        this.salvando = true;
        this.comando = this.service.encerrar(this.id, this.motivo, this.descricao, this.p?.local).pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: () => {
                this.modal = '';
                this.salvando = false;
                this.carregar()
            },
            error: e => {
                const resultado = interpretarErroHttp(e, { escrita: true, padrao: 'Não foi possível encerrar.' });
                this.erroModal = resultado.mensagem;
                this.vinculoDesatualizado = resultado.tipo === 'STALE_VERSION';
                this.cdr.markForCheck();
                this.salvando = false
            }
        })
    }

    abrirAcaoAdministrativa(acao: 'configurar' | 'reativar' | 'inativar', evento?: MouseEvent): void {
        if (this.salvando || this.carregando || this.vinculoDesatualizado || !this.podeAdministrar || !this.p?.local) return;
        this.acaoAdministrativa = acao;
        this.gatilhoAcaoAdministrativa = evento?.currentTarget instanceof HTMLElement ? evento.currentTarget : null;
        this.erroModal = '';
        this.modalidade = this.p?.tipoAcompanhamento ?? '';
        this.referencia = this.detalhe?.referenciaInconclusiva
            ? undefined : this.p?.profissionalReferencia?.idPublico ?? null;
        this.referenciasDisponiveis = false;
        this.referencias = [];
        this.motivoReativacao = '';
        this.motivoInativacao = '';
        this.descricaoInativacao = '';
        this.referenciasConsulta?.unsubscribe();
        if (acao === 'configurar') this.referenciasConsulta = this.profissionais?.listarElegiveisParaReferencia().pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: referencias => {
                this.referencias = referencias;
                this.referenciasDisponiveis = true;
                this.cdr.markForCheck();
            },
            error: () => {
                this.erroModal = 'Não foi possível consultar profissionais de referência.';
                this.cdr.markForCheck();
            },
        });
    }

    get motivoInativacaoValido(): boolean {
        return this.opcoesInativacao.some(opcao => opcao.valor === this.motivoInativacao)
            && (this.motivoInativacao !== 'OUTRO' || !!this.descricaoInativacao.trim());
    }

    salvarAcaoAdministrativa(): void {
        const acao = this.acaoAdministrativa;
        const local = this.p?.local;
        if (!acao || !local || this.salvando || this.carregando || this.vinculoDesatualizado || !this.podeAdministrar
            || (acao === 'reativar' ? !this.p?.statusPaciente || this.ativo || this.p.statusPaciente === 'OBITO' : !this.ativo)) return;
        if ((acao === 'configurar' && (!this.modalidade || !this.referenciasDisponiveis || this.referencia === undefined)) || (acao === 'reativar' && !this.motivoReativacao.trim())) return;
        if (acao === 'inativar' && !this.motivoInativacaoValido) return;
        if (acao === 'inativar' && this.motivoInativacao === 'OBITO') {
            this.abrirRegistroObito(this.gatilhoAcaoAdministrativa);
            return;
        }
        const comando = acao === 'configurar'
            ? this.service.configurarAcompanhamento(this.id, this.modalidade, this.referencia ?? null, local)
            : acao === 'reativar'
                ? this.service.reativarAcompanhamento(this.id, this.motivoReativacao.trim(), local)
                : this.motivoInativacao === 'INATIVO'
                    ? this.service.inativarPaciente(this.id, local)
                    : this.service.encerrar(this.id, this.motivoInativacao,
                        this.motivoInativacao === 'OUTRO' ? this.descricaoInativacao.trim() : undefined, local);
        this.salvando = true;
        this.erroModal = '';
        this.comando = comando.pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: () => {
                this.salvando = false;
                this.acaoAdministrativa = '';
                this.sucesso = acao === 'inativar' ? 'Encerramento do vínculo registrado.' : 'Acompanhamento atualizado.';
                this.carregar();
            },
            error: erro => {
                this.salvando = false;
                const resultado = interpretarErroHttp(erro, { escrita: true, padrao: 'Não foi possível atualizar o vínculo.' });
                this.erroModal = resultado.mensagem;
                this.vinculoDesatualizado = resultado.tipo === 'STALE_VERSION';
                this.cdr.markForCheck();
            },
        });
    }

    abrirBuscaAtiva(evento?: MouseEvent): void {
        if (!this.podeRegistrarBusca) return;
        this.descricao = '';
        this.erroModal = '';
        this.sucesso = '';
        this.gatilhoModal = evento?.currentTarget instanceof HTMLElement ? evento.currentTarget : null;
        this.modal = 'busca';
    }
    get podeRegistrarBusca(): boolean {
        return !this.salvando && !this.carregando && !this.vinculoDesatualizado && this.podeGerenciar && this.ativo
            && this.detalhe?.classificacaoRisco === 'VERMELHO';
    }
    registrar() {
        if (this.modal !== 'busca' || !this.podeRegistrarBusca) return;
        const descricao = this.descricao.trim();

        this.erroModal = '';

        if (!descricao) {
            this.erroModal = 'Informe uma descrição para registrar a busca ativa.';
            return;
        }

        this.salvando = true;

        this.comando = this.service.registrarBuscaAtiva(this.id, descricao, this.p?.local).pipe(takeUntilDestroyed(this.destroy)).subscribe({
            next: () => {
                this.modal = '';
                this.descricao = '';
                this.erroModal = '';
                this.salvando = false;

                this.sucesso = 'Busca ativa registrada com sucesso.';
                this.carregar();
            },

            error: (e) => {
                const resultado = interpretarErroHttp(e, { escrita: true, padrao: 'Não foi possível registrar a busca ativa.' });
                this.erroModal = resultado.mensagem;
                this.vinculoDesatualizado = ['STALE_VERSION', 'NETWORK_ERROR', 'SERVICE_UNAVAILABLE', 'DATABASE_FAILURE', 'INTERNAL_ERROR', 'UNKNOWN_ERROR'].includes(resultado.tipo);
                this.cdr.markForCheck();

                this.salvando = false;
            }
        });
    }
    abrirHistoricoPaciente() {
        this.router.navigate(['/pacientes/detalhes', this.id, 'historico'], { queryParams: { vinculo: this.p?.local?.vinculo } })
    }
    escape() {
        if (this.salvando || this.acaoAdministrativa === 'configurar' || this.acaoAdministrativa === 'inativar') return;
        this.modal = '';
        this.acaoAdministrativa = '';
    }


}
