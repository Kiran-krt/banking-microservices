package com.banking.account.config;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.math.BigDecimal;

/** Business limits, configurable per environment. */
@Validated
@ConfigurationProperties(prefix = "app.accounts")
public record AccountLimitsProperties(
        @NotBlank String currency,
        @NotNull @DecimalMin("0.01") BigDecimal maxTransactionAmount,
        @NotNull @DecimalMin("0.00") BigDecimal fixedDepositMinimum
) {
}
