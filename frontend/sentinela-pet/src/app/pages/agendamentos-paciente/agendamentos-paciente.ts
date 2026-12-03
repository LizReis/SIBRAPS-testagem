import { textoUsuarioAssistencial } from '../../shared/nomenclatura-assistencial';
import { rotuloReserva, rotuloFrequencia } from '../../services/agendamento-service';
import { podeCriarAgendamento } from '../../auth/permissoes';
import { UsuarioLogadoService } from '../../services/usuario-logado-service';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { combineLatest, distinctUntilChanged, finalize, forkJoin, map, Subscription } from 'rxjs';
import {
  AgendamentoPaciente,
  PacienteDetalhe,
  PacienteService,
} from '../../services/paciente/paciente-service';

@Component({
  selector: 'app-agendamentos-paciente',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './agendamentos-paciente.html',
  styleUrl: './agendamentos-paciente.css',
})
export class AgendamentosPaciente implements OnInit {
  readonly textoUsuarioAssistencial = textoUsuarioAssistencial;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy = inject(DestroyRef);
  private consulta?: Subscription;
  id = '';
  vinculo: string | null = null;
  private profissional = false;
  private usuarioId: string | null = null;
  detalhe?: PacienteDetalhe;
  agendamentos: AgendamentoPaciente[] = [];
  carregando = true;
  erro = '';
  podeAgendar = false;
  podeConsultarAuditoria = false;
  readonly rotuloReserva = rotuloReserva;
  readonly rotuloFrequencia = rotuloFrequencia;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly pacienteService: PacienteService,
    private readonly usuario: UsuarioLogadoService,
  ) {}

  ngOnInit(): void {
    this.usuario.obterUsuarioLogado().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: u => {
        this.usuarioId = u.idPublico;
        this.profissional = u.tipoUsuario === 'PROFISSIONAL';
        this.podeAgendar = podeCriarAgendamento(u.tipoUsuario);
        this.podeConsultarAuditoria = u.tipoUsuario === 'ADMINISTRADOR' || this.profissional;
        this.cdr.markForCheck();
      },
      error: () => {
        this.podeAgendar = false;
        this.podeConsultarAuditoria = false;
        this.cdr.markForCheck();
      },
    });

    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
      map(([params, query]) => ({ id: params.get('id') ?? '', vinculo: query.get('vinculo') })),
      distinctUntilChanged((a, b) => a.id === b.id && a.vinculo === b.vinculo),
      takeUntilDestroyed(this.destroy),
    ).subscribe(({ id, vinculo }) => {
      this.id = id;
      this.vinculo = vinculo;
      this.carregar();
    });
  }

  carregar(): void {
    this.consulta?.unsubscribe();
    this.detalhe = undefined;
    this.agendamentos = [];
    this.erro = this.id ? '' : 'Usuário não informado.';
    this.carregando = !!this.id;
    this.cdr.markForCheck();
    if (!this.id) return;

    this.consulta = forkJoin({
      detalhe: this.pacienteService.buscarDetalhe(this.id),
      agendamentos: this.pacienteService.listarAgendamentos(this.id),
    }).pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => {
        this.carregando = false;
        this.cdr.markForCheck();
      }),
    ).subscribe({
      next: ({ detalhe, agendamentos }) => {
        if (this.vinculo && detalhe.paciente.local?.vinculo !== this.vinculo) {
          this.erro = 'Vínculo assistencial não encontrado.';
          return;
        }
        this.detalhe = detalhe;
        this.agendamentos = this.ordenar(agendamentos);
      },
      error: () => this.erro = 'Não foi possível carregar os agendamentos deste usuário.',
    });
  }

  get podeAgendarParaPessoa(): boolean {
    const pessoa = this.detalhe?.paciente;
    if (!this.podeAgendar || !pessoa || pessoa.statusPaciente === 'OBITO') return false;
    return !this.profissional || (pessoa.statusPaciente === 'ATIVO' &&
      (pessoa.tipoAcompanhamento === 'INDIVIDUAL' || pessoa.tipoAcompanhamento === 'AMBOS'));
  }

  podeConsultarCorrecoes(agendamento: AgendamentoPaciente): boolean {
    return this.podeConsultarAuditoria && (!this.profissional || agendamento.usuarioId === this.usuarioId);
  }

  iniciais(): string {
    return (this.detalhe?.paciente.nome ?? '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte.charAt(0))
      .join('')
      .toUpperCase();
  }

  label(valor?: string | null): string {
    return (valor ?? 'Não informado')
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letra) => letra.toUpperCase());
  }

  private ordenar(
    agendamentos: AgendamentoPaciente[],
  ): AgendamentoPaciente[] {
    const agora = Date.now();

    const instante = (item: AgendamentoPaciente) =>
      new Date(
        `${item.dataAgendamento}T${item.horaAtendimento}`,
      ).getTime();

    return [...agendamentos].sort((a, b) => {
      const aFuturo = instante(a) >= agora;
      const bFuturo = instante(b) >= agora;

      if (aFuturo !== bFuturo) {
        return aFuturo ? -1 : 1;
      }

      return aFuturo
        ? instante(a) - instante(b)
        : instante(b) - instante(a);
    });
  }
}