const rotulos: Record<string, string> = {
  AGENDAMENTO: 'Atendimento individual',
  ATENDIMENTO_INDIVIDUAL: 'Atendimento individual',
  AGENDAMENTO_INDIVIDUAL: 'Atendimento individual',
  SESSAO_GRUPO: 'Sessão de grupo',
  PARTICIPANTE_SESSAO: 'Participação em grupo',
  HISTORICO: 'Histórico assistencial',
  CONSULTA_AGENDADA: 'Consulta agendada',
  PRESENCA: 'Presença',
  FALTA: 'Falta',
  REMARCACAO: 'Remarcação',
  PARTICIPACAO_GRUPO_TERAPEUTICO: 'Participação em grupo terapêutico',
  SITUACAO_ATUALIZADA: 'Situação atualizada',
  BUSCA_ATIVA: 'Busca ativa',
  PRESENTE: 'Presente',
  FALTOU: 'Faltou',
  AUSENTE: 'Ausente',
  NAO_REGISTRADA: 'Frequência não registrada',
  ADMINISTRADOR: 'Administrador',
  PROFISSIONAL: 'Profissional',
  RECEPCIONISTA: 'Recepção',
  APROVADO: 'Aprovado',
  REJEITADO: 'Rejeitado',
  MANTIDO: 'Mantido',
  NAO_APLICADA: 'Aguardando aplicação',
  DESATUALIZADA: 'Evidência desatualizada',
  FREQUENCIAS_CONTRADITORIAS: 'Frequências contraditórias',
  FREQUENCIAS_COINCIDENTES: 'Frequências coincidentes',
  INCONCLUSIVO: 'Inconclusivo',
};

export function rotuloRevisao(valor?: string | null): string {
  if (!valor) return 'Não informado';
  return rotulos[valor] ?? valor.charAt(0).toUpperCase() + valor.slice(1).toLowerCase().replaceAll('_', ' ');
}
