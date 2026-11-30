import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { AgendamentoPaciente, PacienteDetalhe, PacienteService } from '../../services/paciente/paciente-service';
import { UsuarioLogadoDTO, UsuarioLogadoService } from '../../services/usuario-logado-service';
import { AgendamentosPaciente } from './agendamentos-paciente';

describe('AgendamentosPaciente em zoneless', () => {
  it('apresenta resposta válida, erro e permissões sem interação e descarta consultas obsoletas', async () => {
    const params = new BehaviorSubject(convertToParamMap({ id: 'anterior' }));
    const query = new BehaviorSubject(convertToParamMap({ vinculo: 'vinculo-local' }));
    const cargaAnterior = new Subject<PacienteDetalhe>();
    const cargaAtual = new Subject<PacienteDetalhe>();
    const agendaAnterior = new Subject<AgendamentoPaciente[]>();
    const agendaAtual = new Subject<AgendamentoPaciente[]>();
    const cargaErro = new Subject<PacienteDetalhe>();
    const agendaErro = new Subject<AgendamentoPaciente[]>();
    const conta = new Subject<UsuarioLogadoDTO>();
    const detalhe = (nome: string) => ({ paciente: {
      nome, statusPaciente: 'ATIVO', tipoAcompanhamento: 'INDIVIDUAL', local: { vinculo: 'vinculo-local' },
    } }) as PacienteDetalhe;
    TestBed.configureTestingModule({
      imports: [AgendamentosPaciente],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query } },
        { provide: UsuarioLogadoService, useValue: { obterUsuarioLogado: () => conta } },
        { provide: PacienteService, useValue: {
          buscarDetalhe: (id: string) => id === 'anterior' ? cargaAnterior : id === 'atual' ? cargaAtual : cargaErro,
          listarAgendamentos: (id: string) => ({ anterior: agendaAnterior, atual: agendaAtual }[id] ?? agendaErro),
        } },
      ],
    });
    const fixture = TestBed.createComponent(AgendamentosPaciente);
    const tela: HTMLElement = fixture.nativeElement;
    await fixture.whenStable();
    expect(tela.textContent).toContain('Carregando agendamentos');
    params.next(convertToParamMap({ id: 'atual' }));
    expect(agendaAnterior.observed).toBe(false);
    expect(cargaAnterior.observed).toBe(false);

    cargaAtual.next(detalhe('Pessoa Sintética Atual'));
    cargaAtual.complete();
    agendaAtual.next([{
      id: 7, dataAgendamento: '2026-11-25', horaAtendimento: '09:00',
      nomeProfissional: 'Clínico Sintético', situacaoReserva: 'AGENDADA',
    } as AgendamentoPaciente]);
    agendaAtual.complete();
    cargaAnterior.next(detalhe('Resposta obsoleta'));
    conta.next({ tipoUsuario: 'PROFISSIONAL' } as UsuarioLogadoDTO);
    await fixture.whenStable();
    expect(tela.querySelector('h1')?.textContent).toContain('Pessoa Sintética Atual');
    expect(tela.querySelector('tbody')?.textContent).toContain('Clínico Sintético');
    expect(tela.textContent).toContain('Novo atendimento');
    expect(tela.textContent).not.toContain('Resposta obsoleta');
    expect(tela.textContent).not.toContain('Carregando');

    params.next(convertToParamMap({ id: 'falha' }));
    agendaErro.error(new HttpErrorResponse({ status: 503 }));
    await fixture.whenStable();
    expect(tela.querySelector('[role=alert]')?.textContent).toContain('Não foi possível carregar');
    expect(tela.querySelector('tbody')).toBeNull();
  });
});
