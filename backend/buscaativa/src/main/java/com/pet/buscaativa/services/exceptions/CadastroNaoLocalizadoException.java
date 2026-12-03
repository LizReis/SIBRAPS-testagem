package com.pet.buscaativa.services.exceptions;

public class CadastroNaoLocalizadoException extends ResourceNotFoundException {
    private static final long serialVersionUID = 1L;

    public CadastroNaoLocalizadoException() {
        super("cadastro");
    }
}
