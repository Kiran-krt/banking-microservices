package com.banking.transaction.client;

import com.banking.transaction.config.CorrelationIdFilter;
import com.banking.transaction.exception.BusinessRuleException;
import com.banking.transaction.exception.DownstreamServiceException;
import com.banking.transaction.exception.OutcomeUnknownException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.net.ConnectException;
import java.net.http.HttpTimeoutException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withResourceNotFound;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** HTTP contract with Account Service and how each kind of answer is mapped. */
class AccountClientTest {

    private static final String BASE = "http://account-service.test/api/v1/accounts";

    private MockRestServiceServer server;
    private AccountClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder()
                .baseUrl("http://account-service.test")
                .requestInterceptor((request, body, execution) -> {
                    String id = MDC.get(CorrelationIdFilter.MDC_KEY);
                    if (id != null) {
                        request.getHeaders().set(CorrelationIdFilter.HEADER, id);
                    }
                    return execution.execute(request, body);
                });
        server = MockRestServiceServer.bindTo(builder).build();
        client = new AccountClient(builder.build());
    }

    @AfterEach
    void tearDown() {
        MDC.clear();
    }

    @Test
    void getAccount_readsAccountAndIgnoresUnknownFields() {
        server.expect(requestTo(BASE + "/1")).andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"id":1,"accountNumber":"100000000001","customerId":10,"accountType":"SAVINGS","currency":"INR",
                         "balance":1000.50,"status":"ACTIVE","createdAt":"2026-12-11T10:00:00Z","futureField":true}
                        """, MediaType.APPLICATION_JSON));
        AccountSummary account = client.getAccount(1L);
        assertThat(account.accountNumber()).isEqualTo("100000000001");
        assertThat(account.balance()).isEqualByComparingTo("1000.50");
        server.verify();
    }

    @Test
    void getAccount_notFound_isBusinessError() {
        server.expect(requestTo(BASE + "/9")).andRespond(withResourceNotFound());
        assertThatThrownBy(() -> client.getAccount(9L))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("code", "ACCOUNT_NOT_FOUND");
    }

    @Test
    void getAccount_serverError_isUnavailable() {
        server.expect(requestTo(BASE + "/1")).andRespond(withServerError());
        assertThatThrownBy(() -> client.getAccount(1L)).isInstanceOf(DownstreamServiceException.class);
    }

    @Test
    void withdraw_postsMoneyRequestWithCorrelationId() {
        MDC.put(CorrelationIdFilter.MDC_KEY, "corr-1");
        server.expect(requestTo(BASE + "/1/withdraw"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-1"))
                .andExpect(content().json("{\"amount\":250.00,\"description\":\"[TXN r D] Rent\"}", true))
                .andRespond(withStatus(HttpStatus.CREATED).contentType(MediaType.APPLICATION_JSON).body("""
                        {"id":3,"reference":"entry-ref","accountId":1,"entryType":"DEBIT","amount":250.00,
                         "balanceAfter":750.00,"description":"[TXN r D] Rent","createdAt":"2026-12-11T10:00:00Z"}
                        """));
        LedgerEntrySummary entry = client.withdraw(1L, new BigDecimal("250.00"), "[TXN r D] Rent");
        assertThat(entry.reference()).isEqualTo("entry-ref");
        assertThat(entry.balanceAfter()).isEqualByComparingTo("750.00");
        server.verify();
    }

    @Test
    void businessError_passesCodeAndMessageThrough() {
        server.expect(requestTo(BASE + "/1/withdraw")).andRespond(withStatus(HttpStatus.UNPROCESSABLE_ENTITY)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"status\":422,\"code\":\"INSUFFICIENT_FUNDS\",\"message\":\"Insufficient funds in account 100000000001\"}"));
        assertThatThrownBy(() -> client.withdraw(1L, BigDecimal.ONE, "d"))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessage("Insufficient funds in account 100000000001")
                .hasFieldOrPropertyWithValue("code", "INSUFFICIENT_FUNDS");
    }

    @Test
    void conflict_isRetryableBusinessError() {
        server.expect(requestTo(BASE + "/1/deposit")).andRespond(withStatus(HttpStatus.CONFLICT));
        assertThatThrownBy(() -> client.deposit(1L, BigDecimal.ONE, "d"))
                .hasFieldOrPropertyWithValue("code", "CONCURRENT_UPDATE");
    }

    @Test
    void badRequest_isRejected() {
        server.expect(requestTo(BASE + "/1/deposit")).andRespond(withStatus(HttpStatus.BAD_REQUEST)
                .contentType(MediaType.APPLICATION_JSON).body("{\"message\":\"Validation failed\"}"));
        assertThatThrownBy(() -> client.deposit(1L, BigDecimal.ONE, "d"))
                .hasFieldOrPropertyWithValue("code", "REQUEST_REJECTED")
                .hasMessage("Validation failed");
    }

    @Test
    void wrongServiceCredentials_isUnavailable() {
        server.expect(requestTo(BASE + "/1/deposit")).andRespond(withStatus(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> client.deposit(1L, BigDecimal.ONE, "d")).isInstanceOf(DownstreamServiceException.class);
    }

    @Test
    void connectionRefused_isDefinitelyNotApplied() {
        server.expect(requestTo(BASE + "/1/deposit")).andRespond(withException(new ConnectException("refused")));
        assertThatThrownBy(() -> client.deposit(1L, BigDecimal.ONE, "d")).isInstanceOf(DownstreamServiceException.class);
    }

    @Test
    void readTimeout_isOutcomeUnknown() {
        server.expect(requestTo(BASE + "/1/withdraw")).andRespond(withException(new HttpTimeoutException("read timed out")));
        assertThatThrownBy(() -> client.withdraw(1L, BigDecimal.ONE, "d")).isInstanceOf(OutcomeUnknownException.class);
    }

    @Test
    void serverErrorOnMoneyCall_isOutcomeUnknown() {
        server.expect(requestTo(BASE + "/1/withdraw")).andRespond(withServerError());
        assertThatThrownBy(() -> client.withdraw(1L, BigDecimal.ONE, "d")).isInstanceOf(OutcomeUnknownException.class);
    }

    @Test
    void findEntryByTag_searchesRecentEntries() {
        server.expect(requestTo(BASE + "/1/entries?page=0&size=50&sort=id,desc")).andRespond(withSuccess("""
                {"content":[
                  {"id":9,"reference":"other","entryType":"CREDIT","amount":5,"description":"Deposit"},
                  {"id":8,"reference":"mine","entryType":"DEBIT","amount":5,"description":"[TXN abc D] Rent"}],
                 "page":0,"size":50,"totalElements":2,"totalPages":1,"last":true}
                """, MediaType.APPLICATION_JSON));
        assertThat(client.findEntryByTag(1L, "[TXN abc D]", 50)).get()
                .extracting(LedgerEntrySummary::reference).isEqualTo("mine");
    }

    @Test
    void findEntryByTag_notFound_isEmpty_andErrorIsUnknown() {
        server.expect(requestTo(BASE + "/1/entries?page=0&size=50&sort=id,desc"))
                .andRespond(withSuccess("{\"content\":[]}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE + "/2/entries?page=0&size=50&sort=id,desc")).andRespond(withServerError());
        assertThat(client.findEntryByTag(1L, "[TXN abc D]", 50)).isEmpty();
        assertThatThrownBy(() -> client.findEntryByTag(2L, "[TXN abc D]", 50)).isInstanceOf(OutcomeUnknownException.class);
    }
}
