package com.banking.transaction.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/** Body for POST /api/v1/transactions/transfers. */
public record TransferRequest(

        @NotNull(message = "Source account is required")
        @Positive(message = "Source account ID must be positive")
        Long sourceAccountId,

        @NotNull(message = "Target account is required")
        @Positive(message = "Target account ID must be positive")
        Long targetAccountId,

        @NotNull(message = "Amount is required")
        @DecimalMin(value = "0.01", message = "Amount must be at least 0.01")
        @DecimalMax(value = "1000000.00", message = "Amount cannot exceed 1000000.00")
        @Digits(integer = 15, fraction = 2, message = "Amount must have at most 2 decimal places")
        BigDecimal amount,

        @Size(max = 90, message = "Description must be at most 90 characters")
        String description
) {
}
