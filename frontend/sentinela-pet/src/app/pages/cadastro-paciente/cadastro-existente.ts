import { interpretarErroHttp } from '../../services/erro-http';
import { contratoExperimental } from '../../services/configuracao-contrato';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, EventEmitter, OnDestroy, Output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { merge, Subscription } from 'rxjs';

import {
  CadastroUnicoService,
  DocumentosCadastroUnico,
  IdentidadeCadastralMinima,
} from '../../services/paciente/cadastro-unico-service';

/**
 * Caminho independente para pessoa JA existente, sem usar o POST legado
 * de novo paciente e sem navegar automaticamente ao prontuario clinico.
 * A confirmacao por checkbox e explicita e ocorre APOS a conferencia.
 */
@Component({
  selector: 'app-cadastro-existente',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './cadastro-existente.html',
  styleUrl: './cadastro-existente.css',
})
export class CadastroExistente implements OnDestroy {
  @Output() readonly vinculoConfirmado = new EventEmitter<void>();
  @Output() readonly cadastroNaoLocalizado = new EventEmitter<DocumentosCadastroUnico>();

  readonly documentosForm = new FormGroup({
    cpf: new FormControl('', { nonNullable: true }),
    cns: new FormControl('', { nonNullable: true }),
  });

  buscando = false;
  vinculando = false;
  concluido = false;
  confirmouIdentidade = false;
  identidade: IdentidadeCadastralMinima | null = null;
  erro: string | null = null;

  private documentosConsultados: DocumentosCadastroUnico | null = null;
  private consultaAtual?: Subscription;
  private vinculoAtual?: Subscription;
  private readonly alteracoes: Subscription;

  constructor(
    private readonly cadastro: CadastroUnicoService,
    private readonly cdr: ChangeDetectorRef,
  ) {
    // Dados alterados invalidam a conferencia anterior. Um resultado antigo
    // jamais pode ser confirmado com documentos novos.
    this.alteracoes = merge(
      this.documentosForm.controls.cpf.valueChanges,
      this.documentosForm.controls.cns.valueChanges,
    ).subscribe(() => {
      this.consultaAtual?.unsubscribe();
      this.buscando = false;
      this.identidade = null;
      this.documentosConsultados = null;
      this.confirmouIdentidade = false;
      this.erro = null;
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.alteracoes.unsubscribe();
    this.consultaAtual?.unsubscribe();
    this.vinculoAtual?.unsubscribe();
  }

  conferir(): void {
    if (this.concluido || this.buscando || this.vinculando) return;

    const cpf = this.documentosForm.controls.cpf.value.replace(/\D/g, '');
    const cns = this.documentosForm.controls.cns.value.replace(/\D/g, '');
    this.erro = null;
    this.identidade = null;
    this.confirmouIdentidade = false;
    this.documentosConsultados = null;
    this.cdr.markForCheck();

    if ((!cpf && !cns) || (cpf && cpf.length !== 11) || (cns && cns.length !== 15)) {
      this.erro = 'Informe um CPF de 11 dígitos ou CNS de 15 dígitos para conferir.';
      return;
    }

    const documentos = {
      ...(cpf ? { cpf } : {}),
      ...(cns ? { cns } : {}),
    };
    this.buscando = true;
    this.consultaAtual = this.cadastro.conferirDocumentos(documentos).subscribe({
      next: dados => {
        this.buscando = false;
        if (!dados.nome || !dados.nomeMae || !dados.dataNascimento) {
          this.erro = 'Cadastro com dados incompletos. Solicite revisão cadastral.';
          this.cdr.markForCheck();
          return;
        }
        this.identidade = dados;
        this.documentosConsultados = documentos;
        // HttpClient em Angular zoneless nao notifica a deteccao de mudancas
        // apenas porque uma subscription alterou propriedades do componente.
        this.cdr.markForCheck();
      },
      error: (erro: HttpErrorResponse) => {
        this.buscando = false;
        const resultado = interpretarErroHttp(erro, { padrao: 'Não foi possível conferir o cadastro.' });
        if (erro.status === 404 && erro.error?.code === 'PATIENT_NOT_FOUND') {
          this.erro = 'Cadastro não localizado. Para uma pessoa nova, use o formulário abaixo.';
          this.cadastroNaoLocalizado.emit(documentos);
        } else {
          this.erro = resultado.tipo === 'RESOURCE_NOT_FOUND'
            ? 'Não foi possível confirmar a pesquisa de cadastro. Tente novamente.'
            : resultado.mensagem;
        }
        this.cdr.markForCheck();
      },
    });
  }

  readonly contratoExperimental = contratoExperimental;
  modalidade = '';

  confirmarVinculoLocal(): void {
    if (this.concluido || this.vinculando || this.buscando
        || !this.confirmouIdentidade || !this.identidade || !this.documentosConsultados
        || (contratoExperimental && !this.modalidade)) return;

    const atual = this.documentosForm.getRawValue();
    // Confere novamente se o operador nao alterou os documentos desde a
    // consulta. O servidor faz a mesma verificacao antes do INSERT.
    if ((this.documentosConsultados.cpf ?? '') !== atual.cpf.replace(/\D/g, '')
        || (this.documentosConsultados.cns ?? '') !== atual.cns.replace(/\D/g, '')) {
      this.identidade = null;
      this.documentosConsultados = null;
      this.confirmouIdentidade = false;
      this.erro = 'Os documentos foram alterados. Faça uma nova conferência.';
      this.cdr.markForCheck();
      return;
    }

    this.vinculando = true;
    this.erro = null;
    this.documentosForm.disable({ emitEvent: false });
    this.cdr.markForCheck();
    this.vinculoAtual = this.cadastro.confirmarVinculo({
      ...this.documentosConsultados,
      tipoAcompanhamento: this.modalidade,
      nome: this.identidade.nome,
      nomeMae: this.identidade.nomeMae,
      dataNascimento: this.identidade.dataNascimento,
    }).subscribe({
      next: () => {
        this.vinculando = false;
        this.concluido = true;
        this.cdr.markForCheck();
        this.vinculoConfirmado.emit();
      },
      error: (erro: HttpErrorResponse) => {
        this.vinculando = false;
        this.documentosForm.enable({ emitEvent: false });
        // Exige conferencia nova apos rejeicao do servidor, inclusive se
        // a identidade mudou entre consulta e tentativa de vincular.
        this.identidade = null;
        this.documentosConsultados = null;
        this.confirmouIdentidade = false;
        const resultado = interpretarErroHttp(erro, { escrita: true, padrao: 'Não foi possível conferir o vínculo.' });
        this.erro = resultado.tipo === 'VALIDATION_FAILED' && resultado.campos.length === 0
          ? `Vínculo não realizado. ${resultado.mensagem} Confira novamente os dados do cadastro.`
          : resultado.mensagem;
        this.cdr.markForCheck();
      },
    });
  }
}
