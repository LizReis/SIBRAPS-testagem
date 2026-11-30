import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable, Subscription } from 'rxjs';
import { interpretarErroHttp } from '../../services/erro-http';
import {
  DecisaoFrequenciaObito, DecisaoObito, FrequenciaObito, RegistroObitoService, SolicitacaoObito,
  fontesObito, rotulosObito,
} from '../../services/registro-obito-service';
import { UiDialog } from '../../shared/ui-dialog';

type Acao = { tipo: 'solicitacao'; item: SolicitacaoObito; decisao: DecisaoObito }
  | { tipo: 'frequencia'; item: FrequenciaObito; decisao: DecisaoFrequenciaObito };

@Component({
  selector: 'app-pendencias-obito',
  imports: [DatePipe, FormsModule, RouterLink, UiDialog],
  templateUrl: './pendencias-obito.html',
  styleUrls: ['../../shared/admin-page.css', '../../shared/ui-dialog.css', './pendencias-obito.css'],
})
export class PendenciasObito implements OnInit {
  readonly rotulos = rotulosObito;
  readonly fontes = fontesObito;
  readonly tipo = signal<'solicitacoes' | 'frequencias'>('solicitacoes');
  readonly solicitacoes = signal<SolicitacaoObito[]>([]);
  readonly frequencias = signal<FrequenciaObito[]>([]);
  readonly acao = signal<Acao | null>(null);
  readonly carregando = signal(false);
  readonly salvando = signal(false);
  readonly erro = signal('');
  readonly erroAcao = signal('');
  readonly mensagem = signal('');
  private readonly api = inject(RegistroObitoService);
  private readonly destroy = inject(DestroyRef);
  private consulta?: Subscription;
  acionador: HTMLElement | null = null;
  pagina = 0;
  justificativa = '';
  confirmou = false;

  ngOnInit(): void { this.carregar(0); }

  carregar(pagina: number): void {
    if (pagina < 0) return;
    this.consulta?.unsubscribe();
    this.pagina = pagina;
    this.erro.set('');
    this.solicitacoes.set([]);
    this.frequencias.set([]);
    this.carregando.set(true);
    const tipo = this.tipo();
    const consulta: Observable<(SolicitacaoObito | FrequenciaObito)[]> = tipo === 'solicitacoes' ? this.api.solicitacoes(pagina) : this.api.frequencias(pagina);
    this.consulta = consulta.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.carregando.set(false))).subscribe({
      next: itens => {
        if (tipo === 'solicitacoes') this.solicitacoes.set(itens as SolicitacaoObito[]);
        else this.frequencias.set(itens as FrequenciaObito[]);
      },
      error: erro => this.erro.set(interpretarErroHttp(erro, { padrao: 'Não foi possível consultar as pendências de óbito.' }).mensagem),
    });
  }

  selecionar(tipo: 'solicitacoes' | 'frequencias'): void {
    this.tipo.set(tipo);
    this.mensagem.set('');
    this.carregar(0);
  }

  abrir(acao: Acao, evento: MouseEvent): void {
    const alvo = evento.currentTarget;
    this.acionador = alvo instanceof HTMLElement ? alvo : null;
    this.justificativa = '';
    this.confirmou = false;
    this.erroAcao.set('');
    this.acao.set(acao);
  }

  cancelar(evento?: Event): void {
    evento?.preventDefault();
    if (!this.salvando()) this.acao.set(null);
  }

  get tituloAcao(): string {
    switch (this.acao()?.decisao) {
      case 'APROVAR': return 'Aprovar registro de óbito';
      case 'REJEITAR': return 'Rejeitar solicitação de óbito';
      case 'DESCONSIDERAR': return 'Desconsiderar contribuição da frequência';
      case 'REVERTER': return 'Reverter decisão sobre frequência';
      default: return '';
    }
  }

  get podeEnviar(): boolean {
    return !this.salvando() && !!this.justificativa.trim() && (this.acao()?.decisao !== 'APROVAR' || this.confirmou);
  }

  salvar(): void {
    const acao = this.acao();
    if (!acao || !this.podeEnviar) return;
    const comando = acao.tipo === 'solicitacao'
      ? this.api.decidir(acao.item, acao.decisao, this.justificativa, this.confirmou)
      : this.api.revisar(acao.item, acao.decisao, this.justificativa);
    this.erroAcao.set('');
    this.salvando.set(true);
    comando.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.salvando.set(false))).subscribe({
      next: () => {
        this.acao.set(null);
        this.mensagem.set('Decisão registrada.');
        this.carregar(this.pagina);
      },
      error: erro => this.erroAcao.set(interpretarErroHttp(erro, { escrita: true, padrao: 'Não foi possível registrar a decisão.' }).mensagem),
    });
  }
}
