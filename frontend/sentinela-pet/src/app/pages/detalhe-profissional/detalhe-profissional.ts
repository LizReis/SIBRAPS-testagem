import { UiDialog } from '../../shared/ui-dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize } from 'rxjs';
import { interpretarErroHttp } from '../../services/erro-http';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import {
  ProfissionalPayload,
  ProfissionalService,
} from '../../services/profissional/profissional-service';

import { UsuarioLogadoService } from '../../services/usuario-logado-service';

@Component({
  selector: 'app-detalhe-profissional',
  standalone: true,
  imports: [UiDialog, CommonModule],
  templateUrl: './detalhe-profissional.html',
  styleUrls: ['./detalhe-profissional.css', '../../shared/ui-dialog.css'],
})
export class DetalheProfissional implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy = inject(DestroyRef);
  private consulta?: Subscription;
  private exclusao?: Subscription;
  profissional: ProfissionalPayload | null = null;

  carregando = false;
  erro: string | null = null;

  excluindo = false;
  confirmandoExclusao = false;
  podeGerenciar = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private profissionalService: ProfissionalService,
    private usuarioLogadoService: UsuarioLogadoService,
  ) {}

  ngOnInit(): void {
    this.usuarioLogadoService.obterUsuarioLogado().pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.cdr.markForCheck()),
    ).subscribe({
      next: usuario => this.podeGerenciar = usuario.tipoUsuario === 'ADMINISTRADOR',
      error: () => this.podeGerenciar = false,
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      this.exclusao?.unsubscribe();
      this.excluindo = this.confirmandoExclusao = false;
      this.carregarProfissional(params.get('id') ?? '');
    });
  }

  carregarProfissional(idPublico: string): void {
    this.consulta?.unsubscribe();
    this.profissional = null;
    this.carregando = !!idPublico;
    this.erro = idPublico ? null : 'Profissional não informado.';
    this.cdr.markForCheck();
    if (!idPublico) return;

    this.consulta = this.profissionalService.buscarPorId(idPublico).pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => {
        this.carregando = false;
        this.cdr.markForCheck();
      }),
    ).subscribe({
      next: profissional => this.profissional = profissional,
      error: erro => {
        this.erro = interpretarErroHttp(erro, { padrao: 'Não foi possível carregar os dados do profissional.' }).mensagem;
      },
    });
  }

  voltar(): void {
    this.router.navigate(['/profissionais']);
  }

  editarProfissional(): void {
    if (!this.profissional?.idPublico) return;
    this.router.navigate(['/profissionais/editar', this.profissional.idPublico]);
  }

  pedirConfirmacaoExclusao(): void {
    this.confirmandoExclusao = true;
  }

  cancelarExclusao(): void {
    this.confirmandoExclusao = false;
  }

  confirmarExclusao(): void {
    if (!this.profissional?.idPublico) return;

    this.excluindo = true;

    this.exclusao = this.profissionalService.remover(this.profissional.idPublico).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.excluindo = false;
        this.router.navigate(['/profissionais']);
      },
      error: (erro) => {
        this.excluindo = false;
        this.confirmandoExclusao = false;
        this.erro = interpretarErroHttp(erro, { escrita: true, padrao: 'Não foi possível excluir o profissional.' }).mensagem;
        this.cdr.markForCheck();
      },
    });
  }

  labelEnum(valor: string | undefined): string {
    if (!valor) return '-';
    return valor
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letra) => letra.toUpperCase());
  }

  iniciais(nome: string): string {
    const partes = nome.trim().split(/\s+/).filter(Boolean);
    return (
      (partes[0]?.[0] ?? '') + (partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '')
    ).toUpperCase();
  }
}
