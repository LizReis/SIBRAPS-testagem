import { DatePipe } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnInit, Output, HostListener, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, finalize, merge, switchMap, take, timer } from 'rxjs';
import { Notificacao, NotificacaoService, mensagensNotificacao } from '../../services/notificacao-service';
import { UsuarioLogadoDTO, UsuarioLogadoService } from '../../services/usuario-logado-service';

@Component({
  selector: 'app-header',
  imports: [DatePipe, RouterLink],
  templateUrl: './header.html',
  styleUrl: './header.css' })
export class Header implements OnInit {
  @Input() menuAberto = true;
  @Output() menuToggle = new EventEmitter<void>();
  private usuarioLogadoService = inject(UsuarioLogadoService);

  private readonly router = inject(Router);
  private readonly area = viewChild<ElementRef<HTMLElement>>('areaNotificacoes');
  private readonly sino = viewChild<ElementRef<HTMLButtonElement>>('sino');
  private readonly notificacoes = inject(NotificacaoService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy = inject(DestroyRef);
  private readonly atualizar = new Subject<void>();
  readonly caixaAberta = signal(false);
  readonly itens = signal<Notificacao[]>([]);
  readonly erroNotificacoes = signal(false);
  readonly mensagens = mensagensNotificacao;
  userInitials = '';
  userName = '';
  userRole = '';

  avatarColor = '#e8eef8';
  readonly totalNotificacoes = signal<number | null>(null);
  private colors = ['#e8eef8', '#dbeafe', '#e0f2fe', '#eef2ff'];

  ngOnInit(): void {
    this.router.events.pipe(takeUntilDestroyed(this.destroy)).subscribe(evento => {
      if (evento instanceof NavigationStart) this.fecharNotificacoes();
    });
    this.usuarioLogadoService.obterUsuarioLogado().pipe(take(1), takeUntilDestroyed(this.destroy), finalize(() => this.cdr.markForCheck())).subscribe({
      next: (usuario: UsuarioLogadoDTO) => {
        this.userName = usuario.nome;
        this.userRole = this.roleLabel(usuario.tipoUsuario);
        this.userInitials = this.getInitials(usuario.nome);
        this.avatarColor = this.getColor(usuario.nome);
      },
      error: () => { this.userInitials = this.getInitials('Usuário'); this.avatarColor = this.getColor('Usuário'); },
    });
    merge(timer(0, 45000), this.atualizar).pipe(
      switchMap(() => this.notificacoes.listar().pipe(catchError(() => {
        this.erroNotificacoes.set(true);
        return EMPTY;
      }))),
      takeUntilDestroyed(this.destroy),
    ).subscribe(caixa => {
      this.totalNotificacoes.set(caixa.naoLidas);
      this.itens.set(caixa.itens);
      this.erroNotificacoes.set(false);
    });
  }

  abrirNotificacoes(): void {
    this.caixaAberta.update(aberta => !aberta);
    if (this.caixaAberta()) this.atualizar.next();
  }

  fecharNotificacoes(): void { this.caixaAberta.set(false); }

  @HostListener('document:click', ['$event'])
  fecharAoClicarFora(evento: MouseEvent): void {
    if (this.caixaAberta() && evento.target instanceof Node
        && !this.area()?.nativeElement.contains(evento.target)) this.fecharNotificacoes();
  }

  @HostListener('document:keydown.escape', ['$event'])
  fecharComEscape(evento: Event): void {
    if (evento.defaultPrevented || !this.caixaAberta()) return;
    const focoNoCard = this.area()?.nativeElement.contains(document.activeElement);
    this.fecharNotificacoes();
    if (focoNoCard) this.sino()?.nativeElement.focus();
  }

  ler(item: Notificacao, foco?: HTMLElement): void {
    if (item.lida) return;
    this.notificacoes.ler(item.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        if (this.caixaAberta()) foco?.focus();
        this.atualizar.next();
      },
      error: () => this.erroNotificacoes.set(true),
    });
  }

  toggleMenu(): void { this.menuToggle.emit(); }
  private getInitials(name: string): string { return name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0].toUpperCase()).join(''); }
  private getColor(name: string): string { return this.colors[name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % this.colors.length]; }
  private roleLabel(role: string): string { return ({ ADMINISTRADOR: 'Administrador', PROFISSIONAL: 'Profissional', RECEPCAO: 'Recepção' } as Record<string,string>)[role] ?? role; }
}
