package com.banking.account.entity;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

/** The full account status transition table. */
class AccountStatusTest {

    @ParameterizedTest(name = "{0} -> {1} allowed={2}")
    @CsvSource({
            "ACTIVE, FROZEN, true",
            "ACTIVE, CLOSED, true",
            "ACTIVE, ACTIVE, false",
            "FROZEN, ACTIVE, true",
            "FROZEN, CLOSED, true",
            "CLOSED, ACTIVE, false",
            "CLOSED, FROZEN, false",
    })
    void transitions(AccountStatus from, AccountStatus to, boolean allowed) {
        assertThat(from.canChangeTo(to)).isEqualTo(allowed);
    }
}
