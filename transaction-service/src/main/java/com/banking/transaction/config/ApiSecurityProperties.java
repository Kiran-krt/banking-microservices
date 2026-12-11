package com.banking.transaction.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * API user credentials. Values come from environment variables (Kubernetes Secret / Jenkins / .env),
 * never from source code. The application refuses to start if they are missing or too short.
 */
@Validated
@ConfigurationProperties(prefix = "app.security")
public record ApiSecurityProperties(
        @NotBlank String adminUsername,
        @NotBlank @Size(min = 12, message = "admin password must be at least 12 characters") String adminPassword,
        @NotBlank String readerUsername,
        @NotBlank @Size(min = 12, message = "reader password must be at least 12 characters") String readerPassword
) {

    @Override
    public String toString() {
        // Never print passwords if this object is ever logged.
        return "ApiSecurityProperties[adminUsername=" + adminUsername + ", readerUsername=" + readerUsername + "]";
    }
}
