import { raizClinica } from './configuracao-contrato';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export type SituacaoReserva = 'AGENDADA' | 'REMARCADA' | 'CANCELADA' | 'SUBSTITUIDA';
export type FrequenciaAssistencial = 'NAO_REGISTRADA' | 'PRESENTE' | 'FALTOU';

export function rotuloReserva(situacao?: SituacaoReserva | null): string {
  return situacao ? {
    AGENDADA: 'Agendada', REMARCADA: 'Remarcada', CANCELADA: 'Cancelada', SUBSTITUIDA: 'Substituída',
  }[situacao] : 'Não confirmada';
}

export function rotuloFrequencia(frequencia?: FrequenciaAssistencial | null): string {
  return frequencia ? {
    NAO_REGISTRADA: 'Não registrada', PRESENTE: 'Presente', FALTOU: 'Faltou',
  }[frequencia] : 'Não confirmada';
}

export interface AgendamentoDTO {
  id: number;
  usuarioId: string;
  nomeProfissional: string;
  pacienteId: string;
  nomePaciente: string;
  tipoAcompanhamento: string | null;
  dataAgendamento: string;
  turnoAgendamento: string;
  horaAtendimento: string;
  situacaoAtendimento: string;
  agendamentoOriginalId?: number;
  version: number;
  frequenciaAssistencial?: FrequenciaAssistencial | null;
  situacaoReserva?: SituacaoReserva | null;
  migracaoPendente?: boolean;
  motivoCancelamento?: string | null;
  frequenciaEmRevisaoObito?: boolean;
}

export interface NovoAgendamentoPayload {
  version?: number;
  id?: number;
  usuarioId: string;
  pacienteId: string;
  dataAgendamento: string;
  turnoAgendamento: string;
  horaAtendimento: string;
  agendamentoOriginalId?: number;
}

export interface VagasPorTurno {
  MANHA: number;
  TARDE: number;
}

export interface DiaDisponibilidade {
  data: string;
  situacao: 'COM_VAGAS' | 'SEM_VAGAS' | 'SEM_CONFIGURACAO' | 'PASSADO';
  vagas: number;
}

export interface HorarioDisponivel { hora: string; disponivel: boolean; }
export interface HorariosDisponiveisPayload {
  turno: 'MANHA' | 'TARDE';
  vagasRestantesTurno: number;
  motivoIndisponibilidade: 'AGENDA_BLOQUEADA' | 'TURNO_NAO_CONFIGURADO' | 'CAPACIDADE_ESGOTADA' | 'SEM_HORARIOS_FUTUROS_LIVRES' | null;
  horarios: HorarioDisponivel[];
}

export interface FieldMessage {
  fieldName: string;
  message: string;
}

export interface StandardError {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
}

export interface ValidationError extends StandardError {
  errors: FieldMessage[];
}

@Injectable({
  providedIn: 'root',
})
export class AgendamentoService {
  private readonly apiUrl = `${raizClinica}/agendamentos`;

  constructor(private http: HttpClient) {}

  buscarAgendaDoDia(data: string, profissionalId?: string): Observable<AgendamentoDTO[]> {
    let params = new HttpParams();
    if (profissionalId) {
      params = params.set('profissionalId', profissionalId);
    }
    return this.http.get<AgendamentoDTO[]>(`${this.apiUrl}/agenda/${data}`, { params });
  }

  buscarAgendaPorPeriodo(dataInicio: string, dataFim: string, profissionalId?: string): Observable<AgendamentoDTO[]> {
    let params = new HttpParams().set('dataInicio', dataInicio).set('dataFim', dataFim);
    if (profissionalId) {
      params = params.set('profissionalId', profissionalId);
    }
    return this.http.get<AgendamentoDTO[]>(`${this.apiUrl}/agenda`, { params });
  }

  consultarDisponibilidade(usuarioId: string, dataInicio: string, dataFim: string) {
    return this.http.get<{ hoje: string; dias: DiaDisponibilidade[] }>(`${this.apiUrl}/disponibilidade`, {
      params: { usuarioId, dataInicio, dataFim },
    });
  }

  buscarPorId(id: number): Observable<AgendamentoDTO> {
    return this.http.get<AgendamentoDTO>(`${this.apiUrl}/${id}`);
  }

  sugerirDatasRemarcacao(id: number): Observable<string[]> {
    return this.http.get<string[]>(`${this.apiUrl}/${id}/remarcacao`);
  }
  
  atualizarStatus(id: number, novoStatus: string, version: number): Observable<AgendamentoDTO> {
    const params = new HttpParams().set('novoStatus', novoStatus).set('version', String(version));

    return this.http.patch<AgendamentoDTO>(`${this.apiUrl}/${id}/status`, null, { params });
  }

  corrigirFrequencia(id: number, novaFrequencia: 'PRESENTE' | 'FALTOU', version: number, justificativa: string): Observable<AgendamentoDTO> {
    return this.http.patch<AgendamentoDTO>(`${this.apiUrl}/${id}/frequencia/correcao`, { novaFrequencia, version, justificativa });
  }

  recuperarReserva(id: number, version: number, justificativa: string): Observable<AgendamentoDTO> {
    return this.http.post<AgendamentoDTO>(`${this.apiUrl}/${id}/regularizacao-cancelamento/recuperar-reserva`, { version, justificativa });
  }

  regularizarCancelamento(id: number, novaFrequencia: 'PRESENTE' | 'FALTOU', version: number,
      justificativa: string): Observable<AgendamentoDTO> {
    return this.http.post<AgendamentoDTO>(`${this.apiUrl}/${id}/regularizacao-cancelamento/frequencia`,
      { novaFrequencia, version, justificativa });
  }

  consultarVagas(usuarioId: string, data: string): Observable<VagasPorTurno> {
    const params = new HttpParams().set('usuarioId', usuarioId).set('data', data);
    return this.http.get<VagasPorTurno>(`${this.apiUrl}/vagas`, { params });
  }

  buscarHorariosDisponiveis(usuarioId: string, data: string, turno: string): Observable<HorariosDisponiveisPayload> {
    const params = new HttpParams().set('usuarioId', usuarioId).set('data', data).set('turno', turno);
    return this.http.get<HorariosDisponiveisPayload>(`${this.apiUrl}/horarios-disponiveis`, { params });
  }
  criarAgendamento(payload: NovoAgendamentoPayload): Observable<AgendamentoDTO> {
    return this.http.post<AgendamentoDTO>(this.apiUrl, payload);
  }
}
