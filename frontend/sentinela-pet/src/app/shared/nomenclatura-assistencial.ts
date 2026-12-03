// Adaptar somente textos de apresentação. Os códigos e os dados de origem são preservados.
export function textoUsuarioAssistencial(texto: string): string {
  return texto.replace(/(?<![\p{L}\p{N}_])pacientes?(?![\p{L}\p{N}_])/giu, termo => {
    const plural = termo.toLowerCase().endsWith('s');
    if (termo === termo.toUpperCase()) return plural ? 'USUÁRIOS' : 'USUÁRIO';
    const singular = termo.startsWith('P') ? 'Usuário' : 'usuário';
    return plural ? singular + 's' : singular;
  });
}
