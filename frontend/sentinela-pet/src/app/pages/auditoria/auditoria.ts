import { textoUsuarioAssistencial } from '../../shared/nomenclatura-assistencial';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { raizClinica } from '../../services/configuracao-contrato';
import { interpretarErroHttp } from '../../services/erro-http';

interface EventoAuditoria {
  id: string;
  tipoEvento: string;
  ocorridoEm: string;
  perfil: string;
  destino: string | null;
  descricao?: string | null;
  pacienteId?: string | null;
  usuarioId?: string;
  situacao?: string;
  quantidade?: number;
  unidade?: string;
  nomeUnidade?: string | null;
  nomeAutor?: string | null;
  nomePaciente?: string | null;
  idRequisicao?: string;
  risco?: string | null;
  gatilhoConfirmado?: boolean;
  indicadoresPendentes?: boolean;
  situacaoRua?: boolean;
}

interface OcorrenciaEntrega {
  dia: string;
  destinatario: string;
  nomeDestinatario?: string | null;
  estado: string;
  revisado: boolean;
}

@Component({
  selector: 'app-auditoria',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './auditoria.html',
  styleUrls: ['../../shared/admin-page.css', './auditoria.css'],
})
export class Auditoria implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy = inject(DestroyRef);

  eventos?: { content: EventoAuditoria[]; totalPages: number };
  pagina = 0;
  carregando = false;
  erro = '';
  dia = '';
  ocorrencias?: OcorrenciaEntrega[];
  consultandoOcorrencias = false;
  erroOcorrencias = '';

  ngOnInit(): void { this.carregar(0); }

  carregar(pagina: number): void {
    if (pagina < 0 || this.carregando) return;
    this.pagina = pagina;
    this.carregando = true;
    this.eventos = undefined;
    this.erro = '';
    this.http.get<NonNullable<Auditoria['eventos']>>(`${raizClinica}/auditoria/busca-ativa`, { params: { pagina } })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => {
        this.carregando = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: dados => this.eventos = dados,
        error: erro => this.erro = interpretarErroHttp(erro, { padrao: 'Não foi possível consultar a auditoria da unidade.' }).mensagem,
      });
  }

  consultarOcorrencias(): void {
    if (!this.dia || this.consultandoOcorrencias) return;
    this.consultandoOcorrencias = true;
    this.ocorrencias = undefined;
    this.erroOcorrencias = '';
    this.http.get<OcorrenciaEntrega[]>(`${raizClinica}/auditoria/rf26/ocorrencias`, { params: { dia: this.dia } })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => {
        this.consultandoOcorrencias = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: dados => this.ocorrencias = dados,
        error: erro => this.erroOcorrencias = interpretarErroHttp(erro, { padrao: 'Não foi possível consultar as ocorrências de entrega.' }).mensagem,
      });
  }

  readonly textoUsuarioAssistencial = textoUsuarioAssistencial;

  rotuloCodigo(valor: string): string {
    const rotulos: Record<string, string> = {
      ADMINISTRADOR: 'Administrador',
      PROFISSIONAL: 'Profissional',
      RECEPCAO: 'Recepção',
      LISTA_DA_UNIDADE: 'Lista de alertas da unidade',
      REVISAO_HISTORICO: 'Revisão do histórico',
      BUSCA_PONTO_REFERENCIA: 'Busca no ponto de referência',
      VISITA_DOMICILIAR: 'Visita domiciliar',
      RISCO_VERMELHO: 'Risco vermelho',
    };
    return rotulos[valor] ?? valor.replaceAll('_', ' ').toLowerCase();
  }

  rotuloEvento(tipo: string): string {
    switch (tipo) {
      case 'CONSULTA_LISTA_BUSCA_ATIVA': return 'Consulta de alertas';
      case 'VISUALIZACAO_ALERTA': return 'Visualização de alerta';
      case 'ENCAMINHAMENTO_ALERTA': return 'Encaminhamento';
      default: return tipo.replaceAll('_', ' ');
    }
  }
}
