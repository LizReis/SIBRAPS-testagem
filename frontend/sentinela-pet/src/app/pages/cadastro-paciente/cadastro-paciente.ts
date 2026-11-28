import { interpretarErroHttp } from '../../services/erro-http';
import { contratoExperimental } from '../../services/configuracao-contrato';
import { VersoesPacienteLocal } from '../../services/contrato-clinico-local';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { UnidadeSaude, UnidadeSaudeService } from '../../services/unidade-saude-service';
import { ProfissionalService, UsuarioReferencia } from '../../services/profissional/profissional-service';
import { CadastroExistente } from './cadastro-existente';
import { UsuarioLogadoService } from '../../services/usuario-logado-service';
import { DocumentosCadastroUnico } from '../../services/paciente/cadastro-unico-service';

import {
  PacientePayload,
  PacienteService,
} from '../../services/paciente/paciente-service';

enum SexoEnum {
  MASCULINO = 'MASCULINO',
  FEMININO = 'FEMININO',
  INTERSEXO = 'INTERSEXO',
  OUTRO = 'OUTRO',
  NAO_INFORMADO = 'NAO_INFORMADO',
}

enum RacaCorEnum {
  BRANCA = 'BRANCA',
  PRETA = 'PRETA',
  PARDA = 'PARDA',
  AMARELA = 'AMARELA',
  INDIGENA = 'INDIGENA',
  NAO_INFORMADO = 'NAO_INFORMADO',
}

enum TipoAcompanhamento {
  GRUPO_TERAPEUTICO = 'GRUPO_TERAPEUTICO',
  INDIVIDUAL = 'INDIVIDUAL',
  AMBOS = 'AMBOS',
}

enum CapsEnum {
  CAPS_AD = 'CAPS_AD',
  CAPS_I = 'CAPS_I',
  CAPS_II = 'CAPS_II',
}

@Component({
  selector: 'app-cadastro-paciente',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, CadastroExistente],
  templateUrl: './cadastro-paciente.html',
  styleUrl: './cadastro-paciente.css',
})
export class CadastroPaciente implements OnInit {
  readonly estados = [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
    'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
    'SP', 'SE', 'TO',
  ];

  readonly camposIdentificacao = [
    'nome', 'nomeMae', 'dataNascimento', 'sexo', 'racacor', 'situacaoRua',
  ];

  private versoesLocais?: VersoesPacienteLocal;
  get edicaoSomenteCadastral(): boolean { return contratoExperimental && this.modoEdicao; }

  get camposDocumentos(): string[] {
    return ['cpf', 'cns', 'telefone', 'usfReferencia', 'capsReferencia',
      ...(this.edicaoSomenteCadastral ? [] : ['tipoAcompanhamento'])];
  }

  readonly camposEndereco = [
    'endereco.cep', 'endereco.estado', 'endereco.cidade', 'endereco.bairro',
    'endereco.logradouro', 'endereco.numero',
  ];
  sexoOptions = Object.values(SexoEnum);
  racaCorOptions = Object.values(RacaCorEnum);
  tipoAcompanhamentoOptions = Object.values(TipoAcompanhamento);
  capsOptions = Object.values(CapsEnum);

  unidadesSaude: UnidadeSaude[] = [];
  usuariosReferencia: UsuarioReferencia[] = [];

  carregandoUnidades = false;
  usfDoPrimeiroCadastro: number | null = null;
  capsDoPrimeiroCadastro: string | null = null;
  erroUnidades = false;
  carregandoReferencias = false;
  erroReferencias = false;
  carregandoPaciente = false;
  salvando = false;
  cadastroDesatualizado = false;

  erroGeral: string | null = null;
  errosPorCampo: Record<string, string> = {};

  modoEdicao = false;
  idPublico: string | null = null;
  vinculoExistenteConfirmado = false;

  @ViewChild('nomePacienteNovo') private nomePacienteNovo?: ElementRef<HTMLInputElement>;

  iniciarNovoCadastro(documentos: DocumentosCadastroUnico): void {
    const { cpf, cns } = this.pacienteForm.controls;
    if (documentos.cpf && !cpf.value) {
      cpf.setValue(documentos.cpf);
      this.aplicarMascaraCpf();
    }
    if (documentos.cns && !cns.value) cns.setValue(documentos.cns);
    this.nomePacienteNovo?.nativeElement.focus();
    this.cdr.markForCheck();
  }

  onVinculoExistenteConfirmado(): void {
    this.vinculoExistenteConfirmado = true;
    this.erroGeral = null;
    this.errosPorCampo = {};
    this.cdr.markForCheck();
  }

  pacienteForm = new FormGroup({
    nome: new FormControl('', Validators.required),

    nomeMae: new FormControl('', Validators.required),

    dataNascimento: new FormControl('', Validators.required),

    sexo: new FormControl('', Validators.required),

    racacor: new FormControl('', Validators.required),

    cns: new FormControl('', Validators.required),

    cpf: new FormControl('', Validators.required),

    telefone: new FormControl('', Validators.required),

    usfReferencia: new FormControl<UnidadeSaude | null>(null, Validators.required),

    capsReferencia: new FormControl('', Validators.required),

    situacaoRua: new FormControl<boolean | null>(null, Validators.required),

    tipoAcompanhamento: new FormControl('', Validators.required),
    profissionalReferenciaId: new FormControl<string | null>(null),

    endereco: new FormGroup({
      cidade: new FormControl('', Validators.required),

      estado: new FormControl('', Validators.required),

      bairro: new FormControl('', Validators.required),

      logradouro: new FormControl('', Validators.required),

      numero: new FormControl('', Validators.required),

      complemento: new FormControl(''),

      cep: new FormControl('', Validators.required),
    }),
  });

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private unidadeSaudeService: UnidadeSaudeService,
    private pacienteService: PacienteService,
    private profissionalService: ProfissionalService,
    private readonly cdr: ChangeDetectorRef,
    private readonly usuarioLogado: UsuarioLogadoService,
  ) {}

  ngOnInit(): void {
    this.idPublico = this.route.snapshot.paramMap.get('id');
    this.modoEdicao = !!this.idPublico;

    this.carregarUnidadesSaude();
    if (contratoExperimental && !this.modoEdicao) {
      this.usuarioLogado.obterUsuarioLogado().subscribe({
        next: usuario => {
          if (usuario.unidadeAtuacao === 'USF') {
            this.usfDoPrimeiroCadastro = usuario.usfAtuacaoId ?? usuario.usfAtuacao?.id ?? null;
            this.preencherUsfDoPrimeiroCadastro();
          } else if (Object.hasOwn(CapsEnum, usuario.unidadeAtuacao)) {
            this.capsDoPrimeiroCadastro = usuario.unidadeAtuacao;
            this.pacienteForm.controls.capsReferencia.setValue(usuario.unidadeAtuacao);
          }
          this.cdr.markForCheck();
        },
        error: () => {
          this.erroGeral = 'Não foi possível consultar sua unidade de atuação.';
          this.cdr.markForCheck();
        },
      });
    }
    if (this.edicaoSomenteCadastral) {
      this.pacienteForm.controls.tipoAcompanhamento.disable();
      this.pacienteForm.controls.profissionalReferenciaId.disable();
    } else {
      this.carregarReferencias();
    }
    this.pacienteForm.controls.situacaoRua.valueChanges.subscribe((rua) => {
      this.atualizarValidadoresEndereco(rua === true);
    });
  }

  carregarReferencias(): void {
    this.carregandoReferencias = true;
    this.erroReferencias = false;
    this.cdr.markForCheck();
    this.profissionalService.listarElegiveisParaReferencia().subscribe({
      next: usuarios => {
        this.usuariosReferencia = usuarios;
        this.carregandoReferencias = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.erroReferencias = true;
        this.carregandoReferencias = false;
        this.cdr.markForCheck();
      },
    });
  }

  carregarUnidadesSaude(): void {
    if (this.carregandoUnidades) return;
    this.carregandoUnidades = true;
    this.erroUnidades = false;
    this.cdr.markForCheck();

    this.unidadeSaudeService.listarUnidades().subscribe({
      next: (unidades) => {
        this.unidadesSaude = unidades;
        this.preencherUsfDoPrimeiroCadastro();
        this.carregandoUnidades = false;
        this.cdr.markForCheck();

        // Só carrega os dados do paciente depois que as unidades estiverem
        // disponíveis, para conseguir casar o objeto certo no select.
        if (this.modoEdicao && this.idPublico) {
          this.carregarPaciente(this.idPublico);
        }
      },

      error: () => {
        this.erroUnidades = true;
        this.carregandoUnidades = false;
        this.cdr.markForCheck();
      },
    });
  }

  private preencherUsfDoPrimeiroCadastro(): void {
    if (this.usfDoPrimeiroCadastro === null) return;
    const unidade = this.unidadesSaude.find(item => item.id === this.usfDoPrimeiroCadastro);
    if (unidade) this.pacienteForm.controls.usfReferencia.setValue(unidade);
  }

  carregarPaciente(idPublico: string): void {
    this.carregandoPaciente = true;
    this.erroGeral = null;
    this.cdr.markForCheck();

    this.pacienteService.buscarPorId(idPublico).subscribe({
      next: (paciente) => {
        this.versoesLocais = paciente.local;
        this.cadastroDesatualizado = false;
        const unidadeCorrespondente =
          this.unidadesSaude.find((u) => u.id === paciente.usfReferencia?.id) ?? null;

        this.pacienteForm.patchValue({
          nome: paciente.nome,
          nomeMae: paciente.nomeMae,
          dataNascimento: paciente.dataNascimento,
          sexo: paciente.sexo,
          racacor: paciente.racacor,
          cns: paciente.cns,
          cpf: paciente.cpf,
          telefone: paciente.telefone,
          usfReferencia: unidadeCorrespondente,
          capsReferencia: paciente.capsReferencia,
          situacaoRua: paciente.situacaoRua,
          tipoAcompanhamento: paciente.tipoAcompanhamento,
          profissionalReferenciaId: paciente.profissionalReferencia?.idPublico ?? null,
          endereco: {
            cidade: paciente.endereco?.cidade ?? '',
            estado: paciente.endereco?.estado ?? '',
            bairro: paciente.endereco?.bairro ?? '',
            logradouro: paciente.endereco?.logradouro ?? '',
            numero: paciente.endereco?.numero ?? '',
            complemento: paciente.endereco?.complemento ?? '',
            cep: paciente.endereco?.cep ?? '',
          },
        });

        // Reaplica as máscaras visuais em cima dos valores já carregados
        this.aplicarMascaraCpf();
        this.aplicarMascaraTelefone();
        this.aplicarMascaraCep();

        this.carregandoPaciente = false;
        this.cdr.markForCheck();
      },

      error: (erro) => {
        this.erroGeral = interpretarErroHttp(erro, { padrao: 'Não foi possível carregar os dados do paciente.' }).mensagem;
        this.carregandoPaciente = false;
        this.cdr.markForCheck();
      },
    });
  }

  salvarPaciente(): void {
    // Um vinculo confirmado nao pode acionar acidentalmente o POST legado
    // de novo paciente. A tela clinica continua protegida pelo escopo antigo.
    if (this.salvando || this.carregandoPaciente || this.cadastroDesatualizado
        || (this.vinculoExistenteConfirmado && !this.modoEdicao)) return;
    this.erroGeral = null;
    this.errosPorCampo = {};

    if (this.pacienteForm.invalid) {
      this.pacienteForm.markAllAsTouched();
      this.cdr.markForCheck();
      setTimeout(() => document.querySelector<HTMLElement>('#form-novo-paciente .ng-invalid:not(form)')?.focus());
      return;
    }

    this.salvando = true;

    const formValue = this.pacienteForm.getRawValue();

    const paciente: PacientePayload = {
      nome: formValue.nome?.trim() ?? '',

      nomeMae: formValue.nomeMae?.trim() ?? '',

      dataNascimento: formValue.dataNascimento ?? '',

      sexo: formValue.sexo ?? '',

      racacor: formValue.racacor ?? '',

      cns: this.somenteNumeros(formValue.cns),

      cpf: this.somenteNumeros(formValue.cpf),

      telefone: this.somenteNumeros(formValue.telefone),

      usfReferencia: formValue.usfReferencia!,

      capsReferencia: formValue.capsReferencia ?? '',

      situacaoRua: formValue.situacaoRua ?? false,

      tipoAcompanhamento: formValue.tipoAcompanhamento ?? '',
      profissionalReferenciaId: formValue.profissionalReferenciaId || null,
      endereco: (formValue.situacaoRua ? null : {
        cidade: formValue.endereco?.cidade?.trim() ?? '',

        estado: formValue.endereco?.estado?.trim().toUpperCase() ?? '',

        bairro: formValue.endereco?.bairro?.trim() ?? '',

        logradouro: formValue.endereco?.logradouro?.trim() ?? '',

        numero: formValue.endereco?.numero?.trim() ?? '',

        complemento: formValue.endereco?.complemento?.trim() ?? '',

        cep: this.somenteNumeros(formValue.endereco?.cep),
      }),
    };

    const request$ = this.modoEdicao
      ? this.pacienteService.atualizarPaciente(this.idPublico!, paciente, this.versoesLocais)
      : this.pacienteService.cadastrarPaciente(paciente);

    request$.subscribe({
      next: cadastro => {
        this.salvando = false;

        if (cadastro && 'vinculo' in cadastro) {
          this.router.navigate(['/pacientes/detalhes', cadastro.paciente], { queryParams: { vinculo: cadastro.vinculo } });
        } else if (this.modoEdicao) {
          this.router.navigate(['/pacientes/detalhes', this.idPublico]);
        } else {
          this.router.navigate(['/pacientes']);
        }
      },

      error: (erro: HttpErrorResponse) => {
        this.salvando = false;
        this.tratarErro(erro);
      },
    });
  }

  atualizarValidadoresEndereco(situacaoRua: boolean): void {
    const endereco = this.pacienteForm.controls.endereco;

    ['cidade', 'estado', 'bairro', 'logradouro', 'numero', 'cep'].forEach((nome) => {
      const controle = endereco.get(nome);

      if (situacaoRua) {
        controle?.clearValidators();
        controle?.setErrors(null);
        controle?.markAsUntouched();
      } else {
        controle?.setValidators(Validators.required);
      }

      controle?.updateValueAndValidity({ emitEvent: false });
    });
  }

  get progresso(): number {
    const camposObrigatorios = [
      ...this.camposIdentificacao,
      ...this.camposDocumentos,
      ...(this.pacienteForm.controls.situacaoRua.value === true
        ? []
        : this.camposEndereco),
    ];
    const preenchidos = camposObrigatorios.filter((campo) =>
      this.controlePreenchido(campo));

    return Math.round((preenchidos.length / camposObrigatorios.length) * 100);
  }

  estadoSecao(campos: string[]): string {
    const preenchidos = campos.filter((campo) => this.controlePreenchido(campo)).length;

    if (preenchidos === 0) return 'Incompleto';
    if (preenchidos === campos.length) return 'Concluído';
    return 'Em preenchimento';
  }

  get estadoEndereco(): string {
    return this.pacienteForm.controls.situacaoRua.value === true
      ? 'Concluído'
      : this.estadoSecao(this.camposEndereco);
  }

  private controlePreenchido(caminho: string): boolean {
    const control = this.pacienteForm.get(caminho);

    if (!control || control.invalid) return false;

    const valor = control.value;
    if (typeof valor === 'boolean') return true;
    if (typeof valor === 'string') return valor.trim().length > 0;
    return valor !== null && valor !== undefined;
  }

  private tratarErro(erro: HttpErrorResponse): void {
    const resultado = interpretarErroHttp(erro, { escrita: true, padrao: 'Não foi possível salvar os dados do paciente.' });
    for (const campo of resultado.campos) {
      if (this.pacienteForm.get(campo.fieldName)) this.errosPorCampo[campo.fieldName] = campo.message;
    }
    this.erroGeral = resultado.mensagem;
    this.cadastroDesatualizado = this.modoEdicao && (resultado.tipo === 'STALE_VERSION' || erro.status === 0 || erro.status >= 500);
    this.marcarCamposComoTocados();
    this.cdr.markForCheck();
  }

  private marcarCamposComoTocados(): void {
    Object.keys(this.errosPorCampo).forEach((campo) => {
      const control = this.pacienteForm.get(campo);
      control?.markAsTouched();
    });
  }

  cancelar(): void {
    if (this.salvando) return;
    if (this.modoEdicao && this.idPublico) {
      this.router.navigate(['/pacientes/detalhes', this.idPublico]);
    } else {
      this.router.navigate(['/pacientes']);
    }
  }

  somenteNumerosCampo(campo: string, limite?: number): void {
    const control = this.pacienteForm.get(campo);

    if (!control) return;

    let valor = this.somenteNumeros(control.value);

    if (limite) {
      valor = valor.slice(0, limite);
    }

    control.setValue(valor, { emitEvent: false });
  }

  aplicarMascaraCpf(): void {
    const control = this.pacienteForm.get('cpf');

    if (!control) return;

    let valor = this.somenteNumeros(control.value).slice(0, 11);

    valor = valor.replace(/^(\d{3})(\d)/, '$1.$2');
    valor = valor.replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3');
    valor = valor.replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');

    control.setValue(valor, { emitEvent: false });
  }

  aplicarMascaraTelefone(): void {
    const control = this.pacienteForm.get('telefone');

    if (!control) return;

    let valor = this.somenteNumeros(control.value).slice(0, 11);

    if (valor.length <= 10) {
      valor = valor.replace(/^(\d{2})(\d)/, '($1) $2');
      valor = valor.replace(/(\d{4})(\d)/, '$1-$2');
    } else {
      valor = valor.replace(/^(\d{2})(\d)/, '($1) $2');
      valor = valor.replace(/(\d{5})(\d)/, '$1-$2');
    }

    control.setValue(valor, { emitEvent: false });
  }

  aplicarMascaraCep(): void {
    const control = this.pacienteForm.get('endereco.cep');

    if (!control) return;

    let valor = this.somenteNumeros(control.value).slice(0, 8);

    valor = valor.replace(/^(\d{5})(\d)/, '$1-$2');

    control.setValue(valor, { emitEvent: false });
  }

  campoInvalido(campo: string): boolean {
    const control = this.pacienteForm.get(campo);

    return !!control && control.invalid && (control.touched || control.dirty);
  }

  mensagemErro(campo: string, mensagemPadrao: string): string {
    return this.errosPorCampo[campo] ?? mensagemPadrao;
  }

  labelEnum(valor: string): string {
    return valor
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letra) => letra.toUpperCase());
  }

  private somenteNumeros(valor: unknown): string {
    return String(valor ?? '').replace(/\D/g, '');
  }
}
