package com.banking.transaction.client;

import java.math.BigDecimal;

/** Account Service's MoneyRequest (POST /api/v1/accounts/{id}/deposit and /withdraw). */
record MoneyRequestBody(BigDecimal amount, String description) {
}
