import { UsuarioLogadoService } from "../../services/usuario-logado-service";
import { interpretarErroHttp } from '../../services/erro-http';
import { CommonModule } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from "@angular/core";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  forkJoin,
  map,
  of,
  switchMap,
  takeUntil,
} from "rxjs";
import {
  CriarGrupoPayload,
  GrupoTerapeuticoService,
  RecorrenciaGrupo,
} from "../../services/grupo-terapeutico-service";
import {
  PacienteSelecao,
  PacienteService,
} from "../../services/paciente/paciente-service";
import {
  ProfissionalPayload,
  ProfissionalService,
} from "../../services/profissional/profissional-service";

@Component({
  selector: "app-agendar-grupo-terapeutico",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: "./agendar-grupo-terapeutico.html",
  styleUrl: "./agendar-grupo-terapeutico.css",
})
export class AgendarGrupoTerapeutico implements OnInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly fb = inject(FormBuilder);

  readonly recorrencias: { valor: RecorrenciaGrupo; label: string }[] = [
    { valor: "UNICA", label: "Única" },
    { valor: "SEMANAL", label: "Semanal" },
    { valor: "QUINZENAL", label: "Quinzenal" },
    { valor: "MENSAL", label: "Mensal" },
  ];

  readonly dataMinima = this.hoje();

  readonly form = this.fb.nonNullable.group({
    tema: ["", [Validators.required, Validators.maxLength(150)]],
    coordenadorId: ["", Validators.required],
    dataPrimeiraSessao: ["", Validators.required],
    horario: ["", Validators.required],
    recorrencia: ["UNICA" as RecorrenciaGrupo, Validators.required],
    dataFimRecorrencia: [""],
  });

  profissionais: ProfissionalPayload[] = [];
  participantes: PacienteSelecao[] = [];
  resultados: PacienteSelecao[] = [];
  pacienteSelecionado: PacienteSelecao | null = null;
  termoPesquisa = "";
  buscando = false;
  pesquisaRealizada = false;
  enviando = false;
  erroGeral = "";
  mensagemPesquisa = "";
  modoEdicao = false;
  grupoId: number | null = null;
  grupoVersion = 0;
  grupoCarregado = false;
  grupoDesatualizado = false;
  private readonly usuario = inject(UsuarioLogadoService);
  coordenadorAtual?: string;
  get transferindoCoordenacao(): boolean {
    return !!this.coordenadorAtual && this.form.controls.coordenadorId.value !== this.coordenadorAtual;
  }
  grupoIniciado = false;

  private readonly pesquisa$ = new Subject<string>();
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly grupos: GrupoTerapeuticoService,
    private readonly pacientes: PacienteService,
    private readonly profissionaisService: ProfissionalService,
    private readonly router: Router,
    private readonly route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.grupoId = Number(this.route.snapshot.paramMap.get('grupoId')) || null;
    this.modoEdicao = this.grupoId !== null;
    this.carregarProfissionais();
    this.configurarPesquisa();
    this.configurarRecorrencia();
    if (this.modoEdicao) this.carregarGrupo();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get coordenadorNome(): string {
    return (
      this.profissionais.find(
        (p) => p.idPublico === this.form.controls.coordenadorId.value
      )?.nome || "Não selecionado"
    );
  }

  get recorrenciaLabel(): string {
    return (
      this.recorrencias.find(
        (r) => r.valor === this.form.controls.recorrencia.value
      )?.label || "Não definida"
    );
  }

  get primeiraSessaoResumo(): string {
    const d = this.form.controls.dataPrimeiraSessao.value;
    const h = this.form.controls.horario.value;
    return d ? `${this.formatarData(d)}${h ? " • " + h : ""}` : "Não definida";
  }

  get recorrenciaEhUnica(): boolean {
    return this.form.controls.recorrencia.value === "UNICA";
  }

  get fimRecorrenciaResumo(): string {
    if (this.recorrenciaEhUnica) return "Não se aplica";
    const data = this.form.controls.dataFimRecorrencia.value;
    return data ? this.formatarData(data) : "Não definido";
  }

  campoInvalido(nome: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[nome];
    return c.invalid && (c.dirty || c.touched);
  }

  selecionarRecorrencia(valor: RecorrenciaGrupo): void {
    this.form.controls.recorrencia.setValue(valor);
    this.form.controls.recorrencia.markAsTouched();
  }

  pesquisar(termo: string): void {
    this.termoPesquisa = termo;
    this.pacienteSelecionado = null;
    this.mensagemPesquisa = "";
    this.pesquisa$.next(termo);
  }

  selecionarPaciente(p: PacienteSelecao): void {
    this.pacienteSelecionado = p;
    this.termoPesquisa = p.nome;
    this.resultados = [];
    this.mensagemPesquisa =
      p.statusPaciente !== "ATIVO"
        ? "Este paciente está inativo e não pode ser incluído."
        : "";
  }

  adicionarPaciente(): void {
    const p = this.pacienteSelecionado;
    if (!p?.idPublico) {
      this.mensagemPesquisa = "Selecione um paciente nos resultados da busca.";
      return;
    }
    if (p.statusPaciente !== "ATIVO") {
      this.mensagemPesquisa = "Somente pacientes ativos podem ser incluídos.";
      return;
    }
    if (this.participantes.some((item) => item.idPublico === p.idPublico)) {
      this.mensagemPesquisa = "Este paciente já foi adicionado.";
      return;
    }
    this.participantes = [...this.participantes, p];
    this.termoPesquisa = "";
    this.pacienteSelecionado = null;
    this.mensagemPesquisa = "";
    this.pesquisaRealizada = false;
  }

  removerPaciente(id?: string): void {
    this.participantes = this.participantes.filter((p) => p.idPublico !== id);
  }

  submit(): void {
    if (this.enviando || (this.modoEdicao && (!this.grupoCarregado || this.grupoDesatualizado))) return;
    this.erroGeral = "";
    this.validarPeriodoRecorrencia();
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      this.erroGeral = "Revise os campos obrigatórios antes de confirmar.";
      return;
    }

    if (!this.modoEdicao && this.form.controls.dataPrimeiraSessao.value < this.dataMinima) {
      this.form.controls.dataPrimeiraSessao.setErrors({ passada: true });
      return;
    }

    const value = this.form.getRawValue();
    const payload: CriarGrupoPayload = {
      tema: value.tema.trim(),
      coordenadorId: value.coordenadorId,
      recorrencia: value.recorrencia,
      dataPrimeiraSessao: value.dataPrimeiraSessao,
      dataFimRecorrencia:
        value.recorrencia === "UNICA" ? null : value.dataFimRecorrencia,
      horario: value.horario,
      participantesIds: this.participantes
        .map((p) => p.idPublico!)
        .filter(Boolean),
    };

    this.enviando = true;
    const request$ = this.modoEdicao ? this.grupos.atualizarGrupo(this.grupoId!, {
      tema: payload.tema, coordenadorId: payload.coordenadorId, recorrencia: payload.recorrencia,
      dataPrimeiraSessao: payload.dataPrimeiraSessao, dataFimRecorrencia: payload.dataFimRecorrencia,
      horario: payload.horario, version: this.grupoVersion,
    }) : this.grupos.criar(payload);
    request$
      .pipe(finalize(() => { this.enviando = false; this.cdr.markForCheck(); }))
      .subscribe({
        next: () => {
          const sessao = this.route.snapshot.queryParamMap.get('sessao');
          const data = this.route.snapshot.queryParamMap.get('data');
          return this.modoEdicao && sessao ? this.router.navigate(['/grupos-terapeuticos/detalhes', this.grupoId, 'sessao', sessao], { queryParams: { data } })
            : this.router.navigate(["/grupos-terapeuticos"], { queryParams: { data: value.dataPrimeiraSessao } });
        },
        error: (e: HttpErrorResponse) => this.tratarErro(e),
      });
  }

  carregarGrupo(): void {
    if (!this.grupoId || this.enviando) return;
    this.grupoCarregado = false;
    forkJoin({ grupo: this.grupos.buscarGrupo(this.grupoId), usuario: this.usuario.obterUsuarioLogado() }).subscribe({
      next: ({ grupo, usuario }) => {
        if (usuario.tipoUsuario === 'PROFISSIONAL' && usuario.idPublico !== grupo.coordenadorId) {
          this.erroGeral = 'Você não tem permissão para editar este grupo.';
          this.cdr.markForCheck();
          return;
        }
        this.coordenadorAtual = grupo.coordenadorId;
        this.grupoVersion = grupo.version;
        this.grupoIniciado = grupo.iniciado;
        this.form.patchValue({
          tema: grupo.tema, coordenadorId: grupo.coordenadorId, dataPrimeiraSessao: grupo.dataPrimeiraSessao,
          horario: grupo.horarioPadrao.slice(0, 5), recorrencia: grupo.recorrencia, dataFimRecorrencia: grupo.dataFimRecorrencia ?? '',
        });
        if (grupo.iniciado) {
          ['dataPrimeiraSessao', 'horario', 'recorrencia', 'dataFimRecorrencia'].forEach(c => this.form.get(c)?.disable());
        }
        this.grupoCarregado = true;
        this.grupoDesatualizado = false;
        this.erroGeral = '';
        this.cdr.markForCheck();
      },
      error: e => this.tratarErro(e, false),
    });
  }

  private configurarRecorrencia(): void {
    this.form.controls.recorrencia.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((recorrencia) => {
        const fim = this.form.controls.dataFimRecorrencia;

        if (recorrencia === "UNICA") {
          fim.clearValidators();
          fim.setValue("", { emitEvent: false });
          fim.setErrors(null);
        } else {
          fim.setValidators(Validators.required);
        }

        fim.updateValueAndValidity({ emitEvent: false });
        this.validarPeriodoRecorrencia();
      });

    this.form.controls.dataPrimeiraSessao.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.validarPeriodoRecorrencia());

    this.form.controls.dataFimRecorrencia.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.validarPeriodoRecorrencia());
  }

  private validarPeriodoRecorrencia(): void {
    const recorrencia = this.form.controls.recorrencia.value;
    const primeira = this.form.controls.dataPrimeiraSessao.value;
    const fim = this.form.controls.dataFimRecorrencia;

    if (recorrencia === "UNICA") {
      fim.setErrors(null);
      return;
    }

    const valorFim = fim.value;

    if (!valorFim) {
      fim.setErrors({ required: true });
      return;
    }

    if (primeira && valorFim < primeira) {
      fim.setErrors({ anteriorPrimeiraSessao: true });
      return;
    }

    fim.setErrors(null);
  }

  private carregarProfissionais(): void {
    this.profissionaisService.listarParaSelecao().subscribe({
      next: (p) => { this.profissionais = p; this.cdr.markForCheck(); },
      error: () => { this.erroGeral = "Não foi possível carregar os coordenadores."; this.cdr.markForCheck(); },
    });
  }

  private configurarPesquisa(): void {
    this.pesquisa$
      .pipe(
        map((t) => t.trim()),
        debounceTime(350),
        distinctUntilChanged(),
        switchMap((termo) => {
          const digitos = termo.replace(/\D/g, "");
          const temLetras = /[A-Za-zÀ-ÿ]/.test(termo);
          if (
            (temLetras && termo.length < 3) ||
            (!temLetras && ![11, 15].includes(digitos.length))
          ) {
            this.buscando = false;
            this.pesquisaRealizada = false;
            return of<PacienteSelecao[]>([]);
          }
          this.buscando = true;
          this.pesquisaRealizada = false;
          const req = temLetras
            ? this.pacientes.buscarPorNome(termo)
            : digitos.length === 11
            ? this.pacientes.buscarPorCpf(digitos).pipe(map((p) => [p]))
            : this.pacientes.buscarPorCns(digitos).pipe(map((p) => [p]));
          return req.pipe(
            catchError((erro: HttpErrorResponse) => {
              if (erro.status !== 404) {
                this.mensagemPesquisa = interpretarErroHttp(erro, { padrao: 'Não foi possível consultar os pacientes da unidade.' }).mensagem;
              }
              return of<PacienteSelecao[]>([]);
            }),
            finalize(() => {
              this.buscando = false;
              this.pesquisaRealizada = true;
              this.cdr.markForCheck();
            })
          );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((r) => { this.resultados = r; this.cdr.markForCheck(); });
  }

  private tratarErro(e: HttpErrorResponse, escrita = true): void {
    const resultado = interpretarErroHttp(e, { escrita, padrao: 'Não foi possível concluir a operação do grupo.' });
    this.erroGeral = resultado.mensagem;
    if (escrita && this.modoEdicao && (resultado.tipo === 'STALE_VERSION' || e.status === 0 || e.status >= 500)) {
      this.grupoDesatualizado = true;
    }
    this.cdr.markForCheck();
  }

  private formatarData(data: string): string {
    const [a, m, d] = data.split("-").map(Number);
    return new Intl.DateTimeFormat("pt-BR").format(new Date(a, m - 1, d));
  }

  private hoje(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
  }

  documento(p: PacienteSelecao): string {
    const cpf = (p.cpf || "").replace(/\D/g, "");
    if (cpf.length === 11)
      return `CPF •••.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-••`;
    const cns = (p.cns || "").replace(/\D/g, "");
    return `CNS •••••••••••${cns.slice(-4)}`;
  }
}
