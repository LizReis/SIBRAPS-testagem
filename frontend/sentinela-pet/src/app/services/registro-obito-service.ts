import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { raizClinica } from './configuracao-contrato';

export type FonteObito = 'FAMILIAR' | 'DOCUMENTO' | 'INSTITUCIONAL' | 'OUTRA';
export type DecisaoObito = 'APROVAR' | 'REJEITAR';
export type DecisaoFrequenciaObito = 'DESCONSIDERAR' | 'REVERTER';

export const fontesObito: Record<FonteObito, string> = {
  FAMILIAR: 'Comunicação familiar',
  DOCUMENTO: 'Documento comprobatório',
  INSTITUCIONAL: 'Comunicação institucional',
  OUTRA: 'Outra fonte',
};

export const rotulosObito = {
  PENDENTE: 'Pendente', APROVADO: 'Aprovada', REJEITADO: 'Rejeitada',
  SUPERADO: 'Encerrada por confirmação administrativa', CONFIRMADO: 'Óbito confirmado',
  CORRIGIDO: 'Registro de óbito corrigido', DESCONSIDERADA: 'Contribuição desconsiderada',
  SEM_EFEITO: 'Sem efeito após correção do óbito',
} as const;

interface VinculoObito { id: string; paciente: string; vinculo: string; nome: string; }
export interface SolicitacaoObito extends VinculoObito {
  dataObito: string | null;
  fonte: FonteObito;
  descricaoFonte: string | null;
  solicitante: string;
  solicitadaEm: string;
  situacao: 'PENDENTE' | 'APROVADO' | 'REJEITADO' | 'SUPERADO';
  justificativa: string;
  justificativaDecisao: string | null;
  decididaEm: string | null;
}
export interface FrequenciaObito extends VinculoObito {
  fonte: 'ATENDIMENTO_INDIVIDUAL' | 'SESSAO_GRUPO';
  registro: number;
  sessao: number | null;
  dataOcorrencia: string;
  frequenciaOriginal: 'PRESENTE' | 'FALTOU';
  situacao: 'PENDENTE' | 'DESCONSIDERADA' | 'SEM_EFEITO';
  justificativaDecisao: string | null;
  decididaEm: string | null;
}
export interface DetalheObito {
  atual: { id: string; dataObito: string | null; registradoEm: string } | null;
  solicitacoes: SolicitacaoObito[];
  auditoriaLocal: {
    id: string; operacao: 'CONFIRMADO' | 'CORRIGIDO'; responsavel: string;
    registradoEm: string; dataObito: string | null; justificativa: string;
  }[];
}
export interface DadosObito {
  requisicao: string;
  dataObito: string | null;
  dataDesconhecida: boolean;
  fonte: FonteObito;
  descricaoFonte: string | null;
  justificativa: string;
  confirmouEfeitos: boolean;
}

@Injectable({ providedIn: 'root' })
export class RegistroObitoService {
  private readonly http = inject(HttpClient);

  detalhe(paciente: string) {
    return this.http.get<DetalheObito>(`${raizClinica}/pacientes/${paciente}/obito`);
  }

  registrar(paciente: string, vinculo: string, dados: DadosObito) {
    return this.http.post<void>(this.url(paciente, vinculo), dados);
  }

  corrigir(paciente: string, vinculo: string, registro: string, justificativa: string, confirmouEfeitos: boolean) {
    return this.http.post<void>(`${this.url(paciente, vinculo)}/correcao`, { registro, justificativa, confirmouEfeitos });
  }

  solicitacoes(pagina: number) {
    return this.http.get<SolicitacaoObito[]>(`${raizClinica}/pendencias/obito/solicitacoes`, { params: { pagina } });
  }

  frequencias(pagina: number) {
    return this.http.get<FrequenciaObito[]>(`${raizClinica}/pendencias/obito/frequencias`, { params: { pagina } });
  }

  decidir(s: SolicitacaoObito, decisao: DecisaoObito, justificativa: string, confirmouEfeitos: boolean) {
    return this.http.post<void>(`${this.url(s.paciente, s.vinculo)}/solicitacoes/${s.id}/decisao`,
      { decisao, justificativa, confirmouEfeitos });
  }

  revisar(f: FrequenciaObito, decisao: DecisaoFrequenciaObito, justificativa: string) {
    return this.http.post<void>(`${this.url(f.paciente, f.vinculo)}/frequencias/${f.id}/decisao`, { decisao, justificativa });
  }

  private url(paciente: string, vinculo: string): string {
    return `${raizClinica}/pacientes/${paciente}/vinculos/${vinculo}/obito`;
  }
}
