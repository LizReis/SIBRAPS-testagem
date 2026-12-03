package com.pet.buscaativa;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.Callable;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Modela a reserva antes do horário e a frequência após o atendimento, no mesmo dia clínico. */
@TestConfiguration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "sibraps.test.closed-day-clock", havingValue = "true")
class ClosedDayAgendaClock {
    private static final ThreadLocal<Instant> DURANTE_RESERVA = new ThreadLocal<>();

    static Instant duranteReservaOu(Instant padrao) {
        var instante = DURANTE_RESERVA.get();
        return instante == null ? padrao : instante;
    }

    static <T> T antesDaReserva(Clock clock, LocalDate data, LocalTime hora, Callable<T> operacao) throws Exception {
        var anterior = DURANTE_RESERVA.get();
        DURANTE_RESERVA.set(data.atTime(hora).minusMinutes(1).atZone(clock.getZone()).toInstant());
        try {
            return operacao.call();
        } finally {
            if (anterior == null) DURANTE_RESERVA.remove();
            else DURANTE_RESERVA.set(anterior);
        }
    }

    @Bean @Primary Clock closedDayClock() {
        var zone = ZoneId.of("America/Bahia");
        var fimDoDia = LocalDate.now(ZoneOffset.UTC).atTime(23, 59, 59).atZone(zone).toInstant();
        return new Clock() {
            @Override public ZoneId getZone() { return zone; }
            @Override public Clock withZone(ZoneId other) { return Clock.fixed(instant(), other); }
            @Override public Instant instant() { return duranteReservaOu(fimDoDia); }
        };
    }
}
