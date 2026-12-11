package com.banking.account.controller;

import com.banking.account.config.ApiSecurityProperties;
import com.banking.account.config.CorrelationIdFilter;
import com.banking.account.config.CorsProperties;
import com.banking.account.config.SecurityConfig;
import com.banking.account.dto.AccountResponse;
import com.banking.account.dto.LedgerEntryResponse;
import com.banking.account.dto.PageResponse;
import com.banking.account.entity.AccountStatus;
import com.banking.account.entity.AccountType;
import com.banking.account.entity.EntryType;
import com.banking.account.exception.AccountNotFoundException;
import com.banking.account.exception.DownstreamServiceException;
import com.banking.account.exception.InsufficientFundsException;
import com.banking.account.service.AccountService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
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
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Web layer: routing, validation, security roles, CORS and error mapping (service mocked). */
@WebMvcTest(AccountController.class)
@Import({SecurityConfig.class, CorrelationIdFilter.class})
@EnableConfigurationProperties({ApiSecurityProperties.class, CorsProperties.class})
@ActiveProfiles("test")
class AccountControllerTest {

    private static final RequestPostProcessor ADMIN = httpBasic("test-admin", "test-admin-password-123");
    private static final RequestPostProcessor READER = httpBasic("test-reader", "test-reader-password-123");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AccountService accountService;

    private static AccountResponse account(long id) {
        return new AccountResponse(id, "100000000001", 7L, AccountType.SAVINGS, "INR", new BigDecimal("250.00"),
                AccountStatus.ACTIVE, Instant.now(), Instant.now(), null);
    }

    private static LedgerEntryResponse entry(EntryType type) {
        return new LedgerEntryResponse(1L, "4f1c2c7e-0000-4000-8000-000000000001", 1L, type,
                new BigDecimal("50.00"), new BigDecimal("300.00"), "Deposit", Instant.now());
    }

    @Test
    void openAccount_returns201WithLocation() throws Exception {
        when(accountService.openAccount(any())).thenReturn(account(1L));

        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":7,\"accountType\":\"SAVINGS\",\"initialDeposit\":250}"))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", containsString("/api/v1/accounts/1")))
                .andExpect(jsonPath("$.accountNumber").value("100000000001"))
                .andExpect(jsonPath("$.balance").value(250.00))
                .andExpect(jsonPath("$.closedAt").doesNotExist());
    }

    @Test
    void openAccount_invalidBody_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":-1,\"initialDeposit\":10.555}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.customerId").exists())
                .andExpect(jsonPath("$.fieldErrors.accountType").value("Account type is required"))
                .andExpect(jsonPath("$.fieldErrors.initialDeposit").exists());
        verify(accountService, never()).openAccount(any());
    }

    @Test
    void openAccount_unknownAccountType_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":7,\"accountType\":\"CRYPTO\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Malformed JSON request body"));
    }

    @Test
    void openAccount_asReader_returns403() throws Exception {
        mockMvc.perform(post("/api/v1/accounts").with(READER).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":7,\"accountType\":\"SAVINGS\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void customerServiceDown_returns503() throws Exception {
        when(accountService.openAccount(any())).thenThrow(new DownstreamServiceException("Customer Service is unavailable"));

        mockMvc.perform(post("/api/v1/accounts").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":7,\"accountType\":\"SAVINGS\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("DEPENDENCY_UNAVAILABLE"));
    }

    @Test
    void getAccount_asReader_returns200() throws Exception {
        when(accountService.getAccount(1L)).thenReturn(account(1L));

        mockMvc.perform(get("/api/v1/accounts/1").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("INR"));
    }

    @Test
    void getAccount_notFound_returns404() throws Exception {
        when(accountService.getAccount(9L)).thenThrow(new AccountNotFoundException(9L));

        mockMvc.perform(get("/api/v1/accounts/9").with(READER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Account not found with id: 9"));
    }

    @Test
    void getAccount_invalidId_returns400() throws Exception {
        mockMvc.perform(get("/api/v1/accounts/0").with(READER)).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/accounts/abc").with(READER)).andExpect(status().isBadRequest());
    }

    @Test
    void listAccounts_passesFilters() throws Exception {
        when(accountService.listAccounts(eq(7L), eq(AccountStatus.ACTIVE), any()))
                .thenReturn(new PageResponse<>(List.of(account(1L)), 0, 20, 1, 1, true));

        mockMvc.perform(get("/api/v1/accounts?customerId=7&status=ACTIVE").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void listAccounts_withoutFilters() throws Exception {
        when(accountService.listAccounts(isNull(), isNull(), any()))
                .thenReturn(new PageResponse<>(List.of(), 0, 20, 0, 0, true));

        mockMvc.perform(get("/api/v1/accounts").with(READER)).andExpect(status().isOk());
    }

    @Test
    void listAccounts_invalidStatus_returns400() throws Exception {
        mockMvc.perform(get("/api/v1/accounts?status=DELETED").with(READER)).andExpect(status().isBadRequest());
    }

    @Test
    void deposit_returns201() throws Exception {
        when(accountService.deposit(eq(1L), any())).thenReturn(entry(EntryType.CREDIT));

        mockMvc.perform(post("/api/v1/accounts/1/deposit").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":50.00,\"description\":\"Cash\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.entryType").value("CREDIT"))
                .andExpect(jsonPath("$.balanceAfter").value(300.00));
    }

    @Test
    void deposit_zeroOrNegativeAmount_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/accounts/1/deposit").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.amount").value("Amount must be at least 0.01"));
        mockMvc.perform(post("/api/v1/accounts/1/deposit").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":-5}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void withdraw_insufficientFunds_returns422WithCode() throws Exception {
        when(accountService.withdraw(eq(1L), any())).thenThrow(new InsufficientFundsException());

        mockMvc.perform(post("/api/v1/accounts/1/withdraw").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":1000}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_FUNDS"))
                .andExpect(jsonPath("$.correlationId").exists());
    }

    @Test
    void withdraw_asReader_returns403() throws Exception {
        mockMvc.perform(post("/api/v1/accounts/1/withdraw").with(READER).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":1}"))
                .andExpect(status().isForbidden());
        verify(accountService, never()).withdraw(any(), any());
    }

    @Test
    void changeStatus_returns200() throws Exception {
        when(accountService.changeStatus(eq(1L), any())).thenReturn(account(1L));

        mockMvc.perform(patch("/api/v1/accounts/1/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FROZEN\",\"reason\":\"Suspicious activity\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void changeStatus_missingStatus_returns400() throws Exception {
        mockMvc.perform(patch("/api/v1/accounts/1/status").with(ADMIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.status").value("Status is required"));
    }

    @Test
    void entries_asReader_returns200() throws Exception {
        when(accountService.getEntries(eq(1L), any()))
                .thenReturn(new PageResponse<>(List.of(entry(EntryType.DEBIT)), 0, 20, 1, 1, true));

        mockMvc.perform(get("/api/v1/accounts/1/entries").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].entryType").value("DEBIT"));
    }

    @Test
    void delete_isNotSupported() throws Exception {
        mockMvc.perform(delete("/api/v1/accounts/1").with(ADMIN)).andExpect(status().isMethodNotAllowed());
    }

    @Test
    void noCredentials_returns401WithoutBrowserPopup() throws Exception {
        mockMvc.perform(get("/api/v1/accounts").header("X-Requested-With", "XMLHttpRequest"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("WWW-Authenticate"));
    }

    @Test
    void corsPreflight_fromFrontend_allowsPatch() throws Exception {
        mockMvc.perform(options("/api/v1/accounts/1/status")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "PATCH"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
    }

    @Test
    void corsPreflight_fromUnknownOrigin_isRejected() throws Exception {
        mockMvc.perform(options("/api/v1/accounts")
                        .header("Origin", "https://evil.example.com")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden());
    }
}
