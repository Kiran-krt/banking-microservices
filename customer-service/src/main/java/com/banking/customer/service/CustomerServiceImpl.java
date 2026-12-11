package com.banking.customer.service;

import com.banking.customer.dto.CustomerRequest;
import com.banking.customer.dto.CustomerResponse;
import com.banking.customer.dto.PageResponse;
import com.banking.customer.entity.Customer;
import com.banking.customer.exception.CustomerNotFoundException;
import com.banking.customer.exception.DuplicateEmailException;
import com.banking.customer.repository.CustomerRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

/**
 * Business logic for customers.
 * Logs only customer IDs, never personal data (email, phone, DOB), to keep logs PII-free.
 */
@Service
@Transactional(readOnly = true)
public class CustomerServiceImpl implements CustomerService {

    private static final Logger log = LoggerFactory.getLogger(CustomerServiceImpl.class);

    private final CustomerRepository customerRepository;

    public CustomerServiceImpl(CustomerRepository customerRepository) {
        this.customerRepository = customerRepository;
    }

    @Override
    @Transactional
    public CustomerResponse registerCustomer(CustomerRequest request) {
        String email = normalizeEmail(request.email());
        if (customerRepository.existsByEmailIgnoreCase(email)) {
            throw new DuplicateEmailException();
        }
        Customer customer = new Customer();
        applyRequest(customer, request, email);
        Customer saved = customerRepository.save(customer);
        log.info("Registered customer id={}", saved.getId());
        return CustomerResponse.from(saved);
    }

    @Override
    public CustomerResponse getCustomerById(Long id) {
        return CustomerResponse.from(findOrThrow(id));
    }

    @Override
    public PageResponse<CustomerResponse> getAllCustomers(Pageable pageable) {
        return PageResponse.from(customerRepository.findAll(pageable).map(CustomerResponse::from));
    }

    @Override
    @Transactional
    public CustomerResponse updateCustomer(Long id, CustomerRequest request) {
        Customer customer = findOrThrow(id);
        String email = normalizeEmail(request.email());
        if (customerRepository.existsByEmailIgnoreCaseAndIdNot(email, id)) {
            throw new DuplicateEmailException();
        }
        applyRequest(customer, request, email);
        Customer saved = customerRepository.saveAndFlush(customer);
        log.info("Updated customer id={}", id);
        return CustomerResponse.from(saved);
    }

    @Override
    @Transactional
    public void deleteCustomer(Long id) {
        Customer customer = findOrThrow(id);
        customerRepository.delete(customer);
        log.info("Deleted customer id={}", id);
    }

    private Customer findOrThrow(Long id) {
        return customerRepository.findById(id).orElseThrow(() -> new CustomerNotFoundException(id));
    }

    private static void applyRequest(Customer customer, CustomerRequest request, String normalizedEmail) {
        customer.setFirstName(request.firstName().trim());
        customer.setLastName(request.lastName().trim());
        customer.setEmail(normalizedEmail);
        customer.setPhoneNumber(request.phoneNumber().trim());
        customer.setDateOfBirth(request.dateOfBirth());
        customer.setAddress(request.address() == null ? null : request.address().trim());
        if (request.status() != null) {
            customer.setStatus(request.status());
        }
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
