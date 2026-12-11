package com.banking.transaction;

import com.banking.transaction.entity.Transaction;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;
import com.banking.transaction.repository.TransactionRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Runs the Flyway schema and the repository on a real PostgreSQL (skipped when Docker is not available). */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class TransactionPostgresIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private TransactionRepository repository;

    @Test
    void storesTransactionsAndEnforcesUniqueIdempotencyKey() {
        Transaction t = Transaction.create(TransactionType.DEPOSIT, new BigDecimal("10.25"), "INR", null, "pg-key-0001", "admin")
                .withTarget(1L, "100000000001", 1L);
        t.complete();
        repository.saveAndFlush(t);
        assertThat(repository.findByStatusAndCreatedAtGreaterThanEqual(TransactionStatus.COMPLETED,
                Instant.now().minus(1, ChronoUnit.HOURS))).hasSize(1);

        Transaction duplicate = Transaction.create(TransactionType.DEPOSIT, BigDecimal.ONE, "INR", null, "pg-key-0001", "admin")
                .withTarget(1L, "100000000001", 1L);
        assertThatThrownBy(() -> repository.saveAndFlush(duplicate)).isInstanceOf(DataIntegrityViolationException.class);
    }
}
