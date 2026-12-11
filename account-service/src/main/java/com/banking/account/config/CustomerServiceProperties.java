package com.banking.account.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

/**
 * How Account Service calls Customer Service. The credentials belong to a READER account in
 * Customer Service (read-only); they come from environment variables / Kubernetes Secret.
 */
@Validated
@ConfigurationProperties(prefix = "app.customer-service")
public record CustomerServiceProperties(
        @NotBlank String baseUrl,
        @NotBlank String username,
        @NotBlank String password,
        @NotNull Duration connectTimeout,
        @NotNull Duration readTimeout
) {

    @Override
    public String toString() {
        return "CustomerServiceProperties[baseUrl=" + baseUrl + ", username=" + username + "]";
    }
}
