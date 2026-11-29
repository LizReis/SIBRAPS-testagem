import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Auditoria } from './auditoria';

describe('Auditoria', () => {
  const evento = { id: 'evento-teste', tipoEvento: 'ENCAMINHAMENTO_ALERTA', ocorridoEm: '2026-11-28T12:00:00Z',
    perfil: 'PROFISSIONAL', destino: 'Equipe local', descricao: 'Encaminhamento sintético' };
  let fixture: ComponentFixture<Auditoria>;
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn().mockReturnValue(of({ content: [evento], totalPages: 2 }));
    TestBed.configureTestingModule({ imports: [Auditoria], providers: [provideRouter([]), { provide: HttpClient, useValue: { get } }] });
    fixture = TestBed.createComponent(Auditoria);
    fixture.detectChanges();
  });

  it('lista a trilha existente e permite abrir detalhes e paginar', () => {
    expect(get).toHaveBeenCalledWith('/api/auditoria/busca-ativa', { params: { pagina: 0 } });
    expect(fixture.nativeElement.querySelector('details summary').textContent).toContain('Encaminhamento');
    expect(fixture.nativeElement.querySelector('details dl').textContent).toContain('Equipe local');
    fixture.componentInstance.carregar(1);
    expect(get).toHaveBeenLastCalledWith('/api/auditoria/busca-ativa', { params: { pagina: 1 } });
  });

  it('limpa registros anteriores quando a consulta falha', () => {
    get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    fixture.componentInstance.carregar(1);
    expect(fixture.componentInstance.eventos).toBeUndefined();
    expect(fixture.componentInstance.erro).toBeTruthy();
  });

  it('consulta ocorrências de entrega somente por data informada', () => {
    const componente = fixture.componentInstance;
    componente.consultarOcorrencias();
    expect(get).toHaveBeenCalledTimes(1);
    componente.dia = '2026-11-28';
    get.mockReturnValueOnce(of([]));
    componente.consultarOcorrencias();
    expect(get).toHaveBeenLastCalledWith('/api/auditoria/rf26/ocorrencias', { params: { dia: '2026-11-28' } });
    expect(componente.ocorrencias).toEqual([]);
  });
});
