#!/bin/sh
set -eu

version=12.25.1
arch=$(node -p 'process.arch')
case "$arch" in
  x64) sha=0dbd93e82b5234ef218c6e8521290e699d8f5bf3a9ca7a17713fa3584878e310e0481b7af2b81b8c621bce35d2289faf1f69a4a14c5a51909c2cbbac055a9e97 ;;
  arm64) sha=e79362ebecde6e72f6cddbcaab6ded6421166ed3d230a790d4cc09030a83a92fd58c3fd9ea14f40652524c5bc729482b58e0719c7e74d624c8c9080b543f827f ;;
  ppc64) sha=c776fd550cab9878b52087a30c6a995ab76681bb5357faa013749c6b435562663a813d5c02f90a16aead42f1c9120784767cbb8462a5fb5b24e9890a46cd527e ;;
  s390x) sha=e6474978e5e7b353bf3d8a9d476664ff4722ff4982cf52e16890c803a362a8d760171c020bab9f453062bbdbb8141fc5d8c5812cf0edc87c70ce971b04508ff5 ;;
  *) printf '%s\n' 'Unsupported pnpm bootstrap architecture' >&2; exit 1 ;;
esac
scratch=$(mktemp -d)
archive="$scratch/pnpm-exe.linux-$arch-$version.tgz"
npm pack "@pnpm/exe.linux-$arch@$version" --ignore-scripts --pack-destination "$scratch" --silent
printf '%s  %s\n' "$sha" "$archive" | sha512sum --check --strict
tar -xOf "$archive" package/pnpm > /usr/local/bin/pnpm
chmod 0755 /usr/local/bin/pnpm
test "$(pnpm --version)" = "$version"
