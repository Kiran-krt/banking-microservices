package com.banking.account.client;

import com.banking.account.config.CorrelationIdFilter;
import com.banking.account.dto.CustomerSummary;
import com.banking.account.exception.CustomerNotEligibleException;
import com.banking.account.exception.DownstreamServiceException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withResourceNotFound;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/** Verifies the HTTP contract with Customer Service and how its responses are mapped. */
class CustomerClientTest {

    private MockRestServiceServer server;
    private CustomerClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder()
                .baseUrl("http://customer-service.test")
                .requestInterceptor((request, body, execution) -> {
                    String id = MDC.get(CorrelationIdFilter.MDC_KEY);
                    if (id != null) {
                        request.getHeaders().set(CorrelationIdFilter.HEADER, id);
                    }
                    return execution.execute(request, body);
                });
        server = MockRestServiceServer.bindTo(builder).build();
        client = new CustomerClient(builder.build());
    }

    @AfterEach
    void tearDown() {
        MDC.clear();
    }

    @Test
    void returnsCustomerAndIgnoresUnknownFields() {
        MDC.put(CorrelationIdFilter.MDC_KEY, "corr-123");
        server.expect(requestTo("http://customer-service.test/api/v1/customers/7"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(CorrelationIdFilter.HEADER, "corr-123"))
                .andRespond(withSuccess("""
                        {"id":7,"firstName":"Asha","lastName":"Patil","email":"asha@example.com",
                         "phoneNumber":"9876543210","dateOfBirth":"1990-01-01","status":"ACTIVE",
                         "createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z"}
                        """, MediaType.APPLICATION_JSON));

        CustomerSummary customer = client.getCustomer(7L);

        assertThat(customer.id()).isEqualTo(7L);
        assertThat(customer.isActive()).isTrue();
        server.verify();
    }

    @Test
    void notFound_meansCustomerNotEligible() {
        server.expect(requestTo("http://customer-service.test/api/v1/customers/9")).andRespond(withResourceNotFound());

        assertThatThrownBy(() -> client.getCustomer(9L))
                .isInstanceOf(CustomerNotEligibleException.class)
                .hasMessageContaining("does not exist");
    }

    @Test
    void unauthorized_meansDependencyProblem() {
        server.expect(requestTo("http://customer-service.test/api/v1/customers/1"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        assertThatThrownBy(() -> client.getCustomer(1L)).isInstanceOf(DownstreamServiceException.class);
    }

    @Test
    void serverError_meansUnavailable() {
        server.expect(requestTo("http://customer-service.test/api/v1/customers/1")).andRespond(withServerError());

        assertThatThrownBy(() -> client.getCustomer(1L))
                .isInstanceOf(DownstreamServiceException.class)
                .hasMessage("Customer Service is unavailable");
    }

    @Test
    void emptyBody_meansUnexpectedResponse() {
        server.expect(requestTo("http://customer-service.test/api/v1/customers/1"))
                .andRespond(withSuccess("", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> client.getCustomer(1L)).isInstanceOf(DownstreamServiceException.class);
    }

    @Test
    void connectionFailure_meansUnavailable() {
        RestClient unreachable = RestClient.builder().baseUrl("http://127.0.0.1:1").build();
        CustomerClient offline = new CustomerClient(unreachable);

        assertThatThrownBy(() -> offline.getCustomer(1L))
                .isInstanceOf(DownstreamServiceException.class)
                .hasMessage("Customer Service is unavailable");
    }
}
