package com.banking.account;

import com.banking.account.client.CustomerClient;
import com.banking.account.dto.AccountResponse;
import com.banking.account.dto.CustomerSummary;
import com.banking.account.dto.MoneyRequest;
import com.banking.account.dto.OpenAccountRequest;
import com.banking.account.entity.AccountType;
import com.banking.account.service.AccountService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/**
 * Runs against a REAL PostgreSQL 16 (Testcontainers): Flyway migration, sequence, NUMERIC money columns
 * and SELECT ... FOR UPDATE. Automatically SKIPPED when Docker is not available.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class AccountPostgresIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private AccountService accountService;

    @MockitoBean
    private CustomerClient customerClient;

    @Test
    void openDepositWithdrawOnPostgres() {
        when(customerClient.getCustomer(1L)).thenReturn(new CustomerSummary(1L, "A", "B", "ACTIVE"));

        AccountResponse account = accountService.openAccount(
                new OpenAccountRequest(1L, AccountType.SAVINGS, new BigDecimal("100.10")));
        accountService.deposit(account.id(), new MoneyRequest(new BigDecimal("0.20"), null));
        accountService.withdraw(account.id(), new MoneyRequest(new BigDecimal("0.30"), null));

        assertThat(accountService.getAccount(account.id()).balance()).isEqualByComparingTo("100.00");
    }
}
