# Kubernetes and AWS ECS Deployment Configuration (Week 4 Task 3)

## Validation status

Kubernetes manifests are **prepared but not deployed or verified**:

- No Kubernetes cluster, `kubectl`, `kustomize`, `kind`, or `minikube` is
  available in this environment.
- Docker is not installed, so the image referenced by the manifests
  (`workflow-engine:local`) was not built here.
- The YAML manifests were parsed and checked for required fields, secret
  references, probes, resources, and security context in this task, but they
  were **not applied to a cluster** and no autoscaling was run or verified.
- The application roles and worker health/readiness endpoints were tested
  directly with Node.js and the backend test suite.

## Kubernetes versus AWS ECS

| Criterion | Kubernetes | AWS ECS |
| --- | --- | --- |
| Zero-cost fit | Local kind/minikube can be free; cloud clusters usually cost money | Fargate tasks, ALB, NAT, ECR, and logs can create AWS charges; not a zero-cost target |
| Existing project target | No existing K8s deployment; manifests can be prepared | No existing ECS deployment; new AWS account/resources required |
| Worker group model | Deployment replicas + optional HPA | ECS Service desired count + Application Auto Scaling |
| Secrets | Kubernetes Secret references | Secrets Manager/SSM references |
| Local validation in this environment | No cluster or Docker available | No AWS CLI/account; not applicable |
| Decision | **Prepare Kubernetes manifests only; do not deploy** | **Not selected; would risk unexpected cloud charges** |

Kubernetes was chosen for prepared configuration because it can be run locally
on a free cluster when Docker is available. No paid cluster or cloud resource
was created. ECS is documented as rejected for the zero-cost constraint; no ECS
task definitions or services are provided because they could not be prepared
or tested meaningfully without an AWS account and would not match the free-tier
architecture.

## Manifest layout

All files are in `deploy/k8s/`:

| File | Purpose |
| --- | --- |
| `namespace.yaml` | Creates the `workflow-engine` namespace |
| `configmap.yaml` | Non-secret configuration: `NODE_ENV`, port, DB name, retry/sandbox/WebSocket/rate-limit limits, worker concurrency, health port |
| `api-deployment.yaml` | Single API replica (`PROCESS_ROLE=api`), no retry scheduler, Secret references, probes, resource limits, non-root read-only security context |
| `api-service.yaml` | ClusterIP Service for the API on port 80 -> 5000 |
| `worker-deployment.yaml` | Retry/DLQ worker group (`PROCESS_ROLE=worker`), default 2 replicas, probes, resource limits, non-root read-only security context |
| `worker-hpa.yaml` | Optional HorizontalPodAutoscaler for worker pods (1–4 replicas, CPU 70%); **prepared, not applied or verified** |
| `ingress.yaml` | NGINX Ingress with TLS termination and WebSocket-safe timeouts |
| `networkpolicy.yaml` | Default-deny ingress plus API/worker port and DNS/MongoDB/HTTP egress policies; requires CNI support |
| `secret.example.yaml` | Placeholder template only; **not** included in `kustomization.yaml`; never commit real values |
| `kustomization.yaml` | Resource list for `kubectl apply -k deploy/k8s` |

## Prerequisites and preparation

1. Have a Kubernetes cluster with an NGINX Ingress controller and a CNI that
   enforces NetworkPolicy if you apply the policies. A free local kind/minikube
   cluster is suitable for a test.
2. Build the image on a machine with Docker (see
   [docker-deployment.md](docker-deployment.md)):

   ```bash
   docker build -t workflow-engine:local .
   # For kind:
   kind load docker-image workflow-engine:local
   ```

   For a remote cluster, push the image to your own registry and update the
   image names in `api-deployment.yaml` and `worker-deployment.yaml`. No image
   registry or paid resource is configured here.
3. Update `deploy/k8s/configmap.yaml`:
   - Set `CLIENT_ORIGIN` to the real HTTPS origin.
   - Review `RATE_LIMIT_*`, `SANDBOX_*`, `WS_TRACE_*`, and `WORKER_*` values.
   - Keep `TRUST_PROXY_HOPS=1` only if exactly one trusted Ingress proxy sits in
     front of the API. Use `0` if there is no proxy.
4. Update `deploy/k8s/ingress.yaml` if the hostname is not
   `workflow.example.com`.
5. Create the Secret from real values. **Do not apply
   `secret.example.yaml` as-is and never commit real secrets:**

   ```bash
   kubectl -n workflow-engine create secret generic workflow-engine-secrets \
     --from-literal=MONGODB_URI='mongodb+srv://...' \
     --from-literal=API_KEY_PEPPER="$(openssl rand -base64 48)"
   ```

   The Deployments reference `MONGODB_URI` and `API_KEY_PEPPER` through
   `secretKeyRef`. The worker Deployment references only `MONGODB_URI`; it does
   not receive the API key pepper.
6. Create the TLS secret `workflow-engine-tls` in the namespace using
   cert-manager or your certificate. No certificate or private key is committed.

## Apply and check (prepared commands)

These commands were **not run** in this environment. Run them only when you
have a cluster and have reviewed the configuration.

```bash
kubectl apply -k deploy/k8s

kubectl -n workflow-engine rollout status deployment/workflow-engine-api
kubectl -n workflow-engine rollout status deployment/workflow-engine-worker
kubectl -n workflow-engine get pods,svc,ingress,hpa
```

Create the Secret before applying the Deployments if you apply files
individually; `kubectl apply -k` does not create the Secret because the example
is intentionally excluded.

Check the exposed API through the Ingress host:

```bash
curl -fsS https://workflow.example.com/api/v1/health
curl -fsS https://workflow.example.com/api/v1/ready
```

Check worker logs and pod readiness:

```bash
kubectl -n workflow-engine logs deployment/workflow-engine-worker
kubectl -n workflow-engine port-forward deployment/workflow-engine-worker 5100:5100
curl -fsS http://127.0.0.1:5100/health
curl -fsS http://127.0.0.1:5100/ready
```

## Scaling and availability configuration

- **API Deployment:** `replicas: 1` and `strategy: Recreate` are intentional. Do
  not add an HPA or scale the API above one replica. Synchronous execution,
  startup recovery, in-memory WebSocket tickets/rate limits, and the in-memory
  trace hub are not safe for multiple API replicas.
- **Worker Deployment:** `replicas: 2` by default. Change `replicas` in
  `worker-deployment.yaml` or scale with
  `kubectl -n workflow-engine scale deployment/workflow-engine-worker --replicas=3`.
  Multiple workers are safe for retries because claims are atomic in MongoDB.
- **Worker HPA:** `worker-hpa.yaml` scales 1–4 worker pods at 70% CPU. It is
  **prepared but not deployed or verified**. It requires a metrics server. All
  worker pods poll all active tenants; more replicas mean more polling traffic
  on MongoDB M0. Monitor before increasing `maxReplicas`.
- **Worker concurrency:** `WORKER_CONCURRENCY` in the ConfigMap (default 2)
  bounds parallel tenant processing per pod. `RETRY_SCHEDULER_BATCH_SIZE` and
  `RETRY_SCHEDULER_POLL_INTERVAL_MS` bound work per tenant per poll.
- **Pod disruption:** API uses `Recreate` so old and new API pods do not overlap.
  Workers use `RollingUpdate` with `maxUnavailable: 0`; atomic claims prevent
  duplicate retry execution during overlap.
- **Graceful termination:** `terminationGracePeriodSeconds: 30`; the
  application handles `SIGTERM`, stops new work, and waits for in-flight work.
- **Resource requests and limits:**
  - API: requests 250m CPU / 512Mi memory; limits 1500m CPU / 1Gi memory.
  - Worker: requests 100m CPU / 256Mi memory; limits 500m CPU / 512Mi memory.
  These are initial values based on the local performance report; tune them on
  the target cluster.

## Security defaults

- `runAsNonRoot: true`, `runAsUser: 1000`, `runAsGroup: 1000`, `fsGroup: 1000`.
- `seccompProfile: RuntimeDefault`.
- Container `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`,
  `capabilities.drop: [ALL]`.
- Writable `/tmp` is an `emptyDir` with `medium: Memory` and 64Mi size limit.
- `automountServiceAccountToken: false`; pods do not call the Kubernetes API.
- No Docker socket and no hostPath volumes.
- Secrets are referenced with `secretKeyRef`; no secret values are committed.
- Worker health port 5100 has no Service or Ingress; only API port 5000 is
  exposed through the Service/Ingress.
- Tenant authorization stays inside the application: the Ingress only routes
  traffic; every API request still requires a verified Bearer API key and
  tenant context.

## Network and ingress

- The Ingress terminates TLS and forwards HTTP/WebSocket traffic to the API
  Service on port 80 -> container 5000. WebSocket proxy read/send timeouts are
  set to 3600 seconds.
- `proxy-body-size: 256k` matches the application JSON body limit.
- `CLIENT_ORIGIN` must match the HTTPS origin; `TRUST_PROXY_HOPS=1` matches one
  Ingress hop. If another proxy is added, increase the hop count only for
  trusted proxies.
- `networkpolicy.yaml` is a prepared default-deny ingress plus port-specific
  allow rules. It allows API port 5000 and worker port 5100 for probes/Ingress
  and allows egress DNS 53, HTTP 80/443 for workflow tasks, and MongoDB 27017.
  It is **not applied or verified**; NetworkPolicy requires a CNI that
  enforces it. The egress rule to 27017 is broad because Atlas M0 egress IPs are
  not fixed; narrow it after Atlas IPs are known. Tighten ingress sources to
  your Ingress controller namespace/probe CIDR after verifying probes.

## Persistent dependencies and external services

- **MongoDB Atlas M0** is the external persistent database. No MongoDB pod or
  PersistentVolume is included. The free Atlas M0 tier has connection and
  storage limits; API and worker pools share those limits. Use
  `MONGODB_MAX_POOL_SIZE` and worker replica count carefully.
- **TLS certificate** comes from cert-manager or an operator-managed Secret;
  it is not committed.
- **Workflow external HTTP targets** need egress according to your NetworkPolicy.
- No Redis, paid queue, or paid database is required or added.

## What is prepared versus deployed

| Item | Prepared | Deployed/verified |
| --- | --- | --- |
| Dockerfile and Compose stack | Yes | Not built or started; Docker unavailable here |
| Kubernetes Deployments, Service, ConfigMap, Secret references, Ingress, NetworkPolicy | Yes | Not applied or verified; no cluster available |
| Worker HPA | Yes | Not deployed or verified; no metrics server/cluster |
| AWS ECS configuration | No (rejected for zero-cost constraint) | Not created; no AWS resources or charges |
| Node.js API/worker role separation | Yes | Tested directly with Node.js integration/unit tests |
| Final production deployment | No | Not performed in this task |
