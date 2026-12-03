import { UsuarioLogadoService } from '../../services/usuario-logado-service';
import { podeCriarAgendamento } from '../../auth/permissoes';
import { interpretarErroHttp } from '../../services/erro-http';
import { contratoExperimental } from '../../services/configuracao-contrato';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Subject,
  Subscription,
  catchError,
  distinctUntilChanged,
  finalize,
  map,
  of,
  switchMap,
  takeUntil,
  timer,
} from 'rxjs';

import {
  AgendamentoService,
  DiaDisponibilidade,
  rotuloReserva,
  rotuloFrequencia,
  HorarioDisponivel,
  HorariosDisponiveisPayload,
  NovoAgendamentoPayload,
  VagasPorTurno,
} from '../../services/agendamento-service';
import {
  PacienteSelecao,
  PacienteService,
} from '../../services/paciente/paciente-service';
import {
  ProfissionalPayload,
  ProfissionalService,
} from '../../services/profissional/profissional-service';

@Component({
  selector: 'app-novo-agendamento',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './novo-agendamento.html',
  styleUrl: './novo-agendamento.css',
})
export class NovoAgendamento implements OnInit, OnDestroy {
  termoPesquisaPaciente = '';
  resultadosPacientes: PacienteSelecao[] = [];
  pacienteSelecionado: PacienteSelecao | null = null;
  buscandoPaciente = false;
  erroPesquisaPaciente: string | null = null;
  pesquisaRealizada = false;

  profissionais: Pick<ProfissionalPayload, 'idPublico' | 'nome' | 'unidadeAtuacao'>[] = [];
  identidadeConfirmada = false;
  profissionalProprio: string | null = null;
  private readonly usuario = inject(UsuarioLogadoService);
  profissionalSelecionadoId: string | null = null;

  dataSelecionada = '';
  dataMinima = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bahia' }).format(new Date());
  mesDisponibilidade = this.dataMinima.slice(0, 7);
  diasDisponiveis: DiaDisponibilidade[] = [];
  consultandoMes = false;
  erroMes = '';
  private consultaMes?: Subscription;
  private geracaoSelecao = 0;
  private readonly consultaPessoa$ = new Subject<void>();
  private readonly consultaOriginal$ = new Subject<void>();
  private consultaVagas?: Subscription;
  readonly situacoesCalendario = {
    COM_VAGAS: { icone: '✓', rotulo: 'Com vagas' },
    SEM_VAGAS: { icone: '×', rotulo: 'Sem vagas' },
    SEM_CONFIGURACAO: { icone: '–', rotulo: 'Sem atendimento configurado' },
    PASSADO: { icone: '◷', rotulo: 'Dia passado' },
  };

  vagas: VagasPorTurno | null = null;
  consultandoVagas = false;
  turnoSelecionado: string | null = null;

  horarios: HorarioDisponivel[] = [];
  horariosPayload: HorariosDisponiveisPayload | null = null;
  consultandoHorarios = false;
  erroHorarios: string | null = null;
  horaAtendimento = '';

  agendamentoOriginalId: number | null = null;
  carregandoRemarcacao = false;
  sugestoesRemarcacao: string[] = [];

  salvando = false;
  erroGeral: string | null = null;
  errosPorCampo: Record<string, string> = {};

  private readonly pesquisa$ = new Subject<string>();
  private readonly horarioConsulta$ = new Subject<{
    usuarioId: string;
    data: string;
    turno: string;
  } | null>();
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly pacienteService: PacienteService,
    private readonly profissionalService: ProfissionalService,
    private readonly agendamentoService: AgendamentoService,
  ) {}

  ngOnInit(): void {
    this.configurarPesquisa();
    this.configurarConsultaHorarios();

    this.usuario.obterUsuarioLogado().pipe(takeUntil(this.destroy$)).subscribe({
      next: u => {
        if (!podeCriarAgendamento(u.tipoUsuario)) {
          this.erroGeral = 'Perfil sem permissão para agendar.';
          this.cdr.markForCheck();
          return;
        }
        this.identidadeConfirmada = true;
        if (u.tipoUsuario === 'PROFISSIONAL') {
          this.profissionalProprio = u.idPublico;
          this.profissionalSelecionadoId = u.idPublico;
          this.profissionais = [{ idPublico: u.idPublico, nome: u.nome, unidadeAtuacao: u.unidadeAtuacao }];
        } else {
          this.carregarProfissionais();
        }
        this.route.queryParamMap.pipe(
          map(params => ({ original: Number(params.get('agendamentoOriginalId')) || null, pessoa: params.get('pacienteId') })),
          distinctUntilChanged((a, b) => a.original === b.original && a.pessoa === b.pessoa),
          takeUntil(this.destroy$),
        ).subscribe(({ original, pessoa }) => this.atualizarSelecaoOriginal(original, pessoa));
        this.cdr.markForCheck();
      },
      error: e => {
        this.erroGeral = interpretarErroHttp(e, { padrao: 'Não foi possível confirmar a conta de acesso.' }).mensagem;
        this.cdr.markForCheck();
      },
    });

  }

  private atualizarSelecaoOriginal(original: number | null, pessoa: string | null): void {
    this.geracaoSelecao++;
    this.salvando = false;
    this.consultaOriginal$.next();
    this.consultaPessoa$.next();
    this.consultaMes?.unsubscribe();
    this.diasDisponiveis = [];
    this.erroMes = '';
    this.consultaVagas?.unsubscribe();
    this.horarioConsulta$.next(null);
    this.agendamentoOriginalId = original;
    this.carregandoRemarcacao = false;
    this.versaoOriginal = undefined;
    this.originalDesatualizado = false;
    this.estadoOriginal = '';
    this.sugestoesRemarcacao = [];
    this.profissionalSelecionadoId = this.profissionalProprio;
    this.pacienteSelecionado = null;
    this.termoPesquisaPaciente = '';
    this.resultadosPacientes = [];
    this.erroPesquisaPaciente = null;
    this.pesquisaRealizada = false;
    this.errosPorCampo = {};
    this.vagas = null;
    this.dataSelecionada = '';
    this.turnoSelecionado = null;
    this.limparHorario();
    this.erroGeral = null;
    if (original) {
      this.carregarAgendamentoOriginal(original);
    } else {
      if (this.profissionalProprio) this.carregarDisponibilidade();
      if (pessoa) {
        this.pacienteService.buscarPorId(pessoa).pipe(
          takeUntil(this.consultaPessoa$), takeUntil(this.destroy$),
        ).subscribe({
          next: paciente => {
            if (this.pessoaElegivel(paciente)) {
              this.pacienteSelecionado = paciente;
              this.termoPesquisaPaciente = paciente.nome;
              this.resultadosPacientes = [paciente];
            } else {
              this.erroGeral = 'O vínculo não está elegível para atendimento individual.';
            }
            this.cdr.markForCheck();
          },
          error: () => {
            this.erroGeral = 'Não foi possível pré-selecionar o usuário informado.';
            this.cdr.markForCheck();
          },
        });
      }
    }
    this.cdr.markForCheck();
  }

  private pessoaElegivel(pessoa: PacienteSelecao): boolean {
    return !this.profissionalProprio || (pessoa.statusPaciente === 'ATIVO' &&
      (pessoa.tipoAcompanhamento === 'INDIVIDUAL' || pessoa.tipoAcompanhamento === 'AMBOS'));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get modoRemarcacao(): boolean {
    return this.agendamentoOriginalId !== null;
  }

  private configurarPesquisa(): void {
    this.pesquisa$
      .pipe(
        map((termo) => termo.trim()),
        switchMap(termo => timer(350).pipe(map(() => termo), takeUntil(this.consultaPessoa$))),
        switchMap((termo) => {
          const digitos = termo.replace(/\D/g, '');
          const temLetras = /[A-Za-zÀ-ÿ]/.test(termo);

          this.pesquisaRealizada = false;
          this.erroPesquisaPaciente = null;

          const nomeInvalido = temLetras && termo.length < 3;
          const documentoInvalido =
            !temLetras && ![11, 15].includes(digitos.length);

          if (nomeInvalido || documentoInvalido) {
            this.buscandoPaciente = false;
            return of<PacienteSelecao[]>([]);
          }

          this.buscandoPaciente = true;

          const consulta = temLetras
            ? this.pacienteService.buscarPorNome(termo)
            : digitos.length === 11
              ? this.pacienteService
                  .buscarPorCpf(digitos)
                  .pipe(map((paciente) => [paciente]))
              : this.pacienteService
                  .buscarPorCns(digitos)
                  .pipe(map((paciente) => [paciente]));

          return consulta.pipe(
            takeUntil(this.consultaPessoa$),
            catchError((erro: HttpErrorResponse) => {
              if (erro.status !== 404) {
                this.erroPesquisaPaciente = interpretarErroHttp(erro, { padrao: 'Não foi possível consultar os usuários da unidade.' }).mensagem;
              }
              return of<PacienteSelecao[]>([]);
            }),
            finalize(() => {
              this.buscandoPaciente = false;
              this.pesquisaRealizada = true;
              this.cdr.markForCheck();
            }),
          );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((pacientes) => {
        this.resultadosPacientes = pacientes.filter(pessoa => this.pessoaElegivel(pessoa));
        this.cdr.markForCheck();
      });
  }

  private configurarConsultaHorarios(): void {
    this.horarioConsulta$
      .pipe(
        switchMap((consulta) => {
          if (!consulta) return of(null);
          this.consultandoHorarios = true;
          this.erroHorarios = null;

          return this.agendamentoService
            .buscarHorariosDisponiveis(
              consulta.usuarioId,
              consulta.data,
              consulta.turno,
            )
            .pipe(
              catchError((erro: HttpErrorResponse) => {
                this.erroHorarios =
                  interpretarErroHttp(erro, { padrao: 'Não foi possível consultar os horários.' }).mensagem;
                this.cdr.markForCheck();
                return of<HorariosDisponiveisPayload | null>(null);
              }),
              finalize(() => {
                this.consultandoHorarios = false;
                this.cdr.markForCheck();
              }),
            );
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((payload) => {
        this.horariosPayload = payload;
        this.horarios = payload?.horarios ?? [];
        this.cdr.markForCheck();
      });
  }

  pesquisarPaciente(): void {
    this.consultaPessoa$.next();
    this.resultadosPacientes = [];
    this.pesquisaRealizada = false;
    this.erroPesquisaPaciente = null;
    this.pesquisa$.next(this.termoPesquisaPaciente);
  }

  selecionarPaciente(paciente: PacienteSelecao): void {
    if (!this.pessoaElegivel(paciente)) return;
    this.consultaPessoa$.next();
    this.pacienteSelecionado = paciente;
    this.resultadosPacientes = [];
    this.termoPesquisaPaciente = '';
    this.pesquisaRealizada = false;
  }

  trocarPaciente(): void {
    if (this.modoRemarcacao) {
      return;
    }

    this.pacienteSelecionado = null;
  }

  carregarProfissionais(): void {
    this.profissionalService.listarParaSelecao().pipe(takeUntil(this.destroy$)).subscribe({
      next: (profissionais) => {
        this.profissionais = profissionais;
        this.cdr.markForCheck();
      },
      error: (erro) => {
        this.erroGeral = interpretarErroHttp(erro, { padrao: 'Não foi possível carregar a lista de profissionais.' }).mensagem;
        this.cdr.markForCheck();
      },
    });
  }

  private versaoOriginal?: number;
  originalDesatualizado = false;
  estadoOriginal = '';
  readonly contratoExperimental = contratoExperimental;

  atualizarOriginal(): void {
    if (!this.agendamentoOriginalId || this.carregandoRemarcacao) return;
    this.consultaVagas?.unsubscribe();
    this.horarioConsulta$.next(null);
    this.vagas = null;
    this.turnoSelecionado = null;
    this.limparHorario();
    this.carregarAgendamentoOriginal(this.agendamentoOriginalId);
  }

  carregarAgendamentoOriginal(id: number): void {
    this.consultaOriginal$.next();
    this.consultaPessoa$.next();
    this.carregandoRemarcacao = true;
    this.versaoOriginal = undefined;

    this.agendamentoService.buscarPorId(id).pipe(takeUntil(this.consultaOriginal$), takeUntil(this.destroy$)).subscribe({
      next: (agendamento) => {
        if (this.profissionalProprio && agendamento.usuarioId !== this.profissionalProprio) {
          this.erroGeral = 'Este atendimento pertence a outra agenda.';
          this.carregandoRemarcacao = false;
          this.cdr.markForCheck();
          return;
        }
        if (contratoExperimental) {
          this.estadoOriginal = `Reserva: ${rotuloReserva(agendamento.situacaoReserva)} · Frequência: ${rotuloFrequencia(agendamento.frequenciaAssistencial)}`;
          const vigente = agendamento.situacaoReserva === 'AGENDADA' || agendamento.situacaoReserva === 'REMARCADA';
          if (!vigente || !agendamento.frequenciaAssistencial || agendamento.frequenciaAssistencial === 'PRESENTE'
              || agendamento.migracaoPendente || agendamento.tipoAcompanhamento === 'GRUPO_TERAPEUTICO') {
            this.erroGeral = 'O atendimento original não está disponível para remarcação.';
            this.carregandoRemarcacao = false;
            this.cdr.markForCheck();
            return;
          }
        }
        this.originalDesatualizado = false;
        this.versaoOriginal = agendamento.version;
        this.profissionalSelecionadoId = agendamento.usuarioId;

        this.pacienteService.buscarPorId(agendamento.pacienteId).pipe(takeUntil(this.consultaOriginal$), takeUntil(this.destroy$)).subscribe({
          next: (paciente) => {
            this.pacienteSelecionado = paciente;
            this.cdr.markForCheck();
          },
          error: () => {
            this.pacienteSelecionado = {
              idPublico: agendamento.pacienteId,
              nome: agendamento.nomePaciente,
              tipoAcompanhamento: agendamento.tipoAcompanhamento,
            } as PacienteSelecao;
            this.cdr.markForCheck();
          },
        });

        this.carregandoRemarcacao = false;
        this.carregarDisponibilidade();
        if (this.dataSelecionada) this.onProfissionalOuDataAlterado();
        this.cdr.markForCheck();

        this.agendamentoService.sugerirDatasRemarcacao(id).pipe(takeUntil(this.consultaOriginal$), takeUntil(this.destroy$)).subscribe({
          next: (datas) => {
            this.sugestoesRemarcacao = datas;
            this.cdr.markForCheck();
          },
          error: () => {
            this.sugestoesRemarcacao = [];
            this.cdr.markForCheck();
          },
        });
      },
      error: (erro) => {
        this.erroGeral = interpretarErroHttp(erro, { padrao: 'Não foi possível carregar o agendamento original para remarcação.' }).mensagem;
        this.cdr.markForCheck();
        this.carregandoRemarcacao = false;
      },
    });
  }

  trocarProfissional(): void {
    this.dataSelecionada = '';
    this.mesDisponibilidade = this.dataMinima.slice(0, 7);
    this.onProfissionalOuDataAlterado();
    this.carregarDisponibilidade();
  }

  get mesFormatado(): string {
    return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(this.mesDisponibilidade + '-01T00:00:00Z'));
  }

  get inicioSemanaMes(): number {
    return new Date(this.mesDisponibilidade + '-01T00:00:00Z').getUTCDay() + 1;
  }

  mudarMes(deslocamento: number): void {
    const [ano, mes] = this.mesDisponibilidade.split('-').map(Number);
    this.mesDisponibilidade = new Date(Date.UTC(ano, mes - 1 + deslocamento, 1)).toISOString().slice(0, 7);
    this.carregarDisponibilidade();
  }

  carregarDisponibilidade(): void {
    this.consultaMes?.unsubscribe();
    this.diasDisponiveis = [];
    this.erroMes = '';
    const profissional = this.profissionalSelecionadoId;
    if (!profissional || (this.profissionalProprio && profissional !== this.profissionalProprio)) return;
    const [ano, mes] = this.mesDisponibilidade.split('-').map(Number);
    const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
    this.consultandoMes = true;
    this.consultaMes = this.agendamentoService.consultarDisponibilidade(profissional, this.mesDisponibilidade + '-01', fim)
      .pipe(takeUntil(this.destroy$), finalize(() => {
        this.consultandoMes = false;
        this.cdr.markForCheck();
      })).subscribe({
        next: resultado => {
          this.dataMinima = resultado.hoje;
          this.diasDisponiveis = resultado.dias;
        },
        error: erro => this.erroMes = interpretarErroHttp(erro, {
          padrao: 'Não foi possível consultar a disponibilidade do mês.',
        }).mensagem,
      });
  }

  selecionarDia(dia: DiaDisponibilidade): void {
    if (dia.situacao === 'COM_VAGAS') this.selecionarDataSugerida(dia.data);
  }

  rotuloDia(dia: DiaDisponibilidade): string {
    return `${this.formatarData(dia.data)} · ${dia.vagas === 1 ? '1 vaga' :
      dia.vagas > 1 ? dia.vagas + ' vagas' : this.situacoesCalendario[dia.situacao].rotulo}`;
  }

  onProfissionalOuDataAlterado(): void {
    this.consultaVagas?.unsubscribe();
    this.horarioConsulta$.next(null);
    this.vagas = null;
    this.turnoSelecionado = null;
    this.limparHorario();
    this.erroGeral = null;

    if (!this.profissionalSelecionadoId || !this.dataSelecionada) {
      return;
    }

    this.consultandoVagas = true;

    this.consultaVagas = this.agendamentoService
      .consultarVagas(this.profissionalSelecionadoId, this.dataSelecionada)
      .pipe(takeUntil(this.destroy$),
        finalize(() => {
          this.consultandoVagas = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (vagas) => {
          this.vagas = vagas;
          if (vagas.MANHA + vagas.TARDE === 0) {
            this.dataSelecionada = '';
            this.erroGeral = 'Esta data ficou sem horários disponíveis. Selecione outro dia.';
            this.carregarDisponibilidade();
          }
          this.cdr.markForCheck();
        },
        error: (erro) => {
          this.erroGeral = interpretarErroHttp(erro, { padrao: 'Não foi possível consultar as vagas disponíveis.' }).mensagem;
          this.cdr.markForCheck();
        },
      });
  }

  selecionarDataSugerida(data: string): void {
    if (data < this.dataMinima) return;
    this.dataSelecionada = data;
    if (data.slice(0, 7) !== this.mesDisponibilidade) {
      this.mesDisponibilidade = data.slice(0, 7);
      this.carregarDisponibilidade();
    }
    this.onProfissionalOuDataAlterado();
  }

  selecionarTurno(turno: string): void {
    if (
      this.vagasDoTurno(turno) <= 0 ||
      !this.profissionalSelecionadoId ||
      !this.dataSelecionada
    ) {
      return;
    }

    this.turnoSelecionado = turno;
    this.limparHorario();

    this.horarioConsulta$.next({
      usuarioId: this.profissionalSelecionadoId,
      data: this.dataSelecionada,
      turno,
    });
  }

  selecionarHorario(horario: HorarioDisponivel): void {
    if (!horario.disponivel) {
      return;
    }

    this.horaAtendimento = horario.hora.slice(0, 5);
  }

  private limparHorario(): void {
    this.horaAtendimento = '';
    this.horarios = [];
    this.horariosPayload = null;
    this.erroHorarios = null;
  }

  vagasDoTurno(turno: string): number {
    if (!this.vagas) {
      return 0;
    }

    return turno === 'MANHA' ? this.vagas.MANHA : this.vagas.TARDE;
  }

  get podeConfirmar(): boolean {
    return !!(
      this.identidadeConfirmada &&
      (!this.profissionalProprio || this.profissionalProprio === this.profissionalSelecionadoId) &&
      this.pacienteSelecionado &&
      this.profissionalSelecionadoId &&
      this.dataSelecionada &&
      this.turnoSelecionado &&
      this.horaAtendimento &&
      !this.salvando &&
      (!this.modoRemarcacao || (!this.carregandoRemarcacao && !this.originalDesatualizado
        && (!contratoExperimental || this.versaoOriginal !== undefined)))
    );
  }

  confirmarAgendamento(): void {
    if (!this.podeConfirmar) {
      return;
    }

    this.salvando = true;
    this.erroGeral = null;
    this.errosPorCampo = {};

    const geracao = this.geracaoSelecao;
    const payload: NovoAgendamentoPayload = {
      usuarioId: this.profissionalSelecionadoId!,
      pacienteId: this.pacienteSelecionado!.idPublico!,
      dataAgendamento: this.dataSelecionada,
      turnoAgendamento: this.turnoSelecionado!,
      horaAtendimento: this.horaAtendimento,
      agendamentoOriginalId: this.agendamentoOriginalId ?? undefined,
      ...(contratoExperimental && this.agendamentoOriginalId ? { version: this.versaoOriginal } : {}),
    };

    this.agendamentoService.criarAgendamento(payload).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        if (geracao !== this.geracaoSelecao) return;
        this.salvando = false;
        this.router.navigate(['/agenda'], {
          queryParams: {
            data: this.dataSelecionada,
          },
        });
      },
      error: (erro: HttpErrorResponse) => {
        if (geracao !== this.geracaoSelecao) return;
        this.salvando = false;
        this.tratarErro(erro);
      },
    });
  }

  private tratarErro(erro: HttpErrorResponse): void {
    const resultado = interpretarErroHttp(erro, { escrita: true, padrao: 'Não foi possível salvar o agendamento.' });
    for (const campo of resultado.campos) {
      this.errosPorCampo[campo.fieldName] = campo.message;
    }
    if (erro.status === 409 || erro.status === 422 && resultado.campos.length === 0 && resultado.tipo !== 'STALE_VERSION') {
      this.onProfissionalOuDataAlterado();
      this.carregarDisponibilidade();
    }
    this.erroGeral = resultado.mensagem;
    if (this.modoRemarcacao && (resultado.tipo === 'STALE_VERSION' || erro.status === 0 || erro.status >= 500)) {
      this.originalDesatualizado = true;
    }
    this.cdr.markForCheck();
  }

  cancelar(): void {
    if (this.salvando) return;
    this.router.navigate(['/agenda']);
  }

  profissionalSelecionado(): (typeof this.profissionais)[number] | undefined {
    return this.profissionais.find(
      (profissional) => profissional.idPublico === this.profissionalSelecionadoId,
    );
  }

  labelEnum(valor?: string | null): string {
    if (!valor) {
      return 'Não selecionado';
    }

    return valor
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letra) => letra.toUpperCase());
  }

  formatarCpf(cpf?: string): string {
    const numeros = cpf?.replace(/\D/g, '') ?? '';

    if (numeros.length !== 11) {
      return 'Não informado';
    }

    return numeros.replace(
      /(\d{3})(\d{3})(\d{3})(\d{2})/,
      '$1.$2.$3-$4',
    );
  }

  idade(data?: string): number | null {
    if (!data) {
      return null;
    }

    const hoje = new Date();
    const nascimento = new Date(`${data}T00:00:00`);

    let idade = hoje.getFullYear() - nascimento.getFullYear();

    const aniversarioNesteAno = new Date(
      hoje.getFullYear(),
      nascimento.getMonth(),
      nascimento.getDate(),
    );

    if (hoje < aniversarioNesteAno) {
      idade--;
    }

    return idade;
  }

  formatarData(data?: string): string {
    if (!data) {
      return 'Não selecionado';
    }

    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'long',
    }).format(new Date(`${data}T00:00:00`));
  }

  mensagemHorarios(): string {
    const motivo = this.horariosPayload?.motivoIndisponibilidade;

    if (motivo === 'AGENDA_BLOQUEADA') {
      return 'A agenda do profissional está bloqueada nesta data.';
    }

    if (motivo === 'TURNO_NAO_CONFIGURADO') {
      return 'Este profissional não possui disponibilidade neste turno.';
    }

    if (motivo === 'CAPACIDADE_ESGOTADA') {
      return 'Não há mais vagas disponíveis neste turno.';
    }

    if (motivo === 'SEM_HORARIOS_FUTUROS_LIVRES') {
      return 'Este turno não possui mais horários futuros livres.';
    }
    return 'Nenhum horário disponível para este turno.';
  }

}
