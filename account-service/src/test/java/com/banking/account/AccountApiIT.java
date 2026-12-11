package com.banking.account;

import com.banking.account.client.CustomerClient;
import com.banking.account.dto.CustomerSummary;
import com.banking.account.dto.MoneyRequest;
import com.banking.account.exception.CustomerNotEligibleException;
import com.banking.account.exception.InsufficientFundsException;
import com.banking.account.repository.AccountRepository;
import com.banking.account.repository.LedgerEntryRepository;
import com.banking.account.service.AccountService;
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
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration test: full application (security, JPA, Flyway, H2, row locking).
 * Only the remote Customer Service is replaced by a mock.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountApiIT {

    private static final RequestPostProcessor ADMIN = httpBasic("test-admin", "test-admin-password-123");
    private static final RequestPostProcessor READER = httpBasic("test-reader", "test-reader-password-123");

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private AccountRepository accountRepository;
    @Autowired
    private LedgerEntryRepository ledgerEntryRepository;
    @Autowired
    private AccountService accountService;

    @MockitoBean
    private CustomerClient customerClient;

    @BeforeEach
    void setUp() {
        ledgerEntryRepository.deleteAll();
        accountRepository.deleteAll();
        when(customerClient.getCustomer(7L)).thenReturn(new CustomerSummary(7L, "Asha", "Patil", "ACTIVE"));
        when(customerClient.getCustomer(8L)).thenReturn(new CustomerSummary(8L, "Rahul", "D", "BLOCKED"));
        when(customerClient.getCustomer(404L)).thenThrow(new CustomerNotEligibleException("Customer 404 does not exist"));
    }

    private long open(String type, String initialDeposit) throws Exception {
        String json = mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":7,\"accountType\":\"" + type + "\",\"initialDeposit\":" + initialDeposit + "}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode node = objectMapper.readTree(json);
        assertThat(node.get("accountNumber").asText()).matches("\\d{12}");
        return node.get("id").asLong();
    }

    private void money(long id, String op, String amount, int expectedStatus) throws Exception {
        mockMvc.perform(post("/api/v1/accounts/" + id + "/" + op).with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":" + amount + "}"))
                .andExpect(status().is(expectedStatus));
    }

    @Test
    void fullAccountLifecycle() throws Exception {
        long id = open("SAVINGS", "1000.00");

        money(id, "deposit", "250.50", 201);
        money(id, "withdraw", "200.25", 201);

        mockMvc.perform(get("/api/v1/accounts/" + id).with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.balance").value(1050.25))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.customerId").value(7));

        // History: newest first, balanceAfter consistent with each movement
        mockMvc.perform(get("/api/v1/accounts/" + id + "/entries").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.content[0].entryType").value("DEBIT"))
                .andExpect(jsonPath("$.content[0].balanceAfter").value(1050.25))
                .andExpect(jsonPath("$.content[2].description").value("Initial deposit"));

        // Overdraft is refused and balance is unchanged
        mockMvc.perform(post("/api/v1/accounts/" + id + "/withdraw").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":5000}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"));

        // Freeze blocks money movement, unfreeze allows it again
        mockMvc.perform(patch("/api/v1/accounts/" + id + "/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FROZEN\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("FROZEN"));
        money(id, "deposit", "1", 422);
        mockMvc.perform(patch("/api/v1/accounts/" + id + "/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACTIVE\"}"))
                .andExpect(status().isOk());

        // Close only with zero balance
        mockMvc.perform(patch("/api/v1/accounts/" + id + "/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BALANCE_NOT_ZERO"));
        money(id, "withdraw", "1050.25", 201);
        mockMvc.perform(patch("/api/v1/accounts/" + id + "/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CLOSED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CLOSED"))
                .andExpect(jsonPath("$.closedAt").exists());

        // Closed is final
        mockMvc.perform(patch("/api/v1/accounts/" + id + "/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"ACTIVE\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_CHANGE"));
    }

    @Test
    void customerChecks() throws Exception {
        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":8,\"accountType\":\"SAVINGS\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("CUSTOMER_NOT_ELIGIBLE"));
        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":404,\"accountType\":\"SAVINGS\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value("Customer 404 does not exist"));
        assertThat(accountRepository.count()).isZero();
    }

    @Test
    void fixedDepositRules() throws Exception {
        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":7,\"accountType\":\"FIXED_DEPOSIT\",\"initialDeposit\":500}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("FD_MINIMUM_NOT_MET"));
        long fd = open("FIXED_DEPOSIT", "5000");
        money(fd, "withdraw", "1", 422);
    }

    @Test
    void listByCustomerAndStatus_andUniqueAccountNumbers() throws Exception {
        open("SAVINGS", "0");
        open("CURRENT", "10");
        long third = open("SAVINGS", "0");
        mockMvc.perform(patch("/api/v1/accounts/" + third + "/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"FROZEN\"}")).andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/accounts?customerId=7").with(READER))
                .andExpect(jsonPath("$.totalElements").value(3));
        mockMvc.perform(get("/api/v1/accounts?customerId=7&status=FROZEN").with(READER))
                .andExpect(jsonPath("$.totalElements").value(1));
        mockMvc.perform(get("/api/v1/accounts?customerId=99").with(READER))
                .andExpect(jsonPath("$.totalElements").value(0));
        mockMvc.perform(get("/api/v1/accounts?sort=balance,desc").with(READER))
                .andExpect(jsonPath("$.content[0].balance").value(10.00));
        mockMvc.perform(get("/api/v1/accounts?sort=notAField").with(READER))
                .andExpect(status().isBadRequest());

        assertThat(accountRepository.findAll().stream().map(a -> a.getAccountNumber()).distinct()).hasSize(3);
    }

    /**
     * 20 parallel withdrawals of 100 on a balance of 1000: exactly 10 must succeed and the balance must
     * end at exactly 0 - proves the row lock prevents lost updates and overdrafts.
     */
    @Test
    void concurrentWithdrawals_neverOverdraw() throws Exception {
        long id = open("SAVINGS", "1000.00");
        ExecutorService pool = Executors.newFixedThreadPool(8);
        List<Callable<Boolean>> tasks = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            tasks.add(() -> {
                try {
                    accountService.withdraw(id, new MoneyRequest(new BigDecimal("100.00"), "parallel"));
                    return true;
                } catch (InsufficientFundsException e) {
                    return false;
                }
            });
        }
        int succeeded = 0;
        for (Future<Boolean> f : pool.invokeAll(tasks)) {
            if (f.get()) {
                succeeded++;
            }
        }
        pool.shutdown();

        assertThat(succeeded).isEqualTo(10);
        assertThat(accountRepository.findById(id).orElseThrow().getBalance()).isEqualByComparingTo("0.00");
        assertThat(ledgerEntryRepository.findAll()).hasSize(11); // initial deposit + 10 withdrawals
    }

    @Test
    void securityAndHealth() throws Exception {
        mockMvc.perform(get("/api/v1/accounts")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/accounts").with(READER).contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":7,\"accountType\":\"SAVINGS\"}")).andExpect(status().isForbidden());
        mockMvc.perform(get("/actuator/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
        mockMvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
        mockMvc.perform(get("/actuator/env").with(ADMIN)).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/accounts/12345").with(READER)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/accounts/12345/entries").with(READER)).andExpect(status().isNotFound());
    }
}
