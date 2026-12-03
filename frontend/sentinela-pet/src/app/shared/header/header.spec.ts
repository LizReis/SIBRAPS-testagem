import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { provideRouter } from '@angular/router';
import { NotificacaoService } from '../../services/notificacao-service';
import { UsuarioLogadoService } from '../../services/usuario-logado-service';
import { Header } from './header';

describe('Header', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        { provide: UsuarioLogadoService, useValue: { obterUsuarioLogado: () => of({ idPublico: 'admin-teste', nome: 'Admin Teste', email: 'admin@test.local', tipoUsuario: 'ADMINISTRADOR', unidadeAtuacao: 'CAPS_I' }) } },
        provideRouter([]),
        { provide: NotificacaoService, useValue: { listar: () => of({ naoLidas: 2, itens: [] }) } },
      ],
    }).compileComponents();
  });

  it('should create e renderizar usuário e notificações simulados', async () => {
    const fixture = TestBed.createComponent(Header);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.notification-button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.notification-button').getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('.profile-info')?.textContent).toContain('Admin Teste');
    expect(fixture.nativeElement.querySelector('.notification-badge')?.textContent).toContain('2');
  });
});
