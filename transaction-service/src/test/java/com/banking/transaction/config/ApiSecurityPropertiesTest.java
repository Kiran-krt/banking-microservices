package com.banking.transaction.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.validation.ValidationAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;

/** Proves the application refuses to start with missing or weak API credentials. */
class ApiSecurityPropertiesTest {

    @Configuration
    @EnableConfigurationProperties(ApiSecurityProperties.class)
    static class Config {
    }

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(ValidationAutoConfiguration.class))
            .withUserConfiguration(Config.class);

    @Test
    void validCredentials_areAccepted() {
        runner.withPropertyValues(
                        "app.security.admin-username=admin",
                        "app.security.admin-password=long-enough-password",
                        "app.security.reader-username=reader",
                        "app.security.reader-password=long-enough-password")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    ApiSecurityProperties props = context.getBean(ApiSecurityProperties.class);
                    assertThat(props.toString()).doesNotContain("long-enough-password");
                });
    }

    @Test
    void weakPassword_failsStartup() {
        runner.withPropertyValues(
                        "app.security.admin-username=admin",
                        "app.security.admin-password=short",
                        "app.security.reader-username=reader",
                        "app.security.reader-password=long-enough-password")
                .run(context -> assertThat(context).hasFailed()
                        .getFailure().rootCause().hasMessageContaining("at least 12 characters"));
    }

    @Test
    void missingCredentials_failStartup() {
        runner.run(context -> assertThat(context).hasFailed());
    }
}
