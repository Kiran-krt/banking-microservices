package com.banking.customer.controller;

import com.banking.customer.config.ApiSecurityProperties;
import com.banking.customer.config.CorrelationIdFilter;
import com.banking.customer.config.SecurityConfig;
import com.banking.customer.dto.CustomerResponse;
import com.banking.customer.dto.PageResponse;
import com.banking.customer.entity.CustomerStatus;
import com.banking.customer.exception.CustomerNotFoundException;
import com.banking.customer.exception.DuplicateEmailException;
import com.banking.customer.service.CustomerService;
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

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Web-layer unit test: controller + validation + security + exception handler, service mocked. */
@WebMvcTest(CustomerController.class)
@Import({SecurityConfig.class, CorrelationIdFilter.class})
@EnableConfigurationProperties({ApiSecurityProperties.class, com.banking.customer.config.CorsProperties.class})
@ActiveProfiles("test")
class CustomerControllerTest {

    private static final RequestPostProcessor ADMIN = httpBasic("test-admin", "test-admin-password-123");
    private static final RequestPostProcessor READER = httpBasic("test-reader", "test-reader-password-123");

    private static final String VALID_BODY = """
            {"firstName":"Kiran","lastName":"Thorat","email":"kiran@example.com",
             "phoneNumber":"+919876543210","dateOfBirth":"1995-05-20","address":"Pune"}
            """;

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private CustomerService customerService;

    private static CustomerResponse sample(long id) {
        return new CustomerResponse(id, "Kiran", "Thorat", "kiran@example.com", "+919876543210",
                LocalDate.of(1995, 5, 20), "Pune", CustomerStatus.ACTIVE, Instant.now(), Instant.now());
    }

    @Test
    void register_returns201WithLocation() throws Exception {
        when(customerService.registerCustomer(any())).thenReturn(sample(1L));

        mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", containsString("/api/v1/customers/1")))
                .andExpect(header().exists(CorrelationIdFilter.HEADER))
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.status").value("ACTIVE"));
    }

    @Test
    void register_invalidBody_returns400WithFieldErrors() throws Exception {
        String invalid = """
                {"firstName":"","lastName":"Thorat","email":"not-an-email",
                 "phoneNumber":"12","dateOfBirth":"2999-01-01"}
                """;

        mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(invalid))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Validation failed"))
                .andExpect(jsonPath("$.fieldErrors.firstName").exists())
                .andExpect(jsonPath("$.fieldErrors.email").exists())
                .andExpect(jsonPath("$.fieldErrors.phoneNumber").exists())
                .andExpect(jsonPath("$.fieldErrors.dateOfBirth").exists());
        verify(customerService, never()).registerCustomer(any());
    }

    @Test
    void register_malformedJson_returns400() throws Exception {
        mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content("{bad json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Malformed JSON request body"));
    }

    @Test
    void register_duplicateEmail_returns409() throws Exception {
        when(customerService.registerCustomer(any())).thenThrow(new DuplicateEmailException());

        mockMvc.perform(post("/api/v1/customers").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
                .andExpect(status().isConflict());
    }

    @Test
    void register_asReader_returns403() throws Exception {
        mockMvc.perform(post("/api/v1/customers").with(READER)
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
                .andExpect(status().isForbidden());
    }

    @Test
    void anyEndpoint_withoutCredentials_returns401() throws Exception {
        mockMvc.perform(get("/api/v1/customers/1")).andExpect(status().isUnauthorized());
    }

    @Test
    void wrongPassword_returns401() throws Exception {
        mockMvc.perform(get("/api/v1/customers/1").with(httpBasic("test-admin", "wrong-password-xyz")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void getById_asReader_returns200() throws Exception {
        when(customerService.getCustomerById(1L)).thenReturn(sample(1L));

        mockMvc.perform(get("/api/v1/customers/1").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("kiran@example.com"));
    }

    @Test
    void getById_notFound_returns404() throws Exception {
        when(customerService.getCustomerById(9L)).thenThrow(new CustomerNotFoundException(9L));

        mockMvc.perform(get("/api/v1/customers/9").with(READER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Customer not found with id: 9"))
                .andExpect(jsonPath("$.correlationId").exists());
    }

    @Test
    void getById_invalidId_returns400() throws Exception {
        mockMvc.perform(get("/api/v1/customers/abc").with(READER)).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/customers/-5").with(READER)).andExpect(status().isBadRequest());
    }

    @Test
    void getAll_returnsPage() throws Exception {
        when(customerService.getAllCustomers(any()))
                .thenReturn(new PageResponse<>(List.of(sample(1L), sample(2L)), 0, 20, 2, 1, true));

        mockMvc.perform(get("/api/v1/customers").with(READER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(2))
                .andExpect(jsonPath("$.totalElements").value(2));
    }

    @Test
    void update_returns200() throws Exception {
        when(customerService.updateCustomer(eq(1L), any())).thenReturn(sample(1L));

        mockMvc.perform(put("/api/v1/customers/1").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON).content(VALID_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1));
    }

    @Test
    void update_invalidBody_returns400WithFieldErrors() throws Exception {
        mockMvc.perform(put("/api/v1/customers/1").with(ADMIN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"firstName\":\"\",\"lastName\":\"Thorat\",\"email\":\"bad\",\"phoneNumber\":\"1\",\"dateOfBirth\":\"1995-05-20\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Validation failed"))
                .andExpect(jsonPath("$.fieldErrors.firstName").exists())
                .andExpect(jsonPath("$.fieldErrors.email").exists())
                .andExpect(jsonPath("$.fieldErrors.phoneNumber").exists());
        verify(customerService, never()).updateCustomer(any(), any());
    }

    @Test
    void delete_returns204() throws Exception {
        mockMvc.perform(delete("/api/v1/customers/1").with(ADMIN)).andExpect(status().isNoContent());
        verify(customerService).deleteCustomer(1L);
    }

    @Test
    void delete_asReader_returns403() throws Exception {
        mockMvc.perform(delete("/api/v1/customers/1").with(READER)).andExpect(status().isForbidden());
        verify(customerService, never()).deleteCustomer(any());
    }

    @Test
    void delete_notFound_returns404() throws Exception {
        doThrow(new CustomerNotFoundException(5L)).when(customerService).deleteCustomer(5L);

        mockMvc.perform(delete("/api/v1/customers/5").with(ADMIN)).andExpect(status().isNotFound());
    }

    @Test
    void unexpectedError_returns500WithoutInternalDetails() throws Exception {
        when(customerService.getCustomerById(1L)).thenThrow(new IllegalStateException("db password=secret"));

        mockMvc.perform(get("/api/v1/customers/1").with(READER))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.message").value("An unexpected error occurred"));
    }

    @Test
    void corsPreflight_fromAllowedOrigin_isAccepted() throws Exception {
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .options("/api/v1/customers")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
    }

    @Test
    void corsPreflight_fromUnknownOrigin_isRejected() throws Exception {
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .options("/api/v1/customers")
                        .header("Origin", "https://evil.example.com")
                        .header("Access-Control-Request-Method", "DELETE"))
                .andExpect(status().isForbidden());
    }

    @Test
    void ajaxRequestWithoutCredentials_returns401WithoutBrowserLoginPopup() throws Exception {
        mockMvc.perform(get("/api/v1/customers").header("X-Requested-With", "XMLHttpRequest"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().doesNotExist("WWW-Authenticate"));
    }

    @Test
    void correlationId_fromClientIsEchoed() throws Exception {
        when(customerService.getCustomerById(1L)).thenReturn(sample(1L));

        mockMvc.perform(get("/api/v1/customers/1").with(READER).header(CorrelationIdFilter.HEADER, "abc-123"))
                .andExpect(header().string(CorrelationIdFilter.HEADER, "abc-123"));
    }

    @Test
    void correlationId_unsafeValueIsReplaced() throws Exception {
        when(customerService.getCustomerById(1L)).thenReturn(sample(1L));

        mockMvc.perform(get("/api/v1/customers/1").with(READER)
                        .header(CorrelationIdFilter.HEADER, "bad value\nINJECTED"))
                .andExpect(header().string(CorrelationIdFilter.HEADER,
                        org.hamcrest.Matchers.not(containsString("INJECTED"))));
    }
}
