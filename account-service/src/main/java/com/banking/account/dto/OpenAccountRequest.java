package com.banking.account.dto;

import com.banking.account.entity.AccountType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;

/** Body for POST /api/v1/accounts (open an account). Currency is always INR in this version. */
public record OpenAccountRequest(

        @NotNull(message = "Customer ID is required")
        @Positive(message = "Customer ID must be positive")
        Long customerId,

        @NotNull(message = "Account type is required")
        AccountType accountType,

        @DecimalMin(value = "0.00", message = "Initial deposit cannot be negative")
        @Digits(integer = 15, fraction = 2, message = "Initial deposit must have at most 2 decimal places")
        BigDecimal initialDeposit
) {
}
