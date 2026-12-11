package com.banking.customer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.banking.customer.repository.CustomerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration test: starts the full application (security, JPA, Flyway, H2 database)
 * and exercises the complete customer lifecycle over HTTP.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CustomerApiIT {

    private static final RequestPostProcessor ADMIN = httpBasic("test-admin", "test-admin-password-123");
    private static final RequestPostProcessor READER = httpBasic("test-reader", "test-reader-password-123");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CustomerRepository customerRepository;

    @BeforeEach
    void cleanDatabase() {
        customerRepository.deleteAll();
    }

    private static String body(String email, String firstName) {
        return """
                {"firstName":"%s","lastName":"Thorat","email":"%s",
                 "phoneNumber":"+919876543210","dateOfBirth":"1995-05-20","address":"Pune"}
                """.formatted(firstName, email);
    }

    private long register(String email) throws Exception {
        String json = mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body(email, "Kiran")))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode node = objectMapper.readTree(json);
        return node.get("id").asLong();
    }

    @Test
    void fullCustomerLifecycle() throws Exception {
        long id = register("Kiran@Example.com");

        mockMvc.perform(get("/api/v1/customers/" + id).with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("kiran@example.com"))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.createdAt").exists());

        mockMvc.perform(put("/api/v1/customers/" + id).with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body("kiran.new@example.com", "KiranUpdated")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firstName").value("KiranUpdated"))
                .andExpect(jsonPath("$.email").value("kiran.new@example.com"));

        mockMvc.perform(delete("/api/v1/customers/" + id).with(ADMIN))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/v1/customers/" + id).with(READER))
                .andExpect(status().isNotFound());
        assertThat(customerRepository.count()).isZero();
    }

    @Test
    void getAllCustomers_isPaginated() throws Exception {
        register("a@example.com");
        register("b@example.com");
        register("c@example.com");

        mockMvc.perform(get("/api/v1/customers?page=0&size=2").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(2))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.last").value(false));
    }

    @Test
    void duplicateEmail_isRejectedCaseInsensitively() throws Exception {
        register("dup@example.com");

        mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body("DUP@example.com", "Other")))
                .andExpect(status().isConflict());
    }

    @Test
    void updateToEmailOfAnotherCustomer_isRejected() throws Exception {
        register("first@example.com");
        long second = register("second@example.com");

        mockMvc.perform(put("/api/v1/customers/" + second).with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(body("first@example.com", "X")))
                .andExpect(status().isConflict());
    }

    @Test
    void validationErrors_return400() throws Exception {
        mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.email").exists());
    }

    @Test
    void healthEndpoints_arePublic() throws Exception {
        mockMvc.perform(get("/actuator/health")).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
        mockMvc.perform(get("/actuator/health/liveness")).andExpect(status().isOk());
        mockMvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
    }

    @Test
    void sensitiveActuatorEndpoints_areNotExposed() throws Exception {
        mockMvc.perform(get("/actuator/env").with(ADMIN)).andExpect(status().isForbidden());
    }

    @Test
    void unauthenticatedRequests_areRejected() throws Exception {
        mockMvc.perform(get("/api/v1/customers")).andExpect(status().isUnauthorized());
    }
}
