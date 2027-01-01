# [LAYER: INFRASTRUCTURE]
FROM rust:1.88-slim-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
COPY src ./src
RUN cargo build --release --locked 2>/dev/null || cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 meow96
USER meow96
WORKDIR /app
COPY --from=builder /app/target/release/meow96 /usr/local/bin/meow96
ENV MEOW96_BIND=0.0.0.0:8080
# Recommended open-source default: single_tenant (set multi_tenant or leave unset for /setup wizard)
ENV MEOW96_DEPLOYMENT_MODE=single_tenant
EXPOSE 8080
ENTRYPOINT ["meow96", "serve"]
