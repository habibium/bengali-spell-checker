# Build from the repository root:
#   docker build -f apps/web/Dockerfile .
# The dictionary and wasm glue are gitignored, so this image builds them.

FROM node:24-bookworm AS node

FROM rust:1-bookworm AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl python3 brotli gzip \
  && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local /usr/local
RUN npm install -g pnpm@10.13.1
WORKDIR /src
COPY . .
RUN set -eu; \
  arch="$(uname -m)"; \
  case "$arch" in \
    x86_64) triple=x86_64-unknown-linux-musl ;; \
    aarch64) triple=aarch64-unknown-linux-musl ;; \
    *) echo "unsupported architecture: $arch" >&2; exit 1 ;; \
  esac; \
  version="$(python3 -c 'import pathlib; lines=pathlib.Path("Cargo.lock").read_text().splitlines(); print(next(lines[i+1].split(chr(34))[1] for i,line in enumerate(lines) if line=="name = "+chr(34)+"wasm-bindgen"+chr(34)))')"; \
  asset="wasm-bindgen-${version}-${triple}"; \
  curl -fsSL -o /tmp/wb.tgz "https://github.com/rustwasm/wasm-bindgen/releases/download/${version}/${asset}.tar.gz"; \
  tar -xzf /tmp/wb.tgz -C /tmp; \
  install -m 755 "/tmp/${asset}/wasm-bindgen" /usr/local/bin/wasm-bindgen; \
  wasm-bindgen --version
RUN rustup target add wasm32-unknown-unknown
RUN pnpm install --frozen-lockfile
RUN pnpm --filter web build
RUN python3 -c 'import os, subprocess; root="/src/apps/web/dist"; exts={".html",".js",".css",".wasm",".svg",".txt",".aff",".dic",".freq",".variants",".removals",".names",".compounds",".json",".ico",".xml"}; \
[ (subprocess.check_call(["gzip","-9","-c",path], stdout=open(path+".gz","wb")), subprocess.check_call(["brotli","-q","11","-c",path], stdout=open(path+".br","wb")), (os.path.getsize(path+".gz")>=size and os.remove(path+".gz")), (os.path.getsize(path+".br")>=size and os.remove(path+".br"))) \
  for dirpath,_,files in os.walk(root) for name in files if os.path.splitext(name)[1] in exts and not name.endswith(".gz") and not name.endswith(".br") for path in [os.path.join(dirpath,name)] for size in [os.path.getsize(path)] ]'

FROM alpine:3.22
RUN apk add --no-cache nginx nginx-mod-http-brotli \
  && mkdir -p /var/log/nginx /var/lib/nginx/tmp /usr/share/nginx/html /var/run
COPY apps/web/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /src/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
CMD ["nginx", "-g", "daemon off;"]
