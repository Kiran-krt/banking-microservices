# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Transaction Service image - multi-stage build
#   Stage 1 (build):   compile and package the jar with Maven + JDK 21
#   Stage 2 (runtime): small JRE-only image, runs as a non-root user
# Tests are NOT run here; they run in the CI pipeline before the image is built.
# For maximum reproducibility, pin base images by digest (image@sha256:...) in production.
# ---------------------------------------------------------------------------

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /workspace

# Download dependencies first so this layer is cached when only source code changes
COPY pom.xml .
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp dependency:go-offline

COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp package -DskipTests \
    && java -Djarmode=tools -jar target/transaction-service.jar extract --layers --launcher --destination target/extracted

# ---------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine AS runtime

ARG APP_VERSION=1.0.0
ARG GIT_COMMIT=unknown
LABEL org.opencontainers.image.title="transaction-service" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.vendor="banking-microservices"

# Patch OS packages and create a dedicated non-root user (fixed UID for Kubernetes runAsUser)
RUN apk upgrade --no-cache \
    && addgroup -S -g 10001 app \
    && adduser -S -u 10001 -G app -h /app app

WORKDIR /app

# Copy layers from least to most frequently changing for better caching
COPY --from=build --chown=app:app /workspace/target/extracted/dependencies/ ./
COPY --from=build --chown=app:app /workspace/target/extracted/spring-boot-loader/ ./
COPY --from=build --chown=app:app /workspace/target/extracted/snapshot-dependencies/ ./
COPY --from=build --chown=app:app /workspace/target/extracted/application/ ./

USER 10001:10001

# JVM tuned for containers: heap is a percentage of the container memory limit
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom" \
    SERVER_PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD wget -q -O /dev/null http://localhost:8080/actuator/health/liveness || exit 1

ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
