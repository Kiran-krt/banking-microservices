package com.banking.transaction.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/**
 * Browser origins allowed to call this API directly (CORS), e.g. the Vite dev server http://localhost:5173.
 * Empty by default = no cross-origin access. In Kubernetes the frontend's nginx proxies /api on the same
 * origin, so CORS is not needed there.
 */
@ConfigurationProperties(prefix = "app.cors")
public record CorsProperties(List<String> allowedOrigins) {

    public CorsProperties {
        allowedOrigins = allowedOrigins == null
                ? List.of()
                : allowedOrigins.stream().map(String::trim).filter(origin -> !origin.isEmpty()).toList();
    }
}
