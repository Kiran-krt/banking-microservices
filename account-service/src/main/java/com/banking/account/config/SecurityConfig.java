package com.banking.account.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.time.Duration;
import java.util.List;

/**
 * Security rules:
 *  - Health/info endpoints are public (needed by Kubernetes probes and the load balancer).
 *  - GET account endpoints: role READER or ADMIN.
 *  - POST/PATCH account endpoints (open, deposit, withdraw, status): role ADMIN only.
 *  - Everything else is denied.
 * The API is stateless (no HTTP session, no cookies), so CSRF protection is not needed.
 *
 * NOTE: HTTP Basic is used to keep this first service self-contained. In production on EKS,
 * replace it with OAuth2/JWT (e.g. Amazon Cognito or Keycloak) via spring-boot-starter-oauth2-resource-server.
 */
@Configuration
public class SecurityConfig {

    static final String ROLE_ADMIN = "ADMIN";
    static final String ROLE_READER = "READER";

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/error").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/accounts", "/api/v1/accounts/**")
                            .hasAnyRole(ROLE_READER, ROLE_ADMIN)
                        .requestMatchers("/api/v1/accounts", "/api/v1/accounts/**").hasRole(ROLE_ADMIN)
                        .anyRequest().denyAll())
                .httpBasic(Customizer.withDefaults())
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);
        return http.build();
    }

    /**
     * CORS for browser clients on other origins (only those listed in CORS_ALLOWED_ORIGINS).
     * Preflight (OPTIONS) requests are answered before authentication.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource(CorsProperties corsProperties) {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(corsProperties.allowedOrigins());
        config.setAllowedMethods(List.of("GET", "POST", "PATCH", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept",
                "X-Requested-With", CorrelationIdFilter.HEADER));
        config.setExposedHeaders(List.of("Location", CorrelationIdFilter.HEADER));
        config.setAllowCredentials(false); // the Authorization header is sent explicitly; no cookies used
        config.setMaxAge(Duration.ofHours(1));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    public UserDetailsService userDetailsService(ApiSecurityProperties properties, PasswordEncoder encoder) {
        return new InMemoryUserDetailsManager(
                User.withUsername(properties.adminUsername())
                        .password(encoder.encode(properties.adminPassword()))
                        .roles(ROLE_ADMIN)
                        .build(),
                User.withUsername(properties.readerUsername())
                        .password(encoder.encode(properties.readerPassword()))
                        .roles(ROLE_READER)
                        .build());
    }
}
