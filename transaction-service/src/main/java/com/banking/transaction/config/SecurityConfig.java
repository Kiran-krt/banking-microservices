package com.banking.transaction.config;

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
 *  - Health/info endpoints are public (Kubernetes probes, load balancer).
 *  - GET transaction endpoints: role READER or ADMIN.
 *  - POST (deposit, withdrawal, transfer): role ADMIN only.
 *  - Everything else is denied.
 * Stateless API (no session, no cookies), so CSRF protection is not needed.
 *
 * NOTE: HTTP Basic keeps the services self-contained. In production on EKS replace it with
 * OAuth2/JWT (e.g. Amazon Cognito or Keycloak) via spring-boot-starter-oauth2-resource-server.
 */
@Configuration
public class SecurityConfig {

    static final String ROLE_ADMIN = "ADMIN";
    static final String ROLE_READER = "READER";
    public static final String IDEMPOTENCY_HEADER = "Idempotency-Key";

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/error").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/transactions", "/api/v1/transactions/**")
                            .hasAnyRole(ROLE_READER, ROLE_ADMIN)
                        .requestMatchers(HttpMethod.POST, "/api/v1/transactions/**").hasRole(ROLE_ADMIN)
                        .anyRequest().denyAll())
                .httpBasic(Customizer.withDefaults())
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);
        return http.build();
    }

    /** CORS for browser clients on the origins listed in CORS_ALLOWED_ORIGINS (preflight answered before auth). */
    @Bean
    public CorsConfigurationSource corsConfigurationSource(CorsProperties corsProperties) {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(corsProperties.allowedOrigins());
        config.setAllowedMethods(List.of("GET", "POST", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept",
                "X-Requested-With", CorrelationIdFilter.HEADER, IDEMPOTENCY_HEADER));
        config.setExposedHeaders(List.of("Location", CorrelationIdFilter.HEADER));
        config.setAllowCredentials(false);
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
