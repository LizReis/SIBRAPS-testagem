package com.pet.buscaativa.config;

import java.util.Map;

import javax.sql.DataSource;

import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.util.ClassUtils;

import br.sibraps.modelovinculo.ConsultasVinculoController;
import br.sibraps.modelovinculo.EscritoresVinculoController;
import com.pet.buscaativa.migration.IdentidadeDocumentalPreflight;
import com.pet.buscaativa.migration.TransicaoLocalSchemaGuard;
import com.pet.buscaativa.migration.InventarioHistoricoSchemaGuard;
import com.pet.buscaativa.migration.MarcoHistoricoSchemaGuard;
import com.pet.buscaativa.migration.EvidenciaClinicaSchemaGuard;
import com.pet.buscaativa.migration.FechamentoAutomaticoSchemaGuard;
import com.pet.buscaativa.migration.ResolucaoFrequenciaSchemaGuard;
import com.pet.buscaativa.migration.ReversaoResolucaoSchemaGuard;
import com.pet.buscaativa.migration.AplicacaoPendenciaSchemaGuard;
import com.pet.buscaativa.migration.EvidenciaResolucaoSchemaGuard;
import com.pet.buscaativa.migration.ProvaOrigemSchemaGuard;
import com.pet.buscaativa.migration.AplicacaoOrigemSchemaGuard;
import com.pet.buscaativa.migration.ReversaoOrigemSchemaGuard;
import com.pet.buscaativa.migration.ReaberturaOrigemSchemaGuard;
import com.pet.buscaativa.migration.DesignacaoSessaoSchemaGuard;
import com.pet.buscaativa.migration.EvidenciaOrigemSchemaGuard;

@Configuration(proxyBeanMethods = false)
public class ModeloVinculoConfig {
    @Bean
    static BeanFactoryPostProcessor impedirModoDeTesteNoArtefato(ConfigurableEnvironment ambiente) {
        return factory -> {
            if (ambiente.matchesProfiles("supabase")) BancoSupabase.validarConfiguracao(ambiente);
            if (ambiente.matchesProfiles("test") && !ClassUtils.isPresent(
                    "br.sibraps.ensaiohttp.EscritoresHttpIsolados", ModeloVinculoConfig.class.getClassLoader()))
                throw new IllegalStateException("O perfil test exige o classpath de testes do SIBRAPS.");
        };
    }

    @Configuration(proxyBeanMethods = false)
    @Profile("!test")
    @Import({ConsultasVinculoController.class, EscritoresVinculoController.Cadastro.class,
            EscritoresVinculoController.Individual.class, EscritoresVinculoController.Coletivo.class,
            br.sibraps.modelovinculo.ResolucoesFrequenciaController.class,
            br.sibraps.modelovinculo.RevisaoOrigemController.class,
            br.sibraps.modelovinculo.ObitoGlobalController.class,
            br.sibraps.modelovinculo.AuditoriaCorrecaoLocalController.class})
    static class Operacional {
        @Bean
        static BeanFactoryPostProcessor protegerConfiguracao(ConfigurableEnvironment ambiente) {
            return factory -> {
                String url = ambiente.getProperty("spring.datasource.url", "");
                if (!"validate".equals(ambiente.getProperty("spring.jpa.hibernate.ddl-auto"))
                        || ambiente.containsProperty("spring.jpa.properties.hibernate.hbm2ddl.auto")
                        || ambiente.containsProperty("spring.jpa.properties.jakarta.persistence.schema-generation.database.action")
                        || ambiente.containsProperty("spring.datasource.hikari.jdbc-url")
                        || ambiente.containsProperty("spring.datasource.hikari.connection-init-sql")
                        || ambiente.containsProperty("spring.datasource.jndi-name")
                        || java.util.regex.Pattern.compile("(?i);\\s*INIT\\s*=").matcher(url).find()
                        || !"/api".equals(ambiente.getProperty("sibraps.clinica.raiz", "/api"))
                        || ambiente.getProperty("app.alertas.email.habilitado", Boolean.class, false))
                    throw new IllegalStateException("O modelo por vínculo exige schema validado, rotas padrão e envio desativado.");
                // Binding antes de qualquer inicializador de dados. A ferramenta offline é a única via de migração.
                ambiente.getPropertySources().addFirst(new MapPropertySource("modeloVinculoOperacional", Map.of(
                        "spring.sql.init.mode", "never", "spring.flyway.enabled", "false",
                        "spring.liquibase.enabled", "false", "spring.h2.console.enabled", "false",
                        "app.alertas.email.habilitado", "false")));
            };
        }

        @Bean
        static BeanPostProcessor verificarBancoAntesDoUso(ConfigurableEnvironment ambiente) {
            return new BeanPostProcessor() {
                @Override
                public Object postProcessAfterInitialization(Object bean, String nome) {
                    if (bean instanceof DataSource fonte) {
                        if (ambiente.matchesProfiles("supabase")) {
                            BancoSupabase.preparar(fonte, ambiente.getProperty("sibraps.postgresql.migrar", Boolean.class, true));
                            return bean;
                        }
                        IdentidadeDocumentalPreflight.verificarOperacional(fonte);
                        TransicaoLocalSchemaGuard.verificar(fonte);
                        InventarioHistoricoSchemaGuard.verificar(fonte);
                        MarcoHistoricoSchemaGuard.verificar(fonte);
                        EvidenciaClinicaSchemaGuard.verificar(fonte);
                        FechamentoAutomaticoSchemaGuard.verificar(fonte);
                        ResolucaoFrequenciaSchemaGuard.verificar(fonte);
                        ReversaoResolucaoSchemaGuard.verificar(fonte);
                        AplicacaoPendenciaSchemaGuard.verificar(fonte);
                        EvidenciaResolucaoSchemaGuard.verificar(fonte);
                        ProvaOrigemSchemaGuard.verificar(fonte);
                        AplicacaoOrigemSchemaGuard.verificar(fonte);
                        ReversaoOrigemSchemaGuard.verificar(fonte);
                        ReaberturaOrigemSchemaGuard.verificar(fonte);
                        EvidenciaOrigemSchemaGuard.verificar(fonte);
                        DesignacaoSessaoSchemaGuard.verificar(fonte);
                        com.pet.buscaativa.migration.ObitoGlobalSchemaGuard.verificar(fonte);
                    }
                    return bean;
                }
            };
        }
    }
}
