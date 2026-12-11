package com.banking.transaction.dto;

import java.math.BigDecimal;

/** Completed transactions in one calendar month (GET /api/v1/transactions/summary). */
public record MonthlySummary(
        /* "2026-12" */
        String month,
        long count,
        BigDecimal totalAmount,
        long deposits,
        long withdrawals,
        long transfers
) {
}
