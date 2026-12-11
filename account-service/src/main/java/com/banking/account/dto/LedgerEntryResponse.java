package com.banking.account.dto;

import com.banking.account.entity.EntryType;
import com.banking.account.entity.LedgerEntry;

import java.math.BigDecimal;
import java.time.Instant;

public record LedgerEntryResponse(
        Long id,
        String reference,
        Long accountId,
        EntryType entryType,
        BigDecimal amount,
        BigDecimal balanceAfter,
        String description,
        Instant createdAt
) {

    public static LedgerEntryResponse from(LedgerEntry entry) {
        return new LedgerEntryResponse(
                entry.getId(),
                entry.getReference(),
                entry.getAccountId(),
                entry.getEntryType(),
                entry.getAmount(),
                entry.getBalanceAfter(),
                entry.getDescription(),
                entry.getCreatedAt());
    }
}
