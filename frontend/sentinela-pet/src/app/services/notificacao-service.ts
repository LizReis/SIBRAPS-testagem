import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { raizClinica } from './configuracao-contrato';

export const mensagensNotificacao = {
  SOLICITADO: 'Solicitação de registro de óbito',
  APROVADO: 'Solicitação de registro de óbito aprovada',
  REJEITADO: 'Solicitação de registro de óbito rejeitada',
  SUPERADO: 'Solicitação encerrada por confirmação administrativa',
  CONFIRMADO: 'Óbito confirmado no cadastro único',
  CORRIGIDO: 'Registro de óbito corrigido',
} as const;

export interface Notificacao {
  id: string;
  tipo: keyof typeof mensagensNotificacao;
  paciente: string;
  pacienteId: string;
  vinculo: string;
  registradaEm: string;
  lida: boolean;
}

@Injectable({ providedIn: 'root' })
export class NotificacaoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${raizClinica}/notificacoes`;

  listar() { return this.http.get<{ naoLidas: number; itens: Notificacao[] }>(this.url); }
  ler(id: string) { return this.http.put<void>(`${this.url}/${id}/leitura`, null); }
}
