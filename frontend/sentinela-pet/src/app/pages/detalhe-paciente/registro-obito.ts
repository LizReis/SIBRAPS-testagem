import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnChanges, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { interpretarErroHttp } from '../../services/erro-http';
import { DetalheObito, FonteObito, RegistroObitoService, fontesObito, rotulosObito } from '../../services/registro-obito-service';
import { UiDialog } from '../../shared/ui-dialog';

@Component({
  selector: 'app-registro-obito',
  imports: [DatePipe, FormsModule, UiDialog],
  templateUrl: './registro-obito.html',
  styleUrls: ['./registro-obito.css', '../../shared/ui-dialog.css'],
})
export class RegistroObito implements OnChanges {
  readonly paciente = input.required<string>();
  readonly vinculo = input.required<string>();
  readonly nome = input.required<string>();
  readonly administrador = input(false);
  readonly podeSolicitar = input(false);
  readonly obitoEfetivo = input(false);
  readonly atualizado = output<string>();
  readonly dados = signal<DetalheObito | null>(null);
  readonly erroConsulta = signal('');
  readonly erro = signal('');
  readonly salvando = signal(false);
  readonly modo = signal<'registrar' | 'corrigir' | null>(null);
  readonly fontes = Object.entries(fontesObito);
  readonly rotulos = rotulosObito;
  private readonly api = inject(RegistroObitoService);
  private readonly destroy = inject(DestroyRef);
  private consulta?: Subscription;
  private requisicao = '';
  acionador: HTMLElement | null = null;
  data = '';
  desconhecida = false;
  fonte: FonteObito | '' = '';
  descricaoFonte = '';
  justificativa = '';
  confirmou = false;

  ngOnChanges(): void { this.consultar(); }

  consultar(): void {
    this.consulta?.unsubscribe();
    this.dados.set(null);
    this.erroConsulta.set('');
    this.consulta = this.api.detalhe(this.paciente()).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: dados => this.dados.set(dados),
      error: erro => this.erroConsulta.set(interpretarErroHttp(erro,
        { padrao: 'Não foi possível consultar o registro de óbito.' }).mensagem),
    });
  }

  abrir(modo: 'registrar' | 'corrigir', acionador: EventTarget | null): void {
    if (modo === 'corrigir' ? !this.administrador() || !this.dados()?.atual : !this.podeSolicitar() || this.obitoEfetivo()) return;
    this.acionador = acionador instanceof HTMLElement ? acionador : null;
    this.data = this.descricaoFonte = this.justificativa = this.fonte = '';
    this.desconhecida = this.confirmou = false;
    this.erro.set('');
    this.requisicao = crypto.randomUUID();
    this.modo.set(modo);
  }

  cancelar(evento?: Event): void {
    evento?.preventDefault();
    if (!this.salvando()) this.modo.set(null);
  }

  get podeEnviar(): boolean {
    return !this.salvando() && this.confirmou && !!this.justificativa.trim()
      && (this.modo() === 'corrigir' || (!!this.fonte && (this.desconhecida || !!this.data)
        && (this.fonte !== 'OUTRA' || !!this.descricaoFonte.trim())));
  }

  salvar(): void {
    if (!this.podeEnviar) return;
    const atual = this.dados()?.atual;
    const corrigindo = this.modo() === 'corrigir';
    let comando;
    if (corrigindo) {
      if (!atual || !this.administrador()) return;
      comando = this.api.corrigir(this.paciente(), this.vinculo(), atual.id, this.justificativa, this.confirmou);
    } else {
      if (!this.fonte || !this.podeSolicitar()) return;
      comando = this.api.registrar(this.paciente(), this.vinculo(), {
        requisicao: this.requisicao, dataObito: this.desconhecida ? null : this.data,
        dataDesconhecida: this.desconhecida, fonte: this.fonte,
        descricaoFonte: this.fonte === 'OUTRA' ? this.descricaoFonte : null,
        justificativa: this.justificativa, confirmouEfeitos: this.confirmou,
      });
    }
    this.salvando.set(true);
    this.erro.set('');
    comando.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.salvando.set(false))).subscribe({
      next: () => {
        this.modo.set(null);
        this.atualizado.emit(corrigindo ? 'Correção do registro de óbito concluída.'
          : this.administrador() ? 'Óbito confirmado no cadastro único.' : 'Solicitação enviada à administração da unidade.');
      },
      error: erro => this.erro.set(interpretarErroHttp(erro, { escrita: true,
        padrao: 'Não foi possível salvar o registro de óbito.' }).mensagem),
    });
  }
}
