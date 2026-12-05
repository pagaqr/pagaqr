#!/bin/sh
# Issues the Compose stack's own certificate authority and the certificate of `demo-db`, once per volume. The store
# and the preparation verify the database by that name (sslmode=verify-full), as a deployment verifies its provider.
set -eu
dir=/tls
if [ -s "$dir/ca.crt" ] && [ -s "$dir/server.crt" ] && [ -s "$dir/server.key" ]; then
  exit 0
fi
umask 077
work=$(mktemp -d)
openssl req -x509 -newkey rsa:3072 -sha256 -days 30 -nodes -subj "/CN=PagaQR Compose CA" \
  -keyout "$work/ca.key" -out "$work/ca.crt" 2>/dev/null
openssl req -newkey rsa:3072 -sha256 -nodes -subj "/CN=demo-db" \
  -keyout "$work/server.key" -out "$work/server.csr" 2>/dev/null
printf 'subjectAltName=DNS:demo-db\nextendedKeyUsage=serverAuth\n' > "$work/ext.cnf"
openssl x509 -req -sha256 -days 30 -in "$work/server.csr" -CA "$work/ca.crt" -CAkey "$work/ca.key" \
  -CAcreateserial -extfile "$work/ext.cnf" -out "$work/server.crt" 2>/dev/null
# Postgres reads its key only when its own user owns it and nobody else can.
install -m 0600 -o postgres -g postgres "$work/server.key" "$dir/server.key"
install -m 0644 "$work/server.crt" "$dir/server.crt"
install -m 0644 "$work/ca.crt" "$dir/ca.crt"
rm -rf "$work"
