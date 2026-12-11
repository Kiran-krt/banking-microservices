package com.banking.customer.service;

import com.banking.customer.dto.CustomerRequest;
import com.banking.customer.dto.CustomerResponse;
import com.banking.customer.dto.PageResponse;
import com.banking.customer.entity.Customer;
import com.banking.customer.entity.CustomerStatus;
import com.banking.customer.exception.CustomerNotFoundException;
import com.banking.customer.exception.DuplicateEmailException;
import com.banking.customer.repository.CustomerRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CustomerServiceImplTest {

    @Mock
    private CustomerRepository customerRepository;

    @InjectMocks
    private CustomerServiceImpl customerService;

    private static CustomerRequest request(String email) {
        return new CustomerRequest("  Kiran ", "Thorat", email, "+919876543210",
                LocalDate.of(1995, 5, 20), "Pune, Maharashtra", null);
    }

    private static Customer existing(Long id) {
        Customer c = new Customer();
        c.setId(id);
        c.setFirstName("Old");
        c.setLastName("Name");
        c.setEmail("old@example.com");
        c.setPhoneNumber("9876543210");
        c.setDateOfBirth(LocalDate.of(1990, 1, 1));
        c.setStatus(CustomerStatus.ACTIVE);
        return c;
    }

    @Test
    void registerCustomer_savesNormalizedCustomer() {
        when(customerRepository.existsByEmailIgnoreCase("kiran@example.com")).thenReturn(false);
        when(customerRepository.save(any(Customer.class))).thenAnswer(inv -> {
            Customer c = inv.getArgument(0);
            c.setId(1L);
            return c;
        });

        CustomerResponse response = customerService.registerCustomer(request("  Kiran@Example.COM "));

        ArgumentCaptor<Customer> captor = ArgumentCaptor.forClass(Customer.class);
        verify(customerRepository).save(captor.capture());
        assertThat(captor.getValue().getEmail()).isEqualTo("kiran@example.com");
        assertThat(captor.getValue().getFirstName()).isEqualTo("Kiran");
        assertThat(response.id()).isEqualTo(1L);
    }

    @Test
    void registerCustomer_duplicateEmail_throwsConflict() {
        when(customerRepository.existsByEmailIgnoreCase("kiran@example.com")).thenReturn(true);

        assertThatThrownBy(() -> customerService.registerCustomer(request("kiran@example.com")))
                .isInstanceOf(DuplicateEmailException.class);
        verify(customerRepository, never()).save(any());
    }

    @Test
    void getCustomerById_found() {
        when(customerRepository.findById(5L)).thenReturn(Optional.of(existing(5L)));

        assertThat(customerService.getCustomerById(5L).email()).isEqualTo("old@example.com");
    }

    @Test
    void getCustomerById_notFound_throws() {
        when(customerRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> customerService.getCustomerById(99L))
                .isInstanceOf(CustomerNotFoundException.class)
                .hasMessageContaining("99");
    }

    @Test
    void getAllCustomers_returnsPage() {
        PageRequest pageable = PageRequest.of(0, 10);
        when(customerRepository.findAll(pageable))
                .thenReturn(new PageImpl<>(List.of(existing(1L), existing(2L)), pageable, 2));

        PageResponse<CustomerResponse> page = customerService.getAllCustomers(pageable);

        assertThat(page.content()).hasSize(2);
        assertThat(page.totalElements()).isEqualTo(2);
        assertThat(page.last()).isTrue();
    }

    @Test
    void updateCustomer_updatesFields() {
        Customer customer = existing(3L);
        when(customerRepository.findById(3L)).thenReturn(Optional.of(customer));
        when(customerRepository.existsByEmailIgnoreCaseAndIdNot("new@example.com", 3L)).thenReturn(false);
        when(customerRepository.saveAndFlush(customer)).thenReturn(customer);

        CustomerRequest update = new CustomerRequest("New", "Name", "new@example.com", "9999999999",
                LocalDate.of(1990, 1, 1), null, CustomerStatus.INACTIVE);
        CustomerResponse response = customerService.updateCustomer(3L, update);

        assertThat(response.firstName()).isEqualTo("New");
        assertThat(response.email()).isEqualTo("new@example.com");
        assertThat(response.status()).isEqualTo(CustomerStatus.INACTIVE);
        assertThat(response.address()).isNull();
    }

    @Test
    void updateCustomer_emailTakenByAnotherCustomer_throws() {
        when(customerRepository.findById(3L)).thenReturn(Optional.of(existing(3L)));
        when(customerRepository.existsByEmailIgnoreCaseAndIdNot("taken@example.com", 3L)).thenReturn(true);

        assertThatThrownBy(() -> customerService.updateCustomer(3L, request("taken@example.com")))
                .isInstanceOf(DuplicateEmailException.class);
        verify(customerRepository, never()).saveAndFlush(any());
    }

    @Test
    void updateCustomer_notFound_throws() {
        when(customerRepository.findById(42L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> customerService.updateCustomer(42L, request("a@example.com")))
                .isInstanceOf(CustomerNotFoundException.class);
    }

    @Test
    void deleteCustomer_deletesExisting() {
        Customer customer = existing(7L);
        when(customerRepository.findById(7L)).thenReturn(Optional.of(customer));

        customerService.deleteCustomer(7L);

        verify(customerRepository).delete(customer);
    }

    @Test
    void deleteCustomer_notFound_throws() {
        when(customerRepository.findById(8L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> customerService.deleteCustomer(8L))
                .isInstanceOf(CustomerNotFoundException.class);
        verify(customerRepository, never()).delete(any());
    }
}
