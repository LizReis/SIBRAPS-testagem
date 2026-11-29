export const opcoesInativacaoVinculo = [
  { valor: 'INATIVO', rotulo: 'Inativação administrativa' },
  { valor: 'ALTA_TERAPEUTICA', rotulo: 'Alta terapêutica' },
  { valor: 'TRANSFERENCIA_OUTRA_UNIDADE', rotulo: 'Transferência para outra unidade' },
  { valor: 'ABANDONO_TRATAMENTO', rotulo: 'Abandono do tratamento' },
  { valor: 'OUTRO', rotulo: 'Outro motivo' },
] as const;

const rotulosSituacao: Record<string, string> = {
  ATIVO: 'Ativo',
  INATIVO: 'Inativo',
  ALTA_TERAPEUTICA: 'Alta terapêutica',
  TRANSFERIDO: 'Transferido',
  ABANDONO_TRATAMENTO: 'Abandono do tratamento',
  OBITO: 'Óbito',
  OUTRO: 'Outro motivo',
};

export function rotuloSituacaoVinculo(status: string): string {
  return rotulosSituacao[status] ?? status;
}
