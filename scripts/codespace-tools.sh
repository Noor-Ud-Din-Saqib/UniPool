#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$HOME/.local/bin"
export PATH="$HOME/.local/bin:$PATH"
if ! grep -q 'export PATH="$HOME/.local/bin:$PATH"' "$HOME/.bashrc"; then
  printf '\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$HOME/.bashrc"
fi
K3D_VERSION=v5.9.0
K3D_SHA256=06d8f25bc3a971c4eb29e0ff08429b180402db0f4dec838c9eac427e296800a0
curl -fsSL --retry 5 --retry-all-errors --retry-delay 2 "https://github.com/k3d-io/k3d/releases/download/${K3D_VERSION}/k3d-linux-amd64" -o "$HOME/.local/bin/k3d"
printf '%s  %s\n' "$K3D_SHA256" "$HOME/.local/bin/k3d" | sha256sum --check
chmod +x "$HOME/.local/bin/k3d"
KUBECTL_VERSION=$("$HOME/.local/bin/k3d" version | awk '$1=="k3s" && $2=="version" {split($3, parts, "-"); print parts[1]}')
test -n "$KUBECTL_VERSION"
curl -fsSL --retry 5 --retry-all-errors --retry-delay 2 "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/amd64/kubectl" -o "$HOME/.local/bin/kubectl"
KUBECTL_SHA256=$(curl -fsSL --retry 5 --retry-all-errors --retry-delay 2 "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/amd64/kubectl.sha256")
printf '%s  %s\n' "$KUBECTL_SHA256" "$HOME/.local/bin/kubectl" | sha256sum --check
chmod +x "$HOME/.local/bin/kubectl"
"$HOME/.local/bin/k3d" version
"$HOME/.local/bin/kubectl" version --client
