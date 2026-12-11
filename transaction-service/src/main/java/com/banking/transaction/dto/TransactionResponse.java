package com.banking.transaction.dto;

import com.banking.transaction.entity.Transaction;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;

import java.math.BigDecimal;
import java.time.Instant;

/** Transaction as returned by the API (null fields are omitted). */
public record TransactionResponse(
        Long id,
        String reference,
        TransactionType type,
        TransactionStatus status,
        Long sourceAccountId,
        String sourceAccountNumber,
        Long sourceCustomerId,
        Long targetAccountId,
        String targetAccountNumber,
        Long targetCustomerId,
        BigDecimal amount,
        String currency,
        String description,
        String failureCode,
        String failureReason,
        String initiatedBy,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {

    public static TransactionResponse from(Transaction t) {
        return new TransactionResponse(
                t.getId(), t.getReference(), t.getType(), t.getStatus(),
                t.getSourceAccountId(), t.getSourceAccountNumber(), t.getSourceCustomerId(),
                t.getTargetAccountId(), t.getTargetAccountNumber(), t.getTargetCustomerId(),
                t.getAmount(), t.getCurrency(), t.getDescription(),
                t.getFailureCode(), t.getFailureReason(), t.getInitiatedBy(),
                t.getCreatedAt(), t.getUpdatedAt(), t.getCompletedAt());
    }
}
