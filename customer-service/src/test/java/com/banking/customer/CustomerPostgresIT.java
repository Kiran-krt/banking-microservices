package com.banking.customer;

import com.banking.customer.entity.Customer;
import com.banking.customer.repository.CustomerRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Integration test against a REAL PostgreSQL 16 database started by Testcontainers.
 * Verifies that the Flyway migration and JPA mapping work on PostgreSQL itself.
 * Automatically SKIPPED when Docker is not available (e.g. on a laptop without Docker).
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers(disabledWithoutDocker = true)
class CustomerPostgresIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private CustomerRepository customerRepository;

    @Test
    void savesAndReadsCustomerOnPostgres() {
        Customer customer = new Customer();
        customer.setFirstName("Kiran");
        customer.setLastName("Thorat");
        customer.setEmail("pg@example.com");
        customer.setPhoneNumber("9876543210");
        customer.setDateOfBirth(LocalDate.of(1995, 5, 20));

        Customer saved = customerRepository.save(customer);

        assertThat(saved.getId()).isNotNull();
        assertThat(customerRepository.existsByEmailIgnoreCase("PG@example.com")).isTrue();
    }
}
