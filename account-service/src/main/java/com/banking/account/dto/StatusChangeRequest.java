package com.banking.account.dto;

import com.banking.account.entity.AccountStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body for PATCH /api/v1/accounts/{id}/status (freeze, unfreeze or close). */
public record StatusChangeRequest(

        @NotNull(message = "Status is required")
        AccountStatus status,

        @Size(max = 140, message = "Reason must be at most 140 characters")
        String reason
) {
}
