import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { PacienteService } from '../../services/paciente/paciente-service';
import { HistoricoPaciente } from './historico-paciente';

describe('HistoricoPaciente', () => {
  let fixture: ComponentFixture<HistoricoPaciente>;
  const navigate = vi.fn();
  const buscarHistorico = vi.fn();

  beforeEach(async () => {
    buscarHistorico.mockClear();
    navigate.mockClear();
    buscarHistorico.mockReturnValue(of({
      idPublico: 'paciente-publico', nomePaciente: 'Paciente', statusPaciente: 'ATIVO',
      classificacaoAtual: 'VERDE', tipoAcompanhamento: 'INDIVIDUAL', quantidadeFaltasAtual: 0,
      totalConsultasAgendadas: 0, totalPresencas: 0, totalFaltas: 0, totalRemarcacoes: 0,
      totalGruposTerapeuticos: 0, totalRegistrosBuscaAtiva: 0, eventos: [],
    }));
    await TestBed.configureTestingModule({
      imports: [HistoricoPaciente],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: of({ get: () => 'paciente-publico' }), queryParamMap: of({ get: () => null }) } },
        { provide: Router, useValue: { navigate } },
        { provide: PacienteService, useValue: { buscarHistorico } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HistoricoPaciente);
  });

  it('carrega o histórico usando o idPublico da rota', () => {
    fixture.detectChanges();
    expect(buscarHistorico).toHaveBeenCalledWith('paciente-publico');
    expect(fixture.nativeElement.textContent).toContain('Nenhum evento foi registrado');
  });

  it('exibe erro e permite tentar novamente', () => {
    buscarHistorico.mockReturnValueOnce(throwError(() => new Error('falha')));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Não foi possível carregar');
    fixture.nativeElement.querySelector('.btn-primario').click();
    expect(buscarHistorico).toHaveBeenCalledTimes(2);
  });

  it('distingue presença inconclusiva e totais nulos de ausência comprovada', () => {
    const base={idPublico:'paciente-publico',nomePaciente:'Paciente',statusPaciente:'ATIVO',classificacaoAtual:null,
      tipoAcompanhamento:'INDIVIDUAL',quantidadeFaltasAtual:null,totalConsultasAgendadas:1,totalPresencas:null,totalFaltas:null,
      totalRemarcacoes:0,totalGruposTerapeuticos:0,totalRegistrosBuscaAtiva:0,eventos:[],historicoLocalRequerConferencia:true};
    buscarHistorico.mockReturnValue(of({...base,ultimaPresencaConclusiva:false}));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Não confirmada');
    expect(fixture.nativeElement.textContent).toContain('Não confirmado');
    expect(fixture.nativeElement.textContent).not.toContain('Nenhuma presença comprovada');
    expect(fixture.componentInstance.ultimaPresenca({...base,ultimaPresencaConclusiva:true})).toBe('Nenhuma presença comprovada');
  });
  it('mostra situação e motivo do encerramento preservando a descrição', () => {
    fixture.detectChanges();
    const componente = fixture.componentInstance;
    const evento = { id: 1, tipo: 'SITUACAO_ATUALIZADA', ocorridoEm: '2026-11-24T12:00:00', titulo: 'Situação',
      descricao: 'Encerramento local: ATIVO -> TRANSFERIDO. Motivo: TRANSFERENCIA_OUTRA_UNIDADE. Descrição sintética.' };
    expect(componente.descricaoEvento(evento)).toBe(
      'Encerramento local de Ativo para Transferido. Motivo: Transferência para outra unidade. Descrição sintética.');
    const nota = 'Acompanhamento local registrado anteriormente.';
    expect(componente.descricaoEvento({ ...evento, descricao: nota })).toBe(nota);
  });

  it('organiza participações abaixo da linha do tempo e conserva ressalvas de frequência', () => {
    fixture.detectChanges();
    const componente = fixture.componentInstance;
    componente.historico = { ...componente.historico!, sessoesLocais: [
      { sessao: 1, grupo: 1, tema: 'Grupo de acolhimento', data: '2026-11-24', hora: '09:15:00',
        status: 'REALIZADA', frequencia: 'PRESENTE', desconsiderado: true },
      { sessao: 2, grupo: 2, tema: 'Grupo de convivência', data: '2026-11-26', hora: '13:30:00',
        status: 'CANCELADA', frequencia: null },
    ] };
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();

    const lista = fixture.nativeElement.querySelector('.participacoes');
    expect(lista.closest('section').previousElementSibling.getAttribute('aria-labelledby')).toBe('timeline-titulo');
    const [realizada, cancelada] = lista.querySelectorAll('li');
    expect(realizada.textContent).toContain('Grupo de acolhimento');
    expect(realizada.textContent).toContain('24/11/2026');
    expect(realizada.textContent).toContain('09:15');
    expect(realizada.textContent).toContain('Presente');
    expect(realizada.textContent).toContain('Frequência desconsiderada por resolução');
    expect(cancelada.textContent).toContain('Sem frequência confirmada');
  });

  it('limpa histórico anterior quando atualização é recusada',()=>{
    fixture.detectChanges();
    buscarHistorico.mockReturnValue(throwError(()=>new Error('falha')));
    fixture.componentInstance.carregarHistorico();
    expect(fixture.componentInstance.historico).toBeNull();
  });
});