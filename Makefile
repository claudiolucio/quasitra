.PHONY: setup test build demo web

setup:
	rustup target add wasm32v1-none
	npm ci

test:
	cargo fmt --all --check
	cargo test --workspace --locked
	npm run typecheck
	node scripts/verify-mldsa.mjs --local

build:
	stellar contract build --locked

demo: build
	node --experimental-strip-types scripts/test-account.mjs target/wasm32v1-none/release/quasitra_account.wasm --migration --fresh

web: build
	npm run web
