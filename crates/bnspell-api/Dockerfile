FROM rust:1.100-slim-bookworm AS builder
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates/bengali-spell-checker ./crates/bengali-spell-checker
COPY crates/bnspell-api ./crates/bnspell-api
RUN cargo build --release --locked -p bnspell-api

FROM debian:bookworm-slim
COPY --from=builder /src/target/release/bnspell-api /usr/local/bin/bnspell-api
COPY packages/bengali-spell-checker/dictionary/bn_BD.aff packages/bengali-spell-checker/dictionary/bn_BD.dic packages/bengali-spell-checker/dictionary/bn_BD.freq packages/bengali-spell-checker/dictionary/bn_BD.variants packages/bengali-spell-checker/dictionary/bn_BD.removals packages/bengali-spell-checker/dictionary/bn_BD.names packages/bengali-spell-checker/dictionary/bn_BD.compounds /opt/bnspell/dictionary/
ENV HOST=0.0.0.0
ENV PORT=8787
ENV BNSPELL_DICT=/opt/bnspell/dictionary
EXPOSE 8787
USER nobody
ENTRYPOINT ["/usr/local/bin/bnspell-api"]
