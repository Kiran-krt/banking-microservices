package com.banking.customer.service;

import com.banking.customer.dto.CustomerRequest;
import com.banking.customer.dto.CustomerResponse;
import com.banking.customer.dto.PageResponse;
import org.springframework.data.domain.Pageable;

public interface CustomerService {

    CustomerResponse registerCustomer(CustomerRequest request);

    CustomerResponse getCustomerById(Long id);

    PageResponse<CustomerResponse> getAllCustomers(Pageable pageable);

    CustomerResponse updateCustomer(Long id, CustomerRequest request);

    void deleteCustomer(Long id);
}
