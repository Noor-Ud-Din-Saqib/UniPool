#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

# Docker and K3s can take a minute to recover after Codespaces resumes.
for attempt in {1..40}; do
  if kubectl get nodes --request-timeout=5s >/dev/null 2>&1; then
    break
  fi
  sleep 3
done
kubectl get nodes --request-timeout=5s >/dev/null
kubectl rollout status deployment/unipool --timeout=180s
kubectl rollout status deployment/grafana --timeout=180s
if ! curl --fail --silent --retry 20 --retry-delay 3 --retry-all-errors \
  http://localhost:3000/health; then
  echo 'UniPool did not become healthy after the Codespace restart.' >&2
  exit 1
fi
printf '\n'

runner_dir="$HOME/actions-runner"
if [[ -f "$runner_dir/.runner" ]] && ! pgrep -u "$(id -u)" -f "$runner_dir/bin/Runner.Listener run" >/dev/null; then
  (
    cd "$runner_dir"
    nohup ./run.sh > "$runner_dir/runner.log" 2>&1 < /dev/null &
  )
fi

if ! curl --fail --silent --show-error --max-time 2 http://127.0.0.1:3001/api/health >/dev/null 2>&1; then
  nohup kubectl port-forward service/grafana 3001:3000 --address 0.0.0.0 \
    > /tmp/unipool-grafana-port-forward.log 2>&1 < /dev/null &
fi

echo 'UniPool and Grafana are running. In Codespaces Ports, make ports 3000 and 3001 Public for the evaluator.'
