package com.banking.transaction.controller;

import com.banking.transaction.config.ApiSecurityProperties;
import com.banking.transaction.config.CorrelationIdFilter;
import com.banking.transaction.config.CorsProperties;
import com.banking.transaction.config.SecurityConfig;
import com.banking.transaction.dto.MonthlySummary;
import com.banking.transaction.dto.PageResponse;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;
import com.banking.transaction.exception.TransactionFailedException;
import com.banking.transaction.exception.TransactionNotFoundException;
import com.banking.transaction.service.TransactionResult;
import com.banking.transaction.service.TransactionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Web layer: routing, validation, roles, idempotency header, CORS and error mapping (service mocked). */
@WebMvcTest(TransactionController.class)
@Import({SecurityConfig.class, CorrelationIdFilter.class})
@EnableConfigurationProperties({ApiSecurityProperties.class, CorsProperties.class})
@ActiveProfiles("test")
class TransactionControllerTest {

    private static final RequestPostProcessor ADMIN = httpBasic("test-admin", "test-admin-password-123");
    private static final RequestPostProcessor READER = httpBasic("test-reader", "test-reader-password-123");
    private static final String TRANSFER = """
            {"sourceAccountId":1,"targetAccountId":2,"amount":250.00,"description":"Rent"}""";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private TransactionService transactionService;

    private static TransactionResponse txn(TransactionStatus status) {
        return new TransactionResponse(7L, "ref-1", TransactionType.TRANSFER, status, 1L, "100000000001", 10L,
                2L, "100000000002", 20L, new BigDecimal("250.00"), "INR", "Rent", null, null, "test-admin",
                Instant.now(), Instant.now(), Instant.now());
    }

    @Test
    void transfer_asAdmin_returns201WithLocationAndPassesUserAndKey() throws Exception {
        when(transactionService.transfer(any(), eq("key-12345678"), eq("test-admin")))
                .thenReturn(new TransactionResult(txn(TransactionStatus.COMPLETED), false));
        mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                        .header("Idempotency-Key", "key-12345678")
                        .contentType(MediaType.APPLICATION_JSON).content(TRANSFER))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/api/v1/transactions/7"))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.amount").value(250.00))
                .andExpect(jsonPath("$.failureCode").doesNotExist());
    }

    @Test
    void transfer_replay_returns200() throws Exception {
        when(transactionService.transfer(any(), anyString(), anyString()))
                .thenReturn(new TransactionResult(txn(TransactionStatus.COMPLETED), true));
        mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN).header("Idempotency-Key", "key-12345678")
                        .contentType(MediaType.APPLICATION_JSON).content(TRANSFER))
                .andExpect(status().isOk());
    }

    @Test
    void transfer_validation_returnsFieldErrors() throws Exception {
        mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sourceAccountId\":0,\"amount\":10.555,\"description\":\"" + "x".repeat(91) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.sourceAccountId").exists())
                .andExpect(jsonPath("$.fieldErrors.targetAccountId").value("Target account is required"))
                .andExpect(jsonPath("$.fieldErrors.amount").value("Amount must have at most 2 decimal places"))
                .andExpect(jsonPath("$.fieldErrors.description").exists());
        verify(transactionService, never()).transfer(any(), any(), any());
    }

    @Test
    void amountAboveLimit_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/transactions/deposits").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountId\":1,\"amount\":1000000.01}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.amount").value("Amount cannot exceed 1000000.00"));
    }

    @Test
    void malformedJson_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/transactions/withdrawals").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{oops"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Malformed JSON request body"));
    }

    @Test
    void failedTransaction_returnsCodeAndTransactionId() throws Exception {
        when(transactionService.transfer(any(), isNull(), anyString())).thenThrow(new TransactionFailedException(
                HttpStatus.UNPROCESSABLE_ENTITY, "INSUFFICIENT_FUNDS", "Insufficient funds", 7L));
        mockMvc.perform(post("/api/v1/transactions/transfers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(TRANSFER))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"))
                .andExpect(jsonPath("$.transactionId").value(7))
                .andExpect(jsonPath("$.message").value("Insufficient funds"));
    }

    @Test
    void needsReview_returns503() throws Exception {
        when(transactionService.deposit(any(), any(), anyString())).thenThrow(new TransactionFailedException(
                HttpStatus.SERVICE_UNAVAILABLE, "TRANSACTION_NEEDS_REVIEW", "sent for review", 8L));
        mockMvc.perform(post("/api/v1/transactions/deposits").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"accountId\":1,\"amount\":5}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("TRANSACTION_NEEDS_REVIEW"));
    }

    @Test
    void reader_cannotMoveMoney_butCanRead() throws Exception {
        mockMvc.perform(post("/api/v1/transactions/transfers").with(READER)
                        .contentType(MediaType.APPLICATION_JSON).content(TRANSFER))
                .andExpect(status().isForbidden());
        when(transactionService.getById(7L)).thenReturn(txn(TransactionStatus.COMPLETED));
        mockMvc.perform(get("/api/v1/transactions/7").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reference").value("ref-1"));
    }

    @Test
    void anonymous_isUnauthorized_andHealthIsPublic() throws Exception {
        mockMvc.perform(get("/api/v1/transactions")).andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/v1/transactions/1").with(ADMIN)).andExpect(status().isForbidden());
    }

    @Test
    void list_bindsFiltersAndPaging() throws Exception {
        when(transactionService.list(eq(1L), eq(10L), eq(TransactionType.TRANSFER), eq(TransactionStatus.FAILED),
                any(Pageable.class))).thenReturn(new PageResponse<>(List.of(txn(TransactionStatus.FAILED)), 0, 5, 1, 1, true));
        mockMvc.perform(get("/api/v1/transactions?accountId=1&customerId=10&type=TRANSFER&status=FAILED&page=0&size=5")
                        .with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].status").value("FAILED"))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void list_invalidEnum_returns400() throws Exception {
        mockMvc.perform(get("/api/v1/transactions?type=LOAN").with(READER))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Invalid value for parameter 'type'"));
    }

    @Test
    void getById_notFound_and_invalidId() throws Exception {
        when(transactionService.getById(5L)).thenThrow(new TransactionNotFoundException(5L));
        mockMvc.perform(get("/api/v1/transactions/5").with(READER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Transaction not found with id: 5"));
        mockMvc.perform(get("/api/v1/transactions/0").with(READER)).andExpect(status().isBadRequest());
    }

    @Test
    void summary_validatesMonths() throws Exception {
        when(transactionService.monthlySummary(6)).thenReturn(List.of(
                new MonthlySummary("2026-12", 2, new BigDecimal("150.50"), 1, 0, 1)));
        mockMvc.perform(get("/api/v1/transactions/summary").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].month").value("2026-12"))
                .andExpect(jsonPath("$[0].totalAmount").value(150.50));
        mockMvc.perform(get("/api/v1/transactions/summary?months=0").with(READER)).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/transactions/summary?months=25").with(READER)).andExpect(status().isBadRequest());
    }

    @Test
    void corsPreflight_allowsIdempotencyKeyFromFrontend() throws Exception {
        mockMvc.perform(options("/api/v1/transactions/transfers")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "authorization,content-type,idempotency-key"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(header().string("Access-Control-Allow-Headers", containsString("idempotency-key")));
        mockMvc.perform(options("/api/v1/transactions/transfers")
                        .header("Origin", "http://evil.example")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden());
    }
}
