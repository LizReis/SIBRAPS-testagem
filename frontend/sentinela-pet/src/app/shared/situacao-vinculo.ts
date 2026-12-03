export const opcoesInativacaoVinculo = [
  { valor: 'INATIVO', rotulo: 'Inativação administrativa' },
  { valor: 'ALTA_TERAPEUTICA', rotulo: 'Alta terapêutica' },
  { valor: 'TRANSFERENCIA_OUTRA_UNIDADE', rotulo: 'Transferência para outra unidade' },
  { valor: 'ABANDONO_TRATAMENTO', rotulo: 'Abandono do tratamento' },
  { valor: 'OUTRO', rotulo: 'Outro motivo' },
] as const;

const apresentacoes = {
  ATIVO: { rotulo: 'Ativo', classe: 'ativo' },
  INATIVO: { rotulo: 'Inativo', classe: 'inativo' },
  ALTA_TERAPEUTICA: { rotulo: 'Alta terapêutica', classe: 'alta' },
  TRANSFERIDO: { rotulo: 'Transferido', classe: 'transferido' },
  ABANDONO_TRATAMENTO: { rotulo: 'Abandono do tratamento', classe: 'abandono' },
  OBITO: { rotulo: 'Óbito', classe: 'obito' },
  OUTRO: { rotulo: 'Outro motivo', classe: 'neutro' },
} as const;

const situacaoNaoConfirmada = { rotulo: 'Não confirmado', classe: 'neutro' };

export function apresentacaoSituacaoVinculo(status?: string | null) {
  if (status && Object.hasOwn(apresentacoes, status)) {
    return apresentacoes[status as keyof typeof apresentacoes];
  }
  return situacaoNaoConfirmada;
}

export function rotuloSituacaoVinculo(status: string): string {
  return apresentacaoSituacaoVinculo(status).rotulo;
}
