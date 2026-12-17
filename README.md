# UniPool

A student carpooling app using Bootstrap 5, vanilla JavaScript, Express, MySQL, Docker, Kubernetes, GitHub Actions, Prometheus, Grafana, Loki, and Promtail.

## Features

Students register and log in, search rides, offer and manage rides, request seats, accept or reject requests for their own rides, view and cancel their bookings, and update their profiles. Each account can both drive and book. Pending requests do not reserve seats; acceptance and cancellation change seat counts in database transactions. Legacy rides and bookings remain in MySQL; they have no account owner until manually assigned. Legacy bookings with `confirmed` status become `accepted`.

Ride search and offer forms suggest locations from upcoming rides while still allowing free text. Search shows active filters and a clear action. Passengers see an in-app notice when a booking is accepted or rejected; the page checks for updates every 30 seconds while open and records which updates were viewed in that browser. This does not send email or phone notifications.

```text
Browser → Express UI/API → MySQL
             ↓ /metrics
        Prometheus → Grafana
App logs → Promtail → Loki → Grafana
GitHub Actions → GHCR → self-hosted runner → Kubernetes
```

The app code is in `src/`, the schema in `database/`, container files in `docker/` and `docker-compose.yml`, Kubernetes manifests in `k8s/`, observability in `monitoring/`, CI/CD in `.github/workflows/`, and tests in `test/` and `scripts/`.

## Local development

Use Node 20+ and MySQL 8.4. Create the database using `mysql -u root -p < database/schema.sql`. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and a random `JWT_SECRET` of at least 32 characters. For HTTPS, also set `COOKIE_SECURE=true`. Run:

```bash
npm ci
npm run lint
npm test
npm start
```

The app runs at <http://localhost:3000>. On startup it checks and upgrades old tables without deleting data. The auth token is a 12-hour JWT in an HttpOnly, SameSite=Strict cookie; use HTTPS and `COOKIE_SECURE=true` for an Internet-facing deployment. Logout clears the cookie. This MVP has no password reset or email verification.

MySQL 8.4 uses `caching_sha2_password` for new users. Docker Compose and the demo Kubernetes ConfigMap set `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` so the Node client can authenticate over their private container network. For deployment across an untrusted network, configure verified MySQL TLS and disable that setting.

## Docker Compose

```bash
cp .env.example .env
# Edit .env: set unique DB_PASSWORD and MYSQL_ROOT_PASSWORD and a random JWT_SECRET (32+ characters)
sudo docker compose up --build -d
sudo docker compose ps
```

Open <http://localhost:3000/health> to check database readiness. MySQL data persists in the `mysql_data` volume. Do not run `docker compose down -v` if you want to keep it. On an existing volume, the application migration runs automatically at startup. Docker's initialization SQL runs only when the volume is new.

## API

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | Register with `name`, `email`, `phone`, `university`, `password`, `confirm_password` |
| POST | `/api/auth/login` | Log in with `email`, `password` |
| POST | `/api/auth/logout` | Clear session cookie |
| GET | `/api/auth/me` | Current user |
| GET, PUT | `/api/users/profile` | View or update own name, phone, university |
| GET | `/api/rides?start=&destination=&date=` | Search available rides |
| GET | `/api/rides/locations` | Starting point and destination suggestions from upcoming rides |
| POST | `/api/rides` | Offer a ride (login required) |
| GET | `/api/rides/:id` | Ride details |
| PUT, DELETE | `/api/rides/:id` | Edit or cancel own ride |
| GET | `/api/rides/my` | Own offered rides |
| POST | `/api/rides/:id/join` | Request seats; status starts pending |
| GET | `/api/bookings/my` | Own bookings |
| GET | `/api/bookings/requests` | Requests for own offered rides |
| PUT | `/api/bookings/:id/accept` | Accept request; deduct seats |
| PUT | `/api/bookings/:id/reject` | Reject request |
| PUT | `/api/bookings/:id/cancel` | Cancel own booking; restore accepted seats |
| GET | `/health`, `/metrics` | Health/version and Prometheus metrics |

Ride input: `start_location`, `destination`, `travel_date` (`YYYY-MM-DD`), `departure_time` (`HH:MM`), `total_seats` (1–8), `price_per_seat`, `vehicle_details`, and optional `description`. Booking input: `seats_requested` and optional `message`. Errors use 400 for validation, 401 for missing login, 403 for ownership, 404 for missing records, and 409 for conflicts.

## Tests

`npm run lint && npm test` runs syntax and API checks. Once the upgraded Docker app is running, `npm run test:integration` tests three students registering, profile updates, ride management, requests, acceptance, rejection, cancellation, seat counts, concurrent acceptance for the last seat, duplicate requests, and ownership restrictions through real HTTP and MySQL. It creates test accounts and cancelled test rides in the database. If the app is elsewhere, set `TEST_BASE_URL`.

## Kubernetes in GitHub Codespaces

The repository includes an 8 GiB, 2-core Codespace configuration with Docker inside Docker. It installs `kubectl` and `k3d` automatically. `k3d` runs a real single-node K3s Kubernetes cluster in Docker; it maps the UniPool NodePort to Codespace port 3000. Start a Codespace from the GitHub repository's **Code → Codespaces → Create codespace on main** menu, or use `gh codespace create -R Noor-Ud-Din-Saqib/UniPool -b main -m basicLinux32gb`. Then run inside its terminal:

```bash
bash scripts/codespace-cluster.sh
bash scripts/codespace-deploy.sh
```

The deployment script creates fresh Kubernetes Secrets locally in the Codespace, applies MySQL, UniPool, Prometheus, Loki, Promtail, and Grafana, and checks the app health endpoint. In the Codespace **Ports** tab, change port 3000 visibility to **Public** and copy its URL for the demo. To inspect Grafana, run `kubectl port-forward service/grafana 3001:3000 --address 0.0.0.0` and forward port 3001; the admin password can be read with `kubectl get secret grafana-secret -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d`. The UniPool dashboard loads automatically at `/d/unipool-ops`. To inspect Prometheus, forward `service/prometheus` from 9090 to 9090.

Codespaces stop after inactivity and have a 12-hour maximum active lifetime. Start the Codespace before evaluation. After a restart, run `bash scripts/codespace-resume.sh` in its terminal. This waits for Kubernetes, checks the app, restarts the existing deployment runner if needed, and forwards Grafana on port 3001. In the Codespaces **Ports** tab, make ports 3000 and 3001 **Public** again. The public URLs work only while the Codespace is running. Codespaces usage counts against your GitHub allowance.

For automatic deployment, register a self-hosted GitHub Actions runner **inside the same Codespace**. From your local terminal, after `gh auth refresh -h github.com -s codespace`, run:

```bash
gh api -X POST repos/Noor-Ud-Din-Saqib/UniPool/actions/runners/registration-token --jq .token | gh codespace ssh -c YOUR_CODESPACE_NAME -- 'bash /workspaces/UniPool/scripts/codespace-runner.sh'
gh variable set ENABLE_K8S_DEPLOY --body true -R Noor-Ud-Din-Saqib/UniPool
```

The runner uses the `unipool-cluster` label. Its token is short lived and is passed through stdin; do not paste it into a file or chat. A push to `main` will then update the running Deployment to the published SHA image and verify the rollout. The runner and Codespace must be running when the push happens.

## Kubernetes on Minikube

Install Minikube and kubectl on a machine with at least 8 GiB of RAM for the full app and monitoring stack, and publish the image to GHCR. The current development laptop has about 3.2 GiB of RAM, so the 6 GiB Minikube command below cannot run there. Use a stronger machine or VM for this step. The initial manifest uses `ghcr.io/noor-ud-din-saqib/unipool:latest`. Make the GHCR package public, or add an image pull secret to the app Deployment. Use HTTPS for any non-local deployment and set `COOKIE_SECURE=true` in the ConfigMap only when TLS is configured.

```bash
minikube start --memory=6144 --cpus=4
minikube addons enable ingress
kubectl create secret generic unipool-secret --from-literal=DB_PASSWORD='YOUR_DB_PASSWORD' --from-literal=MYSQL_ROOT_PASSWORD='YOUR_ROOT_PASSWORD' --from-literal=JWT_SECRET='A_RANDOM_SECRET_AT_LEAST_32_CHARACTERS'
kubectl create secret generic grafana-secret --from-literal=ADMIN_PASSWORD='YOUR_GRAFANA_PASSWORD'
kubectl create configmap unipool-schema --from-file=schema.sql=database/schema.sql
kubectl apply -f k8s/configmap.yaml -f k8s/mysql-pvc.yaml -f k8s/mysql-service.yaml -f k8s/mysql-deployment.yaml
kubectl rollout status deployment/mysql --timeout=180s
kubectl apply -f k8s/app-service.yaml -f k8s/app-deployment.yaml
kubectl rollout status deployment/unipool --timeout=180s
minikube service unipool --url
```

`k8s/secret.yaml` only documents the required keys and contains dummy values; do not apply it. On an existing MySQL volume, the app migrates automatically. On a new volume, the schema ConfigMap initializes the tables. To debug: `kubectl get pods` and `kubectl logs deployment/unipool`.

## CI/CD and live version verification

The GitHub Actions workflow lints, tests, builds the image, and scans it with Trivy on pushes and pull requests. A `main` push publishes `latest` and the commit SHA to GHCR with `GITHUB_TOKEN`. Deployment needs a self-hosted runner with `unipool-cluster` label and `kubectl` access to the running Kubernetes cluster. Set repository variable `ENABLE_K8S_DEPLOY=true` after configuring the runner, initial manifests, and secrets. The job updates the app to the immutable SHA image and checks the rollout. A GitHub-hosted runner cannot reach your private Codespace or Minikube cluster automatically.

To demonstrate live change: confirm the footer shows `UniPool - Version 1.0.0`; run `npm version 1.0.1 --no-git-tag-version` to update `package.json` and `package-lock.json`; change the default label in `src/server.js` to add ` - Live Change Verified`; commit on a feature branch, open a pull request, and merge it after CI passes. Verify the `publish` and `deploy` jobs on the resulting `main` push. Check that `kubectl get deployment unipool -o jsonpath='{.spec.template.spec.containers[0].image}'` ends with the merged commit SHA, then refresh the app to confirm the footer and `/health` version. Keep the Codespace and its runner running throughout. The dashboard ConfigMap is also updated by the deployment job.

## Monitoring and logs

```bash
kubectl apply -f monitoring/prometheus-config.yaml -f monitoring/prometheus-deployment.yaml
kubectl apply -f monitoring/loki-config.yaml -f monitoring/loki-deployment.yaml
kubectl apply -f monitoring/promtail-config.yaml -f monitoring/promtail-deployment.yaml
kubectl apply -f monitoring/grafana-deployment.yaml
kubectl port-forward service/prometheus 9090:9090
# Separate terminal:
kubectl port-forward service/grafana 3001:3000
```

Prometheus targets: <http://localhost:9090/targets>. Grafana: <http://localhost:3001> (`admin` plus your Grafana Secret password). Prometheus and Loki data sources and the dashboard in `monitoring/grafana-dashboard.json` are provisioned. The dashboard includes request rate, P95 and P99 response times, error rate, availability, CPU, memory, and Loki logs. Promtail reads Kubernetes pod logs. Prometheus alert `HighHTTPErrorRate` fires after 5xx errors exceed 5% for two minutes. CPU and memory panels depend on cluster cAdvisor access.

## Contributions

Noor-Ud-Din-Saqib is the sole repository contributor. The work covers the application and database, Docker and Kubernetes, CI/CD, monitoring, tests, and documentation. Future changes use feature branches and CI-checked pull requests. A second-person review requires an additional collaborator.
