#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
cd "$(dirname "$0")/.."
kubectl config use-context k3d-unipool >/dev/null
kubectl apply -f k8s/configmap.yaml -f k8s/mysql-pvc.yaml -f k8s/mysql-service.yaml
kubectl create configmap unipool-schema --from-file=schema.sql=database/schema.sql --dry-run=client -o yaml | kubectl apply -f -
if ! kubectl get secret unipool-secret >/dev/null 2>&1; then
  kubectl create secret generic unipool-secret \
    --from-literal=DB_PASSWORD="$(openssl rand -hex 24)" \
    --from-literal=MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)" \
    --from-literal=JWT_SECRET="$(openssl rand -hex 48)"
fi
if ! kubectl get secret grafana-secret >/dev/null 2>&1; then
  kubectl create secret generic grafana-secret --from-literal=ADMIN_PASSWORD="$(openssl rand -hex 16)"
fi
kubectl apply -f k8s/mysql-deployment.yaml
kubectl rollout status deployment/mysql --timeout=240s
kubectl apply -f k8s/app-service.yaml -f k8s/app-deployment.yaml
kubectl rollout status deployment/unipool --timeout=240s
kubectl apply -f monitoring/prometheus-config.yaml -f monitoring/prometheus-deployment.yaml
kubectl apply -f monitoring/loki-config.yaml -f monitoring/loki-deployment.yaml
kubectl apply -f monitoring/promtail-config.yaml -f monitoring/promtail-deployment.yaml
kubectl create configmap grafana-dashboard --from-file=unipool.json=monitoring/grafana-dashboard.json --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f monitoring/grafana-deployment.yaml
kubectl rollout status deployment/prometheus --timeout=240s
kubectl rollout status deployment/loki --timeout=240s
kubectl rollout status deployment/grafana --timeout=240s
curl --fail --silent --show-error http://localhost:3000/health
printf '\nCodespace Kubernetes deployment is ready. Make forwarded port 3000 public in the Ports tab.\n'
