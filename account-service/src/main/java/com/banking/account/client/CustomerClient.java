package com.banking.account.client;

import com.banking.account.dto.CustomerSummary;
import com.banking.account.exception.CustomerNotEligibleException;
import com.banking.account.exception.DownstreamServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Calls Customer Service: GET /api/v1/customers/{id}.
 * Maps its answers to Account Service errors so callers get a clear message:
 *   404              -> customer does not exist (422 to our client)
 *   401/403          -> our service credentials are wrong (503, logged as error)
 *   5xx / timeout    -> Customer Service unavailable (503)
 */
@Component
public class CustomerClient {

    private static final Logger log = LoggerFactory.getLogger(CustomerClient.class);

    private final RestClient restClient;

    public CustomerClient(@Qualifier("customerServiceRestClient") RestClient restClient) {
        this.restClient = restClient;
    }

    public CustomerSummary getCustomer(Long customerId) {
        try {
            CustomerSummary customer = restClient.get()
                    .uri("/api/v1/customers/{id}", customerId)
                    .retrieve()
                    .body(CustomerSummary.class);
            if (customer == null) {
                throw new DownstreamServiceException("Customer Service returned an empty response");
            }
            return customer;
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode().isSameCodeAs(HttpStatus.NOT_FOUND)) {
                throw new CustomerNotEligibleException("Customer " + customerId + " does not exist");
            }
            log.error("Customer Service rejected the request with status {} - check service credentials",
                    e.getStatusCode().value());
            throw new DownstreamServiceException("Customer Service rejected the request");
        } catch (HttpServerErrorException e) {
            log.warn("Customer Service error status {}", e.getStatusCode().value());
            throw new DownstreamServiceException("Customer Service is unavailable");
        } catch (ResourceAccessException e) {
            log.warn("Customer Service unreachable: {}", e.getClass().getSimpleName());
            throw new DownstreamServiceException("Customer Service is unavailable");
        } catch (RestClientException e) {
            log.warn("Unexpected Customer Service response: {}", e.getClass().getSimpleName());
            throw new DownstreamServiceException("Customer Service returned an unexpected response");
        }
    }
}
