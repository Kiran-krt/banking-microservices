package com.banking.transaction;

import com.banking.transaction.client.AccountClient;
import com.banking.transaction.client.AccountSummary;
import com.banking.transaction.client.LedgerEntrySummary;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.exception.BusinessRuleException;
import com.banking.transaction.repository.TransactionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration test: full application (security, validation, JPA, Flyway on H2, idempotency unique key).
 * Only the remote Account Service is replaced by a mock.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class TransactionApiIT {

    private static final RequestPostProcessor ADMIN = httpBasic("test-admin", "test-admin-password-123");
    private static final RequestPostProcessor READER = httpBasic("test-reader", "test-reader-password-123");

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private TransactionRepository repository;

    @MockitoBean
    private AccountClient accountClient;

    @BeforeEach
    void setUp() {
        repository.deleteAll();
        when(accountClient.getAccount(1L)).thenReturn(new AccountSummary(1L, "100000000001", 10L, "SAVINGS", "INR",
                new BigDecimal("5000.00"), "ACTIVE"));
        when(accountClient.getAccount(2L)).thenReturn(new AccountSummary(2L, "100000000002", 20L, "SAVINGS", "INR",
                BigDecimal.ZERO, "ACTIVE"));
        when(accountClient.withdraw(anyLong(), any(), anyString()))
                .thenReturn(new LedgerEntrySummary(1L, "debit", 1L, "DEBIT", BigDecimal.ONE, BigDecimal.ONE, "d"));
        when(accountClient.deposit(anyLong(), any(), anyString()))
                .thenReturn(new LedgerEntrySummary(2L, "credit", 2L, "CREDIT", BigDecimal.ONE, BigDecimal.ONE, "c"));
    }

    private String transfer(String amount) {
        return "{\"sourceAccountId\":1,\"targetAccountId\":2,\"amount\":" + amount + ",\"description\":\"Rent\"}";
    }

    @Test
    void transferIsStoredAndReadable() throws Exception {
        String body = mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(transfer("250.50")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.initiatedBy").value("test-admin"))
                .andReturn().getResponse().getContentAsString();
        long id = objectMapper.readTree(body).get("id").asLong();

        mockMvc.perform(get("/api/v1/transactions/" + id).with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(250.50))
                .andExpect(jsonPath("$.sourceAccountNumber").value("100000000001"))
                .andExpect(jsonPath("$.targetCustomerId").value(20));
        assertThat(repository.findById(id)).get().satisfies(t -> {
            assertThat(t.getSourceEntryReference()).isEqualTo("debit");
            assertThat(t.getTargetEntryReference()).isEqualTo("credit");
        });
    }

    @Test
    void reversedTransferIsRecordedWithTransactionIdInError() throws Exception {
        when(accountClient.deposit(eq(2L), any(), anyString()))
                .thenThrow(new BusinessRuleException("ACCOUNT_NOT_ACTIVE", "Account 100000000002 is FROZEN"));
        String body = mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(transfer("10")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("TRANSFER_REVERSED"))
                .andReturn().getResponse().getContentAsString();
        long id = objectMapper.readTree(body).get("transactionId").asLong();
        mockMvc.perform(get("/api/v1/transactions/" + id).with(READER))
                .andExpect(jsonPath("$.status").value("REVERSED"))
                .andExpect(jsonPath("$.failureCode").value("ACCOUNT_NOT_ACTIVE"));
        verify(accountClient).deposit(eq(1L), any(), anyString()); // refund
    }

    @Test
    void listFiltersByAccountCustomerTypeAndStatus() throws Exception {
        mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content(transfer("1")));
        mockMvc.perform(post("/api/v1/transactions/deposits").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content("{\"accountId\":1,\"amount\":5}"));
        mockMvc.perform(post("/api/v1/transactions/withdrawals").with(ADMIN)
                .contentType(MediaType.APPLICATION_JSON).content("{\"accountId\":2,\"amount\":3}"));

        mockMvc.perform(get("/api/v1/transactions?accountId=2").with(READER))
                .andExpect(jsonPath("$.totalElements").value(2));
        mockMvc.perform(get("/api/v1/transactions?customerId=10").with(READER))
                .andExpect(jsonPath("$.totalElements").value(2));
        mockMvc.perform(get("/api/v1/transactions?type=DEPOSIT").with(READER))
                .andExpect(jsonPath("$.content[0].targetAccountId").value(1))
                .andExpect(jsonPath("$.totalElements").value(1));
        mockMvc.perform(get("/api/v1/transactions?status=COMPLETED&sort=amount,desc").with(READER))
                .andExpect(jsonPath("$.content[0].amount").value(5.0))
                .andExpect(jsonPath("$.totalElements").value(3));
        mockMvc.perform(get("/api/v1/transactions?sort=nope,asc").with(READER))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/transactions/summary?months=1").with(READER))
                .andExpect(jsonPath("$[0].count").value(3))
                .andExpect(jsonPath("$[0].totalAmount").value(9.0))
                .andExpect(jsonPath("$[0].transfers").value(1));
    }

    @Test
    void idempotencyKey_parallelDuplicatesMoveMoneyOnlyOnce() throws Exception {
        int threads = 8;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        List<Callable<Integer>> calls = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            calls.add(() -> mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                            .header("Idempotency-Key", "double-click-key-1")
                            .contentType(MediaType.APPLICATION_JSON).content(transfer("100")))
                    .andReturn().getResponse().getStatus());
        }
        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> f : pool.invokeAll(calls)) {
            statuses.add(f.get());
        }
        pool.shutdown();

        assertThat(statuses).containsOnly(200, 201);
        assertThat(statuses).filteredOn(s -> s == 201).hasSize(1);
        assertThat(repository.count()).isEqualTo(1);
        verify(accountClient, times(1)).withdraw(eq(1L), any(), anyString());

        String body = mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                        .header("Idempotency-Key", "double-click-key-1")
                        .contentType(MediaType.APPLICATION_JSON).content(transfer("999")))
                .andExpect(status().isUnprocessableEntity())
                .andReturn().getResponse().getContentAsString();
        JsonNode error = objectMapper.readTree(body);
        assertThat(error.get("code").asText()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
        assertThat(repository.findAll()).allMatch(t -> t.getStatus() == TransactionStatus.COMPLETED);
    }

    @Test
    void healthIsPublic() throws Exception {
        mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mockMvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
    }
}
