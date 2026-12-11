package com.banking.transaction.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.ZoneId;

/**
 * Transaction settings.
 *  - reportZone: time zone used to group the monthly summary (bank's business time zone).
 *  - reconcileLookback: how many recent ledger entries are searched when a call to Account Service timed out.
 */
@Validated
@ConfigurationProperties(prefix = "app.transactions")
public record TransactionProperties(
        @NotNull ZoneId reportZone,
        @Min(10) @Max(200) int reconcileLookback
) {
}
