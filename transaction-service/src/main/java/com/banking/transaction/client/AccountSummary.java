package com.banking.transaction.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;

/** The fields Transaction Service reads from Account Service's AccountResponse. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AccountSummary(
        Long id,
        String accountNumber,
        Long customerId,
        String accountType,
        String currency,
        BigDecimal balance,
        String status
) {
}
