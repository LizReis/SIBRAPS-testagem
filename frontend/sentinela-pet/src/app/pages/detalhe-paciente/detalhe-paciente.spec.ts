import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, map, of, Subject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

import { PacienteDetalhe, PacienteService } from '../../services/paciente/paciente-service';
import { UsuarioLogadoService } from '../../services/usuario-logado-service';
import { RegistroObitoService } from '../../services/registro-obito-service';
import { DetalhePaciente } from './detalhe-paciente';

describe('DetalhePaciente', () => {
  let component: DetalhePaciente;
  let fixture: ComponentFixture<DetalhePaciente>;
  const detalhe: PacienteDetalhe = {
    paciente: {
      idPublico: 'id-publico-correto', nome: 'Paciente', nomeMae: 'Mãe', dataNascimento: '2000-01-01',
      sexo: 'FEMININO', racacor: 'PARDA', cns: '1', cpf: '1', telefone: '1', situacaoRua: false,
      tipoAcompanhamento: 'INDIVIDUAL', endereco: null, usfReferencia: null, capsReferencia: 'CAPS_I',
    },
    classificacaoRisco: null,
    atencaoNecessaria: '',
  };
  const perfil = new BehaviorSubject('RECEPCAO');
  const buscarDetalhe = vi.fn(() => of(detalhe));
  const registrarBuscaAtiva = vi.fn(() => of<void>(undefined));

  const inativarPaciente = vi.fn(() => of<void>(undefined));
  const encerrar = vi.fn(() => of<void>(undefined));

  beforeEach(async () => {
    perfil.next('RECEPCAO');
    inativarPaciente.mockClear();
    encerrar.mockClear();
    buscarDetalhe.mockClear();
    registrarBuscaAtiva.mockReset().mockReturnValue(of<void>(undefined));
    await TestBed.configureTestingModule({
      imports: [DetalhePaciente],
      providers: [
        provideRouter([]),
        { provide: RegistroObitoService, useValue: { detalhe: () => of({ atual: null, solicitacoes: [], auditoriaLocal: [] }) } },
        { provide: ActivatedRoute, useValue: { paramMap: of({ get: () => 'id-publico-correto' }), queryParamMap: of({ get: () => null }) } },
        { provide: PacienteService, useValue: { buscarDetalhe, registrarBuscaAtiva, inativarPaciente, encerrar } },
        { provide: UsuarioLogadoService, useValue: { obterUsuarioLogado: () => perfil.pipe(map(tipoUsuario => ({ tipoUsuario }))) } },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(DetalhePaciente);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
  
  it.each([
    ['ADMINISTRADOR', ['Voltar', 'Editar Cadastro', 'Configurar vínculo', 'Inativar vínculo']],
    ['PROFISSIONAL', ['Voltar', 'Editar Cadastro', 'Encerrar acompanhamento']],
  ])('exibe apenas as ações do vínculo ativo para %s', async (tipo, esperadas) => {
    perfil.next(tipo);
    component.detalhe = { ...detalhe, paciente: { ...detalhe.paciente, statusPaciente: 'ATIVO' } };
    await fixture.whenStable();

    const acoes: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.head-actions a, .head-actions button'));
    expect(acoes.map(acao => acao.textContent?.trim())).toEqual(esperadas);
    expect(acoes.at(-1)?.classList.contains('danger')).toBe(true);
  });

  it('não registra busca ativa por recepção mesmo com chamada direta', () => {
    component.detalhe = { ...detalhe, paciente: { ...detalhe.paciente, statusPaciente: 'ATIVO' }, classificacaoRisco: 'VERMELHO' };
    component.modal = 'busca'; component.descricao = 'Registro sintético';
    component.registrar();
    expect(registrarBuscaAtiva).not.toHaveBeenCalled();
  });
  it('bloqueia duplicidade, fechamento durante envio e reenvio de versão recusada', () => {
    component.detalhe = { ...detalhe, paciente: { ...detalhe.paciente, statusPaciente: 'ATIVO' }, classificacaoRisco: 'VERMELHO' };
    component.podeGerenciar = true; component.abrirBuscaAtiva(); component.descricao = 'Registro sintético';
    const resposta = new Subject<void>(); registrarBuscaAtiva.mockReturnValueOnce(resposta.asObservable());
    component.registrar(); component.registrar(); component.escape();
    expect(registrarBuscaAtiva).toHaveBeenCalledOnce(); expect(component.modal).toBe('busca');
    resposta.error(new HttpErrorResponse({status:422,error:{code:'STALE_VERSION'}}));
    component.registrar(); expect(registrarBuscaAtiva).toHaveBeenCalledOnce(); expect(component.vinculoDesatualizado).toBe(true);
  });
  it('limpa detalhe antigo durante nova leitura e após falha', () => {
    const resposta = new Subject<PacienteDetalhe>(); buscarDetalhe.mockReturnValueOnce(resposta.asObservable());
    component.carregar(); expect(component.carregando).toBe(true); expect(component.detalhe).toBeUndefined();
    resposta.error(new HttpErrorResponse({status:503}));
    expect(component.detalhe).toBeUndefined(); expect(component.carregando).toBe(false); expect(component.erro).toBeTruthy();
  });
  it('exige opção válida e usa o comando de encerramento correspondente', () => {
    const local = { vinculo: 'vinculo-local', versao: 2, versaoCadastro: 1 };
    component.detalhe = { ...detalhe, paciente: { ...detalhe.paciente, statusPaciente: 'ATIVO', local } };
    component.podeAdministrar = true;
    component.abrirAcaoAdministrativa('inativar');

    for (const motivo of ['', 'MOTIVO_INVALIDO', 'OUTRO']) {
      component.motivoInativacao = motivo;
      component.descricaoInativacao = '  ';
      expect(component.motivoInativacaoValido).toBe(false);
      component.salvarAcaoAdministrativa();
    }
    expect(encerrar).not.toHaveBeenCalled();
    expect(inativarPaciente).not.toHaveBeenCalled();

    component.descricaoInativacao = '  Motivo sintético registrado.  ';
    component.salvarAcaoAdministrativa();
    expect(encerrar).toHaveBeenCalledWith('id-publico-correto', 'OUTRO', 'Motivo sintético registrado.', local);

    component.detalhe = { ...detalhe, paciente: { ...detalhe.paciente, statusPaciente: 'ATIVO', local } };
    component.abrirAcaoAdministrativa('inativar');
    expect(component.motivoInativacao).toBe('');
    component.motivoInativacao = 'INATIVO';
    component.salvarAcaoAdministrativa();
    expect(inativarPaciente).toHaveBeenCalledWith('id-publico-correto', local);
  });

  it('abre o histórico do paciente carregado pelo idPublico', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    component.abrirHistoricoPaciente();
    expect(buscarDetalhe).toHaveBeenCalledWith('id-publico-correto');
    expect(navigate).toHaveBeenCalledWith([
      '/pacientes/detalhes', 'id-publico-correto', 'historico',
    ], { queryParams: { vinculo: undefined } });
  });
});
