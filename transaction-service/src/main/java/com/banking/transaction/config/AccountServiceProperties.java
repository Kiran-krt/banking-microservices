package com.banking.transaction.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

/**
 * How Transaction Service calls Account Service. Moving money needs an ADMIN user of Account Service;
 * the credentials come from environment variables / Kubernetes Secret.
 */
@Validated
@ConfigurationProperties(prefix = "app.account-service")
public record AccountServiceProperties(
        @NotBlank String baseUrl,
        @NotBlank String username,
        @NotBlank String password,
        @NotNull Duration connectTimeout,
        @NotNull Duration readTimeout
) {

    @Override
    public String toString() {
        return "AccountServiceProperties[baseUrl=" + baseUrl + ", username=" + username + "]";
    }
}
