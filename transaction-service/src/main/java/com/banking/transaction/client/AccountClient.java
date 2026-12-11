package com.banking.transaction.client;

import com.banking.transaction.exception.BusinessRuleException;
import com.banking.transaction.exception.DownstreamServiceException;
import com.banking.transaction.exception.OutcomeUnknownException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.math.BigDecimal;
import java.net.ConnectException;
import java.net.UnknownHostException;
import java.net.http.HttpConnectTimeoutException;
import java.util.Optional;

/**
 * Calls Account Service (the owner of balances).
 *
 * Error mapping:
 *   404                        -> 422 ACCOUNT_NOT_FOUND
 *   422 (business rule)        -> 422 with Account Service's code and message (e.g. INSUFFICIENT_FUNDS)
 *   400 / 409                  -> 422 (request refused, nothing changed)
 *   401 / 403                  -> 503, logged as error (our service credentials are wrong)
 *   connection refused/timeout -> 503, the money call was definitely NOT applied
 *   read timeout / 5xx         -> money calls: OutcomeUnknownException (may have been applied - reconcile);
 *                                 read calls: 503
 */
@Component
public class AccountClient {

    private static final Logger log = LoggerFactory.getLogger(AccountClient.class);
    private static final String UNAVAILABLE = "Account Service is unavailable";

    private final RestClient restClient;

    public AccountClient(@Qualifier("accountServiceRestClient") RestClient restClient) {
        this.restClient = restClient;
    }

    public AccountSummary getAccount(long accountId) {
        try {
            AccountSummary account = restClient.get()
                    .uri("/api/v1/accounts/{id}", accountId)
                    .retrieve()
                    .body(AccountSummary.class);
            if (account == null) {
                throw new DownstreamServiceException("Account Service returned an empty response");
            }
            return account;
        } catch (HttpClientErrorException e) {
            throw mapClientError(e, accountId);
        } catch (HttpServerErrorException e) {
            log.warn("Account Service error status {}", e.getStatusCode().value());
            throw new DownstreamServiceException(UNAVAILABLE);
        } catch (RestClientException e) {
            log.warn("Account Service unreachable: {}", e.getClass().getSimpleName());
            throw new DownstreamServiceException(UNAVAILABLE);
        }
    }

    public LedgerEntrySummary deposit(long accountId, BigDecimal amount, String description) {
        return moveMoney(accountId, "deposit", amount, description);
    }

    public LedgerEntrySummary withdraw(long accountId, BigDecimal amount, String description) {
        return moveMoney(accountId, "withdraw", amount, description);
    }

    /**
     * Looks for a ledger entry whose description starts with the given tag among the most recent entries.
     * Used after an uncertain money call to find out whether it was applied.
     */
    public Optional<LedgerEntrySummary> findEntryByTag(long accountId, String tag, int lookback) {
        try {
            LedgerEntryPage page = restClient.get()
                    .uri("/api/v1/accounts/{id}/entries?page=0&size={size}&sort=id,desc", accountId, lookback)
                    .retrieve()
                    .body(LedgerEntryPage.class);
            if (page == null || page.content() == null) {
                return Optional.empty();
            }
            return page.content().stream()
                    .filter(e -> e.description() != null && e.description().startsWith(tag))
                    .findFirst();
        } catch (RestClientException e) {
            log.warn("Could not read ledger of account {}: {}", accountId, e.getClass().getSimpleName());
            throw new OutcomeUnknownException("Could not check the account history");
        }
    }

    private LedgerEntrySummary moveMoney(long accountId, String operation, BigDecimal amount, String description) {
        try {
            LedgerEntrySummary entry = restClient.post()
                    .uri("/api/v1/accounts/{id}/{operation}", accountId, operation)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(new MoneyRequestBody(amount, description))
                    .retrieve()
                    .body(LedgerEntrySummary.class);
            if (entry == null) {
                throw new OutcomeUnknownException("Account Service returned an empty response");
            }
            return entry;
        } catch (HttpClientErrorException e) {
            throw mapClientError(e, accountId);
        } catch (HttpServerErrorException e) {
            log.warn("Account Service {} on account {} returned {}", operation, accountId, e.getStatusCode().value());
            throw new OutcomeUnknownException("Account Service failed during " + operation);
        } catch (ResourceAccessException e) {
            if (isConnectFailure(e)) {
                log.warn("Account Service not reachable for {}: {}", operation, rootCause(e).getClass().getSimpleName());
                throw new DownstreamServiceException(UNAVAILABLE);
            }
            log.warn("Account Service {} on account {} timed out", operation, accountId);
            throw new OutcomeUnknownException("Account Service did not answer in time during " + operation);
        } catch (RestClientException e) {
            log.warn("Unexpected Account Service response: {}", e.getClass().getSimpleName());
            throw new OutcomeUnknownException("Account Service returned an unexpected response");
        }
    }

    private RuntimeException mapClientError(HttpClientErrorException e, long accountId) {
        int status = e.getStatusCode().value();
        if (status == HttpStatus.NOT_FOUND.value()) {
            return new BusinessRuleException("ACCOUNT_NOT_FOUND", "Account " + accountId + " does not exist");
        }
        if (status == HttpStatus.UNAUTHORIZED.value() || status == HttpStatus.FORBIDDEN.value()) {
            log.error("Account Service rejected our credentials with status {} - check ACCOUNT_SERVICE_USERNAME/PASSWORD",
                    status);
            return new DownstreamServiceException("Account Service rejected the request");
        }
        AccountServiceError body = readError(e);
        if (status == HttpStatus.UNPROCESSABLE_ENTITY.value() && body != null && body.code() != null) {
            return new BusinessRuleException(body.code(), body.message());
        }
        if (status == HttpStatus.CONFLICT.value()) {
            return new BusinessRuleException("CONCURRENT_UPDATE", "The account is busy, please try again");
        }
        String message = body != null && body.message() != null ? body.message() : "Request refused by Account Service";
        return new BusinessRuleException("REQUEST_REJECTED", message);
    }

    private static AccountServiceError readError(HttpClientErrorException e) {
        try {
            return e.getResponseBodyAs(AccountServiceError.class);
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    private static boolean isConnectFailure(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof ConnectException || t instanceof HttpConnectTimeoutException
                    || t instanceof UnknownHostException) {
                return true;
            }
        }
        return false;
    }

    private static Throwable rootCause(Throwable e) {
        Throwable t = e;
        while (t.getCause() != null && t.getCause() != t) {
            t = t.getCause();
        }
        return t;
    }
}
