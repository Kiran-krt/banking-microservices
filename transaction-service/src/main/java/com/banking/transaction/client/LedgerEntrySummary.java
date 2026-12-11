package com.banking.transaction.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;

/** The fields Transaction Service reads from Account Service's LedgerEntryResponse. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record LedgerEntrySummary(
        Long id,
        String reference,
        Long accountId,
        String entryType,
        BigDecimal amount,
        BigDecimal balanceAfter,
        String description
) {
}
