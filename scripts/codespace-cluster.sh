#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
docker info >/dev/null
if ! k3d cluster list | grep -q '^unipool '; then
  k3d cluster create unipool --servers 1 --agents 0 --port '3000:30080@server:0' --k3s-arg '--disable=traefik@server:0'
fi
kubectl wait --for=condition=Ready node --all --timeout=180s
kubectl get nodes
