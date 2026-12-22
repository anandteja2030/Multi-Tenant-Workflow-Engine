# Multi-Tenant Distributed Workflow and Saga Orchestration Engine

## Complete Project Textbook: From Zero Knowledge to Viva Defence

**Project owner:** You

**Prepared by:** Buffy (Freebuff), the coding agent that worked on this repository

**Repository:** Multi-Tenant-Workflow-Engine

**Branch inspected:** freebuff/1cc5a11cbb6b7a4074c14fe9

**Latest commit inspected:** fbcb089 - chore(release): finalize production deployment and project documentation

**Document date:** 18 December 2026

**Document version:** 1.0

> This book explains the implementation that exists in the repository. It does not describe an imaginary ideal system. Every major claim is tied to a source file, a test, a configuration file, or a committed report. Features that are absent, partial, prepared but not verified, or only planned are labelled clearly.

---

## How to use this book

Read the chapters in order. Each chapter builds on the previous one.

1. Chapters 1 and 2 give the purpose, the problem, and the research background.
2. Chapters 3 and 4 explain the architecture and the complete execution path.
3. Chapters 5 to 9 explain the user interface, the technology stack, the files, the database, and the APIs.
4. Chapters 10 to 12 explain the algorithms, the performance evidence, and the tests.
5. Chapters 13 and 14 give the limitations and the future scope.
6. Chapters 15 and 16 give the real development history and the full diagram set.
7. Chapter 17 teaches every concept at four levels, from school level to advanced level.
8. Chapter 18 contains 120 core viva questions and answers, plus 30 additional hard questions.
9. Chapter 19 prepares your presentation and defence.
10. Chapter 20 gives your study roadmap and knowledge checklist.
11. Chapter 21 is the additional investigation of multi-tenancy, the workflow engine, Saga, and distribution truth, with the final implementation comparison table.
12. Chapter 22 lists the references.

### Feature status labels used in this book

| Label | Meaning |
| --- | --- |
| **Implemented and verified** | The code exists, and automated tests or a recorded verification run passed. |
| **Implemented, not fully verified** | The code exists, but the specific runtime path (for example Docker or Kubernetes) was not executed in the development environment. |
| **Configured, not operational** | Configuration or manifests exist, but no live deployment or cluster run was performed. |
| **Partially implemented** | Some real code exists, but an important part is missing. |
| **Planned or discussed** | It appears in documents or comments but has no working implementation. |
| **Not implemented** | The repository has no implementation. |

### Important honesty statement

This project is a **multi-tenant workflow platform with a central Saga-style compensation mechanism**. It is **not** a fully distributed execution cluster. New workflow runs execute synchronously inside one API process. A separate worker process role exists only for durable retry and dead-letter scheduling. There is no Kafka, RabbitMQ, Redis, Celery, Kubernetes runtime, distributed consensus, or distributed lock service. Chapter 3 explains the exact boundary between what is distributed and what is not.

---

## Repository coverage report

The following areas were inspected for this book.

| Area | Path | Inspected |
| --- | --- | --- |
| Root configuration | package.json, package-lock.json, Dockerfile, docker-compose.yml, render.yaml, .env examples | Yes |
| Backend entry and wiring | backend/src/server.js, backend/src/app.js, backend/src/config/* | Yes |
| Database foundation | backend/src/db/* | Yes |
| Authentication and rate limits | backend/src/middleware/*, backend/src/modules/identity/* | Yes |
| Tenants | backend/src/modules/tenants/* | Yes |
| Workflows and graph validation | backend/src/modules/workflows/* | Yes |
| Execution engine | backend/src/modules/execution/* | Yes |
| Saga and compensation | backend/src/modules/execution/saga.service.js, saga.repository.js, compensation.registry.js | Yes |
| Retry and dead-letter queue | backend/src/modules/reliability/* | Yes |
| Live tracing | backend/src/modules/tracing/* | Yes |
| Sandbox | backend/src/modules/sandbox/* | Yes |
| Administration and analytics | backend/src/modules/admin/* | Yes |
| Health and API docs | backend/src/routes/*, backend/src/docs/* | Yes |
| Backend tests | backend/tests/unit/*, backend/tests/integration/* | Yes (names, structure, execution result) |
| Frontend application | frontend/src/* | Yes |
| Frontend tests | frontend/tests/* | Yes (execution result) |
| Deployment | deploy/k8s/*, Dockerfile, docker-compose.yml, render.yaml, .github/workflows/ci.yml | Yes |
| Documentation | README.md, docs/*.md, docs/openapi.json | Yes |
| Load tests and reports | load-tests/*, load-tests/reports/local/*.json | Yes (summary and headline values) |
| Git history | 17 commits | Yes |

### Verification performed for this book

| Check | Command | Result |
| --- | --- | --- |
| Backend unit and integration tests | `npm run test --workspace backend` | 157 tests, 157 pass, 0 fail, 0 skipped; 25 suites; about 47.5 s |
| Frontend tests | `npm run test --workspace frontend` | 17 tests, 17 pass, 0 fail, 0 skipped; 3 suites |
| Dependencies installed | `npm ci --no-audit --no-fund` | Completed |
| Source inspection | Read files directly | Completed |

### Information that remains unverified

| Item | Why it is unverified |
| --- | --- |
| Live Render deployment | No Render account or credentials were used. No live URL exists in the repository. |
| Live MongoDB Atlas connection | No Atlas cluster credentials were used. |
| Docker image build and Compose start | Docker is not installed in this environment. |
| Kubernetes manifests and worker HPA | No cluster, kubectl, or kustomize was available. |
| Visual browser review of the UI | The final development phase did not open a browser. The UI is build-tested and state-tested, not visually reviewed here. |
| Production-scale reliability | Only local load tests were run, on one shared virtual machine. |
| Security penetration test | No penetration test or bug-bounty review was performed. |

---

## Progress tracker for this book

| Section group | Status |
| --- | --- |
| Part 1: Project introduction | Complete |
| Part 2: Literature and existing systems | Complete |
| Part 3: Architecture | Complete |
| Part 4: End-to-end workflow | Complete |
| Part 5: Pages and UI | Complete |
| Part 6: Technologies | Complete |
| Part 7: File structure | Complete |
| Part 8: Database | Complete |
| Part 9: API documentation | Complete |
| Part 10: Algorithms and mathematics | Complete |
| Part 11: Evaluation and performance | Complete |
| Part 12: Testing | Complete |
| Part 13: Limitations | Complete |
| Part 14: Future scope | Complete |
| Part 15: Development journey | Complete |
| Part 16: Diagram set | Complete |
| Part 17: Teaching from school level | Complete |
| Part 18: 120 core + 30 additional viva questions | Complete |
| Part 19: Presentation and defence | Complete |
| Part 20: Learning roadmap | Complete |
| Additional investigation (multi-tenancy, engine, Saga, distribution, database, retries, brokers, example, comparison table) | Complete |

---

# Table of contents

1. Complete Project Introduction
2. Existing Systems and Literature Survey
3. Complete System Architecture
4. Complete End-to-End Application Workflow
5. Every Application Page and UI Component
6. Every Technology, Framework, Library and Tool
7. Complete File and Folder Structure
8. Complete Database Explanation
9. Complete API Documentation
10. Distributed Systems Concepts, Algorithms and Mathematics
11. Evaluation and Performance Reports
12. Testing and Quality Assurance
13. All Project Limitations
14. Future Scope
15. Complete Development Journey
16. Complete Diagram Set
17. The Project Explained to a School Student
18. Viva and Interview Question Bank: 120 Core and 30 Additional Questions
19. Presentations and Defence Preparation
20. Learning Roadmap and Knowledge Checklist
21. Additional Investigation: Multi-Tenancy, Workflow Engine, Saga and Distribution
22. References

---

# 1. Complete Project Introduction

## 1.1 What exactly is my project?

Your project is a **web-based platform that lets several separate customers (tenants) design, save, run, and monitor multi-step business workflows on one shared application and one shared database**. A workflow can call external HTTP services, run a small data transformation, wait, evaluate a condition, and send a simulated email. When a task fails after a workflow has already completed earlier tasks, the platform runs **compensating actions in reverse order** so that the earlier effects are undone where possible. This is the **Saga pattern**.

The project has three visible parts:

1. A **React web client** with a visual workflow editor, a live execution trace panel, a dead-letter panel, and an administration dashboard.
2. An **Express 5 REST API** with API-key authentication, tenant isolation, rate limits, workflow validation, the execution engine, the Saga orchestrator, retries, a dead-letter queue, WebSocket tracing, and analytics.
3. A **MongoDB database** with nine collections that store tenants, API keys, workflow drafts, executions, node executions, state-transition events, Sagas, retry tasks, and dead-letter records.

Before the project-specific explanation, here is every concept you asked about, in plain language.

### Core concepts

**Distributed system.** A distributed system is a group of independent computers or processes that communicate over a network and appear to users as one service. Each part can fail on its own. This is called partial failure. Our project uses one API process for execution, one MongoDB database, and an optional separate retry worker process. It is therefore only partly distributed. It is not a cluster of many execution services.

**Workflow.** A workflow is an ordered set of activities that together complete a business goal, such as "check order, reserve stock, take payment, arrange shipping". In our project a workflow is a graph of nodes and edges stored as a draft in the `workflows` collection.

**Workflow automation.** Workflow automation means software performs the steps instead of a person doing them by hand. In our project the engine follows the graph automatically when a run is started.

**Workflow orchestration.** Orchestration means one central coordinator decides which step runs next, calls it, records the result, and handles failure. Our project uses a central orchestrator: `createExecutionEngine` in `backend/src/modules/execution/execution.engine.js`.

**Workflow orchestration engine.** This is the software component that reads a workflow definition, creates an execution instance, schedules steps, records state, retries failures, and finishes the run. In our project it is the execution module under `backend/src/modules/execution/`.

**Distributed workflow.** A distributed workflow is a workflow whose steps run on different services or machines. Our engine can call external HTTP services, so the business effects can be spread across services. However, the engine itself runs the steps sequentially inside one Node.js process. It does not dispatch steps to a pool of execution workers.

**Multi-tenancy.** Multi-tenancy means one application instance serves many customers while keeping each customer's data separate. Our project uses one shared MongoDB database and one set of collections. Every tenant-owned document has a mandatory `tenantId` field, and every query includes the verified tenant ID.

**Tenant.** A tenant is one customer or organisation. In our project a tenant is a document in the `tenants` collection with a name, a unique slug, a status (`active` or `suspended`), and quota settings.

**Tenant-aware application.** A tenant-aware application knows which tenant made each request and limits data access to that tenant. Our API derives the tenant only from a verified API key. It never trusts `X-Tenant-Id`, a body `tenantId`, or a query `tenantId` to choose the tenant.

**Saga design pattern.** A Saga is a sequence of local transactions or actions. Each action has a compensating action that undoes its effect if a later action fails. The original academic description is by Garcia-Molina and Salem (1987). Our project implements a central Saga orchestrator with forward steps and reverse-order compensation.

**Distributed transaction.** A distributed transaction is one logical unit of work that spans several independent services or databases and must satisfy atomicity across all of them. Traditional two-phase commit coordinates participants, but it needs participating resource managers and can block. Our project does not implement two-phase commit. It uses Saga-style business compensation instead.

**Compensating transaction.** A compensating transaction is an action that semantically cancels an earlier completed action. For example, if stock was reserved and payment then fails, the compensation releases the stock reservation. In our project a compensation is an explicit `http_request` call or a `noop` handler attached to a task node.

**Workflow step.** A step is one unit of progress in a workflow. In our project a step is a node in the graph: `trigger`, `task`, `condition`, or `end`. For Saga purposes, each `task` node becomes a Saga step.

**Task.** A task is a node that performs work. Our supported task actions are `http_request`, `transform_data` (with an optional sandboxed script), `delay`, and `send_email` (a simulation that sends no real email).

**Workflow instance.** A workflow instance is one run of a workflow. In our project it is a document in `workflowexecutions` with a unique `executionId`, an immutable snapshot of the graph, input, status, progress, and timestamps.

**Workflow state.** The state is the current status of an execution. Our execution statuses are `PENDING`, `RUNNING`, `WAITING`, `COMPLETED`, `FAILED`, `COMPENSATING`, `COMPENSATED`, and `CANCELLED`.

**State transition.** A state transition is an allowed move from one state to another. Our allowed moves are defined in `EXECUTION_TRANSITIONS` in `backend/src/modules/execution/execution.constants.js` and checked by `assertExecutionTransition` in `execution-state-machine.js`.

**Event.** An event is a record that something happened. Our project has two kinds of events. Durable state-transition events are stored in the `executionevents` collection. Live trace events are sent over WebSocket and are best-effort, not durable.

**Event-driven architecture.** In a full event-driven architecture, services communicate by producing and consuming events through a broker. Our project does **not** use a message broker. It uses synchronous HTTP requests, direct function calls, and an in-process WebSocket event hub. Workflow trigger types `webhook` and `schedule` exist in the schema and UI, but no listener starts workflows from them.

**Fault tolerance.** Fault tolerance is the ability to keep working or recover safely when parts fail. Our project tolerates task failures through retries, timeouts, a dead-letter queue, persisted state, and startup recovery. It does not tolerate the loss of the single API process during a forward run by resuming that run; it marks the run failed for review.

**Failure recovery.** Failure recovery is the process of restoring a safe state after a failure. On API startup, `recoverInterruptedExecutionsForAllTenants` claims active executions. Interrupted forward runs become `FAILED` with code `EXECUTION_INTERRUPTED`. Safe compensation steps can resume. Unknown external outcomes become `UNCERTAIN` and are not repeated automatically.

**Idempotency.** An operation is idempotent when repeating it has the same effect as doing it once. Our project has three idempotency mechanisms: an execution-level `idempotencyKey` with a request hash, an `Idempotency-Key` HTTP header sent to external services, and atomic claim IDs for retry and recovery. The project does **not** guarantee exactly-once external side effects.

**Retry handling.** Retry handling means trying a failed operation again according to a policy. Our HTTP tasks support bounded retry policies with attempts, delays, exponential backoff, jitter, total duration budget, retryable status codes, and failure categories. Retry state is persisted in `retrytasks`.

**Concurrency.** Concurrency means multiple operations make progress in overlapping time. Our API handles concurrent HTTP requests in one Node.js event loop. Each execution runs its nodes sequentially. The retry scheduler can process several tenants in parallel with a bounded worker count, but each tenant's due retries are processed sequentially.

**Parallel execution.** Parallel execution means two or more steps of the same workflow run at the same time. Our engine does **not** implement parallel branches or fan-out/fan-in. A condition node chooses one of two branches. Only one path runs.

### How these concepts combine in this application

A tenant is created by an internal provisioning script. The script issues an API key. The browser stores the key only in memory and sends it as `Authorization: Bearer ...`. Middleware verifies the key, creates a trusted tenant context, and rejects tenant spoofing. The user builds a graph in the React Flow editor and saves a validated draft. When the user starts a run, the API validates the draft again, stores an immutable snapshot, creates a `WorkflowExecution`, one `NodeExecution` per node, and one `Saga`. The engine walks the graph from the trigger. Each task is recorded as a Saga forward step before it runs. If a task fails permanently, the engine creates a dead-letter record, marks the execution `COMPENSATING`, and runs compensations for completed compensatable steps in reverse completion order. The result is `COMPENSATED` if all compensations succeed, or `FAILED` if compensation is partial. Live trace events are published to WebSocket subscribers. The admin dashboard reads MongoDB aggregations for quotas, failures, and latency.

## 1.2 Why did you develop this project?

The project addresses a practical engineering problem: **how to run multi-step business processes safely for many customers on a very small, zero-cost infrastructure**.

### The problems and whether our implementation addresses them

| Problem | Why it is hard | Does our project address it? |
| --- | --- | --- |
| Multi-step business processes need visible control flow | Hard-coded scripts hide order, branches, and failure points | Yes. Visual DAG editor, server validation, stored graph snapshot |
| One customer must not see another customer's data | A shared database can leak data through a missing filter | Yes. Verified tenant context, tenant-scoped repositories, tenant-leading indexes, isolation tests |
| A failure in one step can leave earlier steps applied | A database rollback cannot undo a call to an external service | Partly. Saga compensation with explicit handlers; best effort, not atomic |
| External services fail temporarily | Network errors, timeouts, rate limits | Yes. Bounded retry policy, persisted retry tasks, scheduler, DLQ |
| The process can crash mid-run | In-memory state is lost | Partly. Durable state and startup recovery; interrupted forward runs are failed for review, not resumed |
| Duplicate requests can start duplicate work | Clients retry after timeouts | Partly. Execution idempotency key and active-execution lock; external exactly-once is not guaranteed |
| Operators need visibility | Failures hidden in logs are hard to diagnose | Yes. Live WebSocket trace, execution history, Saga view, DLQ panel, admin analytics |
| Zero-cost constraint | No paid queue, Redis, or worker tier | Yes. One Express process, one MongoDB database, in-process scheduler, optional worker role |

### Why traditional sequential applications are insufficient

A single script can run steps in order, but it usually has no durable state, no standard retry policy, no tenant boundary, no audit history, no compensation, and no operator interface. If the script crashes at step three, nobody knows which earlier steps ran. Our engine persists every node state and every state transition, so the history is inspectable.

### Why distributed transactions are challenging

When a workflow calls several independent services, each service commits its own change. There is no shared database transaction that can roll all of them back. Two-phase commit requires each participant to support a prepare/commit protocol and can hold locks. Our project avoids two-phase commit and uses compensation. This gives **eventual business consistency**, not ACID atomicity.

### Why the Saga pattern is useful here

Saga gives a structured recovery plan. Each compensatable step declares how to undo itself. If a later step fails, the orchestrator runs the undo actions in reverse order. The project records each attempt, so an operator can see what was compensated and what failed.

### Why multi-tenancy matters

A separate deployment per customer would be expensive. A shared deployment with strict tenant scoping gives low cost and simple operation. The risk is cross-tenant leakage, so the project enforces tenancy at several layers: authentication, middleware, repository, indexes, WebSocket subscriptions, and tests.

### Why centralized orchestration is useful

A central orchestrator knows the whole graph, the current node, the Saga steps, and the retry state. This makes debugging and analytics simpler than choreography, where each service reacts to events and the overall flow is implicit. The trade-off is that the orchestrator is a central dependency.

### Why durable state and retries are necessary

A retry that exists only in memory is lost on restart. Our retry records are stored in MongoDB before the wait begins. The scheduler claims due records atomically. If a worker dies while holding a claim, the expired claim becomes `UNCERTAIN` and moves to the DLQ instead of being repeated blindly.

## 1.3 Problem statement

**Existing problem.** Small teams need workflow automation with branching, failure handling, and tenant separation, but enterprise orchestration platforms need paid infrastructure and operational skills.

**Research problem.** How can a single small service provide tenant-isolated workflow definition, durable execution state, bounded retry, Saga-style compensation, and operator visibility without a message broker, a distributed transaction manager, or a paid worker tier?

**Technical challenges.**

1. Enforce tenant isolation without trusting client-supplied tenant identifiers.
2. Validate a user-authored graph so that it is safe to store and execute.
3. Persist execution state so that progress and failures are visible after a crash.
4. Handle partial failure with compensation instead of database rollback.
5. Avoid duplicate external effects when the outcome of a call is unknown.
6. Keep the system inside free-tier CPU, memory, and database limits.

**Research gap.** Many student and small-team projects show a workflow diagram or a task queue, but few combine tenant isolation, a validated DAG editor, a persisted state machine, Saga compensation, durable retry with a DLQ, live tracing, and analytics in one inspectable codebase with honest failure semantics. The project is an engineering integration contribution, not a new algorithm.

**Proposed solution.** A single Express 5 service with a React client and one MongoDB database. Tenant identity comes from hashed API keys. Workflows are validated graphs stored as drafts. Executions use an immutable snapshot and an explicit state machine. Task steps are recorded in a Saga. Retryable failures are persisted and retried with backoff. Permanent or exhausted failures create DLQ records. Compensation runs in reverse order. A WebSocket gateway streams sanitized progress events. An admin dashboard aggregates quotas, failures, and latency.

**Expected results.** Correct tenant isolation, correct graph validation, correct state transitions, reverse-order compensation, bounded retries, safe recovery, passing automated tests, and measurable local throughput.

**Actual implemented solution.** All of the above exist and are covered by 157 backend tests and 17 frontend tests, which passed on 18 December 2026. The system was not deployed live. Docker and Kubernetes files exist but were not run. The measured local load test reached 1,000 concurrent executing pipelines with about 33 executions per second on a shared 4 vCPU virtual machine.

## 1.4 Project objectives

### Primary objectives

1. Provide a visual workflow editor for Trigger, Task, Condition, and End nodes with validation and draft saving.
2. Enforce tenant isolation in authentication, data access, indexes, WebSocket subscriptions, and analytics.
3. Execute workflows with an explicit persisted state machine and immutable graph snapshot.
4. Implement Saga orchestration with forward steps and reverse-order compensation.
5. Implement bounded retries, a dead-letter queue, and safe recovery after restart.
6. Provide live execution tracing and an administration dashboard.

### Secondary objectives

1. Keep the system runnable on free infrastructure with no Redis or paid broker.
2. Provide API documentation with OpenAPI and Swagger UI outside production.
3. Provide container and Kubernetes deployment files.
4. Provide automated tests and local load-test evidence.
5. Document security controls and residual risks honestly.

## 1.5 Real-world applications

The table separates what the current implementation can support from what needs more work.

| Domain | How the platform could be used | Current support | What is still needed |
| --- | --- | --- | --- |
| E-commerce order processing | Trigger -> reserve stock (HTTP) -> payment (HTTP) -> shipping (HTTP), with compensation on failure | The engine, Saga, retries, and DLQ fit this pattern | Real service integrations, webhook trigger, parallel steps |
| Payment processing | Multi-step payment authorization and capture with reversal | HTTP tasks and compensation handlers fit | Stronger idempotency at providers, audit, compliance controls |
| Banking workflows | Approval chains and account operations | Condition nodes and audit history fit | Authentication of human users, RBAC beyond API keys, encryption policy |
| Travel booking | Book flight, hotel, car; cancel earlier bookings if a later one fails | Saga compensation is a natural fit | Parallel booking, real supplier APIs, long-running timers |
| Hotel reservations | Reserve room, take deposit, confirm | Basic fit | Schedule triggers, real integrations |
| Inventory management | Reserve, adjust, release stock | HTTP tasks and compensation fit | Real inventory service, quotas enforcement |
| Supply chain management | Multi-party order and shipment steps | Partial fit | Long-running workflows, event ingestion, partner identity |
| Healthcare administration | Patient intake and appointment steps | Only generic workflow support | Strict compliance, human login, data protection controls |
| Insurance claim processing | Validate, assess, approve, pay | Condition branches and audit fit | Document storage, human tasks, role-based approvals |
| Enterprise resource planning | Cross-system business processes | Partial fit | Many connectors, versioned workflows, scheduling |
| Microservices applications | Orchestrate service calls with compensation | Good fit for sequential Sagas | Durable execution queue, parallel branches, distributed workers |
| Cloud SaaS platforms | Serve many customers from one deployment | Good fit for basic tenant isolation | Quota enforcement, stronger isolation options, billing |
| Business process automation | Replace manual multi-step procedures | Partial fit | Human task nodes, notifications, schedules |
| Distributed data processing | Run transformation pipelines | Very limited | Parallel data stages, large data handling, dedicated workers |

## 1.6 Project beneficiaries

| Beneficiary | Benefit |
| --- | --- |
| Small SaaS teams | Tenant-isolated workflow automation without paid orchestration services |
| Students and researchers | A complete, inspectable reference implementation of DAG execution, Saga compensation, retries, and tenant isolation |
| Backend developers | Examples of API-key hashing, tenant-scoped repositories, atomic MongoDB claims, and state machines |
| Operations teams | DLQ inspection, replay, recovery procedures, and admin analytics |
| Faculty and examiners | A project with real code, real tests, real load reports, and clearly stated limits |

## 1.7 Actual project contribution

The contribution is an **integrated engineering implementation** with these concrete parts:

1. A tenant isolation design that uses a verified context object stored in a `WeakSet`, so a plain object cannot pretend to be a tenant context (`backend/src/db/tenant-context.js`).
2. A validated graph model with DFS cycle detection, branch-handle rules, and optimistic draft revisions (`backend/src/modules/workflows/graph-validation.js`, `workflow.repository.js`).
3. A persisted execution state machine with atomic compare-and-set transitions (`execution.repository.js`, `execution-state-machine.js`).
4. A central Saga orchestrator that persists forward steps before side effects and compensates in reverse completion order (`saga.service.js`).
5. A durable retry and DLQ design with failure classification, exponential backoff with jitter, atomic claims, and uncertain-outcome handling (`retry.policy.js`, `retry.repository.js`, `execution.engine.js`).
6. A live trace protocol with short-lived single-use tickets and tenant-scoped subscriptions (`trace.gateway.js`, `trace.ticket.service.js`).
7. A role-based analytics dashboard with bounded UTC aggregations and exact interpolated percentiles (`analytics.repository.js`).
8. A security review that found and fixed real issues, including SSRF egress and a production frontend default pointing at localhost.

The project does **not** claim to be the first workflow engine, the first Saga implementation, or a novel distributed algorithm. It is a careful combination of known patterns in one working system.

---

# 2. Existing Systems and Literature Survey

Chapter 1 introduced workflows, tenants, retries, and Sagas. This chapter explains where those ideas came from, what earlier systems achieved, what limits remain, and how your project compares. Every reference in this chapter is a real, verifiable publication. Your project is an engineering implementation; it does not invent a new research algorithm.

## 2.1 Historical development

### 1. Traditional monolithic applications

Early business software ran as one program with one relational database. Transactions used ACID properties (atomicity, consistency, isolation, durability). This works well while all data is in one database. It breaks down when a business action spans independent services or external partners.

### 2. Distributed computing

As systems spread across machines, new problems appeared: partial failure, message loss, variable latency, clock differences, and the impossibility of guaranteed agreement under certain faults. Lamport's work on logical clocks (1978) and the FLP impossibility result (Fischer, Lynch, Paterson, 1985) formalised these constraints.

### 3. Service-oriented architecture (SOA)

SOA organised software as reusable services with explicit contracts, often using SOAP and an enterprise service bus. It improved reuse but could become heavy and centralised.

### 4. Microservices architecture

Microservices split an application into small independently deployable services owned by teams (Lewis and Fowler, 2014; Dragoni et al., 2017). Each service usually owns its own data. This improves deployment independence but removes the single shared database transaction.

### 5. Distributed transaction management and two-phase commit

Two-phase commit (2PC) coordinates a coordinator and participants: first prepare, then commit or abort. Gray and Lamport (2006) formalised the consensus relationship of commit protocols. 2PC gives atomic commit when all participants respond, but it can block when the coordinator or a participant fails, and it requires protocol support from every participant. External SaaS APIs usually do not participate in 2PC.

### 6. Event-driven architecture

Systems communicate by producing and consuming events through logs or brokers. Apache Kafka (Kreps, Narkhede, Rao, 2011) made durable, partitioned, replayable logs popular. Event-driven design decouples producers and consumers but introduces ordering, duplicate delivery, and consumer-offset management concerns.

### 7. Workflow management systems and engines

Workflow engines separate the process definition from the execution logic. A definition describes steps and transitions; an engine creates instances, tracks state, and schedules work. Early products focused on human approvals; modern engines add retries, timers, and failure handling.

### 8. Saga design pattern

Garcia-Molina and Salem (1987) proposed Sagas for long-lived transactions. A Saga is a sequence of subtransactions. Each subtransaction has a compensating action. If a later subtransaction fails, the system executes compensation for earlier ones. The original paper discussed both a long-lived transaction with interleaved subtransactions and a Saga with saved states. Modern microservice Sagas use the same idea for business compensation across services.

### 9. Cloud-native workflow orchestration

Modern platforms provide managed state machines, queues, and serverless steps. They offer high scale but often cost money and depend on a cloud provider. Your project deliberately targets a zero-cost deployment instead.

### 10. Multi-tenant SaaS architectures

A multi-tenant application serves several customers on one deployment. Bezemer and Zaidman (2010) discussed maintenance and operational tensions in multi-tenant SaaS. Isolation strategies range from separate databases per tenant, through separate schemas, to a shared database with shared tables and a tenant column. Your project uses the last, cheapest strategy with application-enforced isolation.

## 2.2 Research papers investigation

The entries below summarise foundational and relevant publications. Where a paper does not report a particular detail, the entry says so rather than inventing a number.

### Paper 1: Sagas

1. **Title:** Sagas
2. **Authors:** Hector Garcia-Molina, Kenneth Salem
3. **Year:** 1987
4. **Venue:** ACM SIGMOD Record, 16(3), 249-259
5. **DOI:** 10.1145/38713.38742
6. **Objective:** Support long-lived transactions without holding database locks for the whole duration.
7. **Problem:** Long transactions reduce concurrency; rolling back a long transaction after a late failure loses much work.
8. **Methodology:** Conceptual model with subtransactions and compensating transactions; analysis of Saga types and recovery.
9. **Algorithms and patterns:** Forward subtransactions, compensating subtransactions, Saga log, recovery after failure.
10. **Technologies:** Database transaction processing concepts; no modern microservice stack.
11. **Experimental setup:** Analytical discussion; not based on a modern cloud benchmark.
12. **Evaluation:** Qualitative and formal reasoning about correctness and concurrency.
13. **Reported results:** A Saga can be recovered by undoing completed subtransactions with compensations, or by completing remaining steps depending on the Saga type.
14. **Advantages:** Releases locks early; suitable for long business processes.
15. **Limitations:** Compensations must exist and may be imperfect; visibility of intermediate states; compensating actions can themselves fail.
16. **Research gap relevant here:** Applying Sagas across HTTP services with durable persistence, explicit idempotency keys, and operator tooling.

**Connection to our project:** `saga.service.js` implements the central Saga concept. Forward task steps are recorded before the action; completed compensatable steps are compensated in reverse order after failure.

### Paper 2: Time, Clocks, and the Ordering of Events in a Distributed System

1. **Title:** Time, Clocks, and the Ordering of Events in a Distributed System
2. **Authors:** Leslie Lamport
3. **Year:** 1978
4. **Venue:** Communications of the ACM, 21(7), 558-565
5. **DOI:** 10.1145/359545.359563
6. **Objective:** Define a partial ordering of events in a distributed system without a global clock.
7. **Problem:** Physical clocks are not perfectly synchronised across machines.
8. **Methodology:** Logical clocks and the happened-before relation.
9. **Algorithms and patterns:** Logical clock update rules; total ordering of events.
10. **Technologies:** Theoretical distributed systems.
11. **Experimental setup:** Not applicable; theoretical paper.
12. **Evaluation:** Formal reasoning.
13. **Reported results:** A distributed algorithm can assign consistent logical timestamps and order events.
14. **Advantages:** Foundation for distributed ordering and state-machine replication.
15. **Limitations:** Logical order does not measure real elapsed time.
16. **Research gap:** Practical workflow systems still need durable sequence and audit records.

**Connection to our project:** Execution history is ordered by persisted creation timestamps and event sequence in one database; the project does not implement logical clocks or distributed ordering.

### Paper 3: Impossibility of Distributed Consensus with One Faulty Process

1. **Title:** Impossibility of Distributed Consensus with One Faulty Process
2. **Authors:** Michael J. Fischer, Nancy A. Lynch, Michael S. Paterson
3. **Year:** 1985
4. **Venue:** Journal of the ACM, 32(2), 374-382
5. **DOI:** 10.1145/3149.214121
6. **Objective:** Show that deterministic consensus is impossible in an asynchronous system with one possible crash.
7. **Problem:** Agreement under message delay and process failure.
8. **Methodology:** Formal proof (the FLP result).
9. **Patterns:** Consensus impossibility.
10. **Technologies:** Theoretical distributed computing.
11. **Experimental setup:** None.
12. **Evaluation:** Mathematical proof.
13. **Reported results:** No deterministic algorithm can guarantee both safety and termination in the fully asynchronous model with one faulty process.
14. **Advantages:** Sets realistic expectations for coordination.
15. **Limitations:** Assumes a specific asynchronous model; practical systems use timeouts or partial synchrony.
16. **Research gap:** Practical bounded-recovery designs that accept explicit uncertainty.

**Connection to our project:** The project does not claim automatic consensus or exactly-once execution. Uncertain outcomes are marked `UNCERTAIN` and require operator confirmation.

### Paper 4: Consensus on Transaction Commit

1. **Title:** Consensus on Transaction Commit
2. **Authors:** Jim Gray, Leslie Lamport
3. **Year:** 2006
4. **Venue:** ACM Transactions on Database Systems, 31(1), 133-160
5. **DOI:** 10.1145/1132863.1132867
6. **Objective:** Relate transaction commit to consensus and present a non-blocking commit protocol.
7. **Problem:** Two-phase commit can block when the coordinator fails.
8. **Methodology:** Formal specification and protocol design (Paxos Commit).
9. **Algorithms and patterns:** Two-phase commit, Paxos consensus.
10. **Technologies:** Distributed transaction protocols.
11. **Experimental setup:** Formal analysis and simulation-style evaluation.
12. **Evaluation:** Correctness arguments and message-round analysis.
13. **Reported results:** Non-blocking commit is possible with additional consensus rounds.
14. **Advantages:** Fault-tolerant atomic commit.
15. **Limitations:** Requires participating resource managers and more message rounds; not usable with ordinary external HTTP APIs.
16. **Research gap:** Lightweight alternatives for APIs that cannot join a commit protocol.

**Connection to our project:** The project does not implement 2PC or Paxos. MongoDB is one database, and external calls use compensation.

### Paper 5: Idempotence Is Not a Medical Condition

1. **Title:** Idempotence Is Not a Medical Condition
2. **Author:** Pat Helland
3. **Year:** 2012
4. **Venue:** ACM Queue, 10(4)
5. **DOI:** 10.1145/2181796.2181798
6. **Objective:** Explain message retries, duplicate detection, and idempotence in distributed applications.
7. **Problem:** Messages can be retried or delivered twice, so receivers must deduplicate.
8. **Methodology:** Industry experience and design patterns article.
9. **Patterns:** Idempotency keys, duplicate suppression, at-least-once delivery.
10. **Technologies:** Messaging and distributed data systems.
11. **Experimental setup:** None.
12. **Evaluation:** Qualitative.
13. **Reported results:** Exactly-once delivery is not generally achievable; idempotent processing makes retries safe.
14. **Advantages:** Practical guidance for reliable systems.
15. **Limitations:** Requires receiver support for deduplication.
16. **Research gap:** Applying these ideas with explicit uncertain-outcome states.

**Connection to our project:** Execution requests accept an idempotency key. HTTP tasks send `Idempotency-Key`. Retry claims prevent double execution by two workers, but the project explicitly states that external services must honour the key to avoid duplicate side effects.

### Paper 6: Kafka: a Distributed Messaging System for Log Processing

1. **Title:** Kafka: a Distributed Messaging System for Log Processing
2. **Authors:** Jay Kreps, Neha Narkhede, Jun Rao
3. **Year:** 2011
4. **Venue:** NetDB Workshop (ACM SIGMOD Workshop on Networking Meets Databases)
5. **DOI:** Not assigned; workshop paper
6. **Objective:** Provide a distributed, partitioned, replicated commit log for high-throughput event streams.
7. **Problem:** Traditional message queues do not scale well for large event logs and repeated consumption.
8. **Methodology:** System design and prototype evaluation.
9. **Algorithms and patterns:** Partitioned log, consumer offsets, replication.
10. **Technologies:** Kafka, ZooKeeper in the original design, Java/Scala.
11. **Experimental setup:** Prototype benchmark against messaging systems.
12. **Evaluation:** Throughput and latency measurements.
13. **Reported results:** High throughput with sequential log storage and partitioning.
14. **Advantages:** Durable ordered log, replay, horizontal scale.
15. **Limitations:** Operational complexity; delivery semantics require consumer design.
16. **Research gap:** Small systems that cannot pay for or operate a broker.

**Connection to our project:** Kafka is **not** used. The project uses direct function calls, HTTP, WebSocket, and MongoDB polling.

### Paper 7: Microservices

1. **Title:** Microservices
2. **Authors:** James Lewis, Martin Fowler
3. **Year:** 2014
4. **Venue:** martinfowler.com article
5. **Link:** https://martinfowler.com/articles/microservices.html
6. **Objective:** Describe the microservice architectural style.
7. **Problem:** Large monolithic applications slow delivery and couple teams.
8. **Methodology:** Architectural description with industry cases.
9. **Patterns:** Independent deployability, business capability services, decentralised data.
10. **Technologies:** General web and service technologies.
11. **Experimental setup:** None.
12. **Evaluation:** Qualitative.
13. **Reported results:** No numeric results; defines characteristics and trade-offs.
14. **Advantages:** Clear team boundaries and independent deployment.
15. **Limitations:** Distributed complexity, testing difficulty, operational overhead.
16. **Research gap:** Tooling for orchestration and failure recovery across services.

**Connection to our project:** The backend is a modular monolith with module boundaries similar to services, but it is one process.

### Paper 8: Microservices: Yesterday, Today, and Tomorrow

1. **Title:** Microservices: Yesterday, Today, and Tomorrow
2. **Authors:** Nicola Dragoni, Saverio Giallorenzo, Alberto Lluch Lafuente, Manuel Mazzara, Fabrizio Montesi, Ruslan Mustafin, Larisa Safina
3. **Year:** 2017
4. **Venue:** Present and Ulterior Software Engineering, Springer
5. **DOI:** 10.1007/978-3-319-67425-4_12
6. **Objective:** Survey the history, current practice, and future of microservices.
7. **Problem:** Understand the shift from monoliths and SOA to microservices.
8. **Methodology:** Literature and practice review.
9. **Patterns:** Service decomposition, API gateways, DevOps.
10. **Technologies:** Containers, cloud, DevOps tooling.
11. **Experimental setup:** None.
12. **Evaluation:** Qualitative survey.
13. **Reported results:** Summarises benefits and open challenges.
14. **Advantages:** Broad overview of the field.
15. **Limitations:** Not a controlled experiment.
16. **Research gap:** Integrating transactions and orchestration in small systems.

**Connection to our project:** Motivates modular design and informs future splitting of execution workers.

### Paper 9: Multi-tenant SaaS applications: maintenance dream or nightmare?

1. **Title:** Multi-tenant SaaS applications: maintenance dream or nightmare?
2. **Authors:** Cor-Paul Bezemer, Andy Zaidman
3. **Year:** 2010
4. **Venue:** Joint ERCIM Workshop on Software Evolution and International Workshop on Principles of Software Evolution (IWPSE-EVOL)
5. **DOI:** 10.1145/1862372.1862393
6. **Objective:** Examine maintenance challenges in multi-tenant SaaS.
7. **Problem:** Sharing one codebase and database across tenants creates coupling and upgrade risk.
8. **Methodology:** Case study / practitioner analysis.
9. **Patterns:** Shared application, tenant configuration, database sharing.
10. **Technologies:** SaaS platforms of that era.
11. **Experimental setup:** Industrial case discussion.
12. **Evaluation:** Qualitative.
13. **Reported results:** Multi-tenancy reduces cost but increases maintenance and isolation concerns.
14. **Advantages:** Identifies real SaaS trade-offs.
15. **Limitations:** Older systems; not about modern MongoDB applications.
16. **Research gap:** Practical tenant isolation verification in small open codebases.

**Connection to our project:** Explains why isolation must be enforced in code and tested, because tenants share one database.

### Paper 10: Data Management in Microservices: State of the Practice, Challenges, and Research Directions

1. **Title:** Data Management in Microservices: State of the Practice, Challenges, and Research Directions
2. **Authors:** Rodrigo Laigner, Yongluan Zhou, Marcos Antonio Vaz Salles, Yijian Liu? (author list includes Rodrigo Laigner, Yongluan Zhou, Marcos Antonio Vaz Salles, Yijian Liu, etc.)
3. **Year:** 2021
4. **Venue:** Proceedings of the VLDB Endowment, 14(13)
5. **Link:** PVLDB archive
6. **Objective:** Survey data management practice and challenges in microservices.
7. **Problem:** Microservices trade database transactions for service independence, creating consistency and data integrity issues.
8. **Methodology:** Systematic review of papers and industry systems.
9. **Patterns:** Sagas, event sourcing, CQRS, distributed transactions, data replication.
10. **Technologies:** Databases, message systems, service frameworks.
11. **Experimental setup:** Literature analysis.
12. **Evaluation:** Classification and gap analysis.
13. **Reported results:** Identifies open problems in consistency, observability, and data ownership.
14. **Advantages:** Modern map of the research area.
15. **Limitations:** Survey, not an experimental comparison.
16. **Research gap:** Lightweight, reproducible implementations with honest consistency guarantees.

**Connection to our project:** Your report and documentation follow the paper's lesson: state clearly that Saga gives business compensation, not atomic distributed transactions.

### Paper 11: The NIST Definition of Cloud Computing

1. **Title:** The NIST Definition of Cloud Computing
2. **Authors:** Peter Mell, Timothy Grance
3. **Year:** 2011
4. **Venue:** NIST Special Publication 800-145
5. **DOI:** 10.6028/NIST.SP.800-145
6. **Objective:** Define cloud computing characteristics and service models.
7. **Problem:** Inconsistent use of the term "cloud".
8. **Methodology:** Standards definition.
9. **Patterns:** On-demand self-service, broad network access, resource pooling, rapid elasticity, measured service; IaaS, PaaS, SaaS.
10. **Technologies:** Cloud platforms.
11. **Experimental setup:** None.
12. **Evaluation:** Standards document.
13. **Reported results:** Five essential characteristics and three service models.
14. **Advantages:** Common vocabulary.
15. **Limitations:** High-level.
16. **Research gap:** Not specific to workflow engines.

**Connection to our project:** The target architecture is PaaS-style hosting (Render) plus a managed database service.

### Paper 12: Microservices Patterns

1. **Title:** Microservices Patterns: With Examples in Java
2. **Author:** Chris Richardson
3. **Year:** 2018
4. **Publisher:** Manning Publications
5. **ISBN:** 9781617294549
6. **Objective:** Provide practical patterns for microservice architecture, including Saga.
7. **Problem:** Distributed data consistency and reliable communication between services.
8. **Methodology:** Pattern catalogue with examples.
9. **Patterns:** Saga orchestration, Saga choreography, transactional outbox, idempotent consumers, API gateway, circuit breaker.
10. **Technologies:** Java, Spring, event-driven systems.
11. **Experimental setup:** Book examples, not a controlled study.
12. **Evaluation:** Practical guidance.
13. **Reported results:** Orchestration centralises Saga logic; choreography decentralises it through events.
14. **Advantages:** Clear comparison of orchestration and choreography.
15. **Limitations:** Patterns need infrastructure and careful design.
16. **Research gap:** Small zero-cost implementations with explicit limits.

**Connection to our project:** `saga.service.js` follows the orchestration pattern. It is a central coordinator that calls compensation handlers directly. There is no choreography.

### Other foundational books

- **Enterprise Integration Patterns** by Gregor Hohpe and Bobby Woolf (2003, Addison-Wesley) catalogues message routing, dead-letter channels, idempotent receivers, and reliable messaging. The dead-letter queue in our project follows the dead-letter channel idea.
- **Designing Data-Intensive Applications** by Martin Kleppmann (2017, O'Reilly) explains reliability, scalability, consistency, and transactions.
- **Concurrency Control and Recovery in Database Systems** by Philip A. Bernstein, Vassos Hadzilacos, and Nathan Goodman (1987, Addison-Wesley) is a standard reference for transactions and recovery.

## 2.3 Existing system comparison

| System type | Objective | Architecture | Advantages | Limitations |
| --- | --- | --- | --- | --- |
| Traditional monolithic workflow systems | Automate steps inside one organisation | Single application and database | Simple transactions and deployment | Hard to integrate external services; vertical scale only |
| Basic task schedulers (for example cron) | Run a job at a time | Timer triggers a script | Very simple | No dependencies, state history, compensation, or tenant model |
| Sequential workflow execution scripts | Run steps in order | Hard-coded code | Easy to start | No visibility, no retries, no durable state |
| Distributed task queues (for example Celery) | Run background tasks across workers | Broker plus workers | Horizontal task processing | A task queue is not a full workflow engine; dependencies and Saga are application work |
| Microservices transaction frameworks | Coordinate service calls | Client-side coordination and protocols | Structured consistency | Need framework and service participation; often heavy |
| Two-phase commit systems | Atomic commit across resource managers | Coordinator and participants | Strong atomicity | Blocking risk, resource manager support required |
| Saga choreography | Decentralised workflow | Services exchange events | Loose coupling | Flow is implicit; hard to debug globally |
| Saga orchestration | Central coordinator | Orchestrator calls services | Clear flow, easier recovery and visibility | Orchestrator is central; must be reliable |
| Cloud workflow platforms | Managed state machines and queues | Cloud-managed services | Scale, monitoring, managed operations | Cost, vendor lock-in |
| Multi-tenant workflow systems | Shared platform for many customers | Tenant isolation layers | Lower cost | Isolation bugs can leak data |
| **Our project** | Zero-cost multi-tenant workflow and Saga platform | Single Express API, React client, one MongoDB, optional retry worker | Complete code, tested tenant isolation, durable state, Saga, DLQ, tracing, analytics | Single-process execution, no broker, no parallel branches, best-effort compensation, not deployed live |

## 2.4 Literature survey table

| Research paper or system | Year | Technologies | Algorithms or patterns | Problem addressed | Advantages | Limitations |
| --- | --- | --- | --- | --- | --- | --- |
| Sagas (Garcia-Molina and Salem) | 1987 | DBMS transactions | Subtransactions, compensation | Long-lived transactions and rollback | Releases locks; structured recovery | Compensation may fail or be impossible |
| Time, Clocks (Lamport) | 1978 | Distributed systems theory | Logical clocks, happened-before | Event ordering without global clock | Foundation for distributed ordering | Not wall-clock time |
| FLP impossibility | 1985 | Distributed systems theory | Consensus impossibility proof | Agreement with one crash | Realistic limits | Asynchronous model |
| Consensus on Transaction Commit (Gray and Lamport) | 2006 | Commit protocols | 2PC, Paxos Commit | Blocking 2PC | Non-blocking commit | Needs supporting participants |
| Idempotence Is Not a Medical Condition (Helland) | 2012 | Messaging | Idempotency keys | Duplicate delivery | Practical deduplication | Receiver must cooperate |
| Kafka (Kreps et al.) | 2011 | Distributed log | Partitioned replicated log | High-throughput events | Scale and replay | Operational cost |
| Microservices (Lewis and Fowler) | 2014 | Web services | Service decomposition | Monolith coupling | Independent deployment | Distributed complexity |
| Microservices survey (Dragoni et al.) | 2017 | Cloud and containers | Service patterns | Understanding microservices | Broad overview | Survey only |
| Multi-tenant SaaS (Bezemer and Zaidman) | 2010 | SaaS | Shared application | Maintenance and isolation | Identifies trade-offs | Older case base |
| Data Management in Microservices (Laigner et al.) | 2021 | Databases, services | Saga, CQRS, event sourcing | Data integrity across services | Modern survey | Literature analysis |
| NIST cloud definition | 2011 | Cloud | Service models | Common cloud vocabulary | Standard | High level |
| Microservices Patterns (Richardson) | 2018 | Java/Spring | Saga orchestration and choreography | Distributed data consistency | Practical patterns | Needs infrastructure |
| Our project | 2026 | Node.js, Express 5, MongoDB, React, React Flow, WebSocket | DAG execution, state machine, Saga orchestration, bounded retries, atomic claims, DFS cycle detection | Tenant-isolated workflows with failure recovery on zero-cost infrastructure | Working code, tests, clear limits | Single-process execution, no broker, no parallel steps, not live-tested on Atlas |

## 2.5 Research gap identification

**What existing systems already accomplish.**

- 2PC works when participants support a commit protocol.
- Message brokers provide durable, scalable event delivery.
- Managed workflow platforms provide durable state machines at scale.
- Saga patterns give a known way to compensate partial failures.
- Multi-tenant SaaS patterns show how to share infrastructure.

**What limitations remain.**

- Small teams cannot easily afford or operate brokers, Redis, and worker clusters.
- Student projects often stop at diagrams and do not verify tenant isolation or failure paths.
- Exactly-once execution across external APIs remains unrealistic without receiver support.
- Many systems do not clearly separate known outcomes from unknown outcomes after a crash.

**What your implementation actually addresses.**

- A complete, tested, single-service workflow engine with tenant isolation, validation, state persistence, Saga compensation, bounded retry, DLQ, tracing, and analytics.
- Explicit uncertain-outcome handling that refuses automatic repetition.
- Zero-cost operation with one API process and one MongoDB database.
- Honest security and limitation documentation.

**What it solves partially.**

- Recovery of forward runs: interrupted runs are failed for review rather than resumed.
- Retry scheduling: polling-based and sequential per tenant.
- Isolation: strong application-level scoping in one shared database, not physical separation.
- Tracing in split API/worker mode: live events from the worker are not bridged to API subscribers.

**What remains unresolved.**

- Distributed execution workers with leases for new executions.
- Event-triggered workflows from webhooks, schedules, or Change Streams.
- Quota enforcement.
- Workflow publishing and immutable versions.
- True hostile-code sandboxing.
- Multi-replica API coordination and shared rate-limit store.

## 2.6 Existing system versus our proposed system

The table compares actual capabilities. "Evidence" points to the file that supports the claim.

| Capability | Traditional script | Basic scheduler | Broker-based orchestration | Our implementation | Evidence |
| --- | --- | --- | --- | --- | --- |
| Workflow creation | Code edits | Job entries | Definition API or DSL | Visual editor and REST API | `frontend/src/features/workflows/`, `backend/src/modules/workflows/` |
| Workflow definition | Hard-coded | Job entry | YAML or JSON | Validated node/edge draft JSON | `workflow.model.js`, `graph-validation.js` |
| Workflow execution | Local process | Timer | Multiple services | In-process state machine | `execution.engine.js` |
| Task scheduling | Sequential code | Time-based | Broker and workers | Sequential graph walk; durable retry scheduling | `execution.engine.js`, `retry.scheduler.js` |
| Task dependencies | Code | None | DAG engine | Edges with condition branch handles | `workflow.model.js`, `graph-validation.js` |
| Multi-tenancy | None or custom | None | Shared or isolated | Shared database, application-enforced `tenantId` | `tenant-context.js`, `tenant-scoped-repository.js` |
| Tenant isolation | Weak | None | Varies | Verified context, tenant filters, indexes, tests | `tenant-isolation.test.js` |
| Workflow state management | Variable | Limited | Engine state | Persisted state machine with atomic transitions | `execution-state-machine.js`, `execution.repository.js` |
| Saga orchestration | No | No | Common | Yes, central orchestrator | `saga.service.js` |
| Forward execution | Yes | Yes | Yes | Steps persisted before effects | `execution.engine.js` |
| Compensation | No | No | Often | Reverse-order explicit handlers | `saga.service.js`, `compensation.registry.js` |
| Transaction management | Database transactions | None | Varies | Single MongoDB operations plus compensation; no 2PC | `execution.repository.js` |
| Retry mechanism | Maybe | Sometimes | Often | Bounded policy and persisted tasks | `retry.policy.js`, `retry.repository.js` |
| Timeout handling | Maybe | Maybe | Yes | Execution deadline and HTTP timeout | `execution.engine.js`, `http-task.js` |
| Failure recovery | Manual | Restart | Engine-specific | Startup claim and safe compensation resume | `execution.service.js`, `recovery.js` |
| Idempotency | No | No | Engine-specific | Execution key, HTTP header, atomic claims | `execution.schema.js`, `http-task.js` |
| Concurrency | Process threads | Workers | High | Node event loop; bounded worker concurrency | `server.js`, `retry.scheduler.js` |
| Parallel execution | Maybe | Across jobs | Yes | **No parallel steps** | `execution.engine.js` |
| Event handling | No | Timers | Brokers | Durable events; in-memory WebSocket trace | `execution-event.repository.js`, `trace.publisher.js` |
| Database persistence | Yes | Maybe | Yes | MongoDB with nine collections | `backend/src/db/models.js` |
| API architecture | None | Maybe | Yes | Express REST plus WebSocket | `backend/src/app.js` |
| Monitoring | Logs | Logs | Metrics | Admin analytics, runtime metrics file, logs | `analytics.repository.js`, `runtime-metrics.js` |
| Testing | Maybe | Maybe | Varies | 157 backend and 17 frontend tests | `backend/tests/`, `frontend/tests/` |
| Reliability | Low | Medium | High | Medium; clear failure handling, single process | `docs/FINAL_PROJECT_REPORT.md` |

### Claimed improvements with evidence

| Claim | Actual evidence | Honest boundary |
| --- | --- | --- |
| Tenant data cannot be read across tenants through the API | Cross-tenant integration tests pass; every repository filter includes verified `tenantId` | The database itself does not enforce row-level security. Anyone with database credentials can read all tenants. |
| Workflows are validated before saving and execution | Server `validateDraftGraph` and `validateWorkflowStructure`; client mirrors checks | Drafts can still save without full structural readiness; execution requires structure |
| Saga compensation runs in reverse order | `getRequiredCompensationSteps(saga).reverse()` in `saga.service.js` | Only completed compensatable task steps; compensation can fail and is best effort |
| Retries do not duplicate work across two retry workers | Atomic `findOneAndUpdate` claims with claim IDs and expiry | External services must honour `Idempotency-Key` to avoid duplicate side effects |
| Execution state cannot jump illegally | Transition table plus atomic filter on previous status | Recovery is best effort for partial records |
| Live trace is tenant-scoped | Ticket bound to tenant and key; subscribe checks ownership | Events are best effort and in memory; not durable |

---

# 3. Complete System Architecture

## 3.1 Architecture at a glance

The project is a **modular monolith with an optional retry worker process**.

- The **React client** runs in the browser and talks to the Express API over HTTP and WebSocket.
- The **Express 5 API** serves `/api/v1/*`, the WebSocket trace endpoint, and the built frontend files.
- The **execution engine** is a set of JavaScript modules linked by direct function calls inside the API process.
- The **MongoDB database** stores all durable state in one database named `workflow_engine` by default.
- The **retry worker role** (`PROCESS_ROLE=worker`) runs the same code image but only starts the retry scheduler and a small health server. It does not accept HTTP API traffic and does not run new executions.

### High-level diagram

```mermaid
flowchart TB
    subgraph Browser["Browser"]
        UI["React 19 + React Flow + Zustand"]
        Store["workflowStore / traceStore"]
        Axios["Axios apiClient (key in memory only)"]
        WSC["traceSocket (ticket auth)"]
        UI --> Store
        Store --> Axios
        Store --> WSC
    end

    subgraph API["Express 5 API process (PROCESS_ROLE=all or api)"]
        MW["Helmet, CORS, JSON limit, request ID"]
        RL["Rate limits: IP then tenant"]
        AUTH["Bearer API key auth + verified tenant context"]
        ROUTES["Routers: workflows, api-keys, executions, dlq, admin"]
        WF["Workflow service + graph validation"]
        EX["Execution service"]
        ENG["Execution engine (DAG runner, retry, failure)"]
        SAGA["Saga service + compensation registry"]
        REL["Retry/DLQ repositories"]
        TRACE["Trace publisher + WebSocket gateway"]
        ADMIN["Admin analytics service"]
        SCHED["Retry scheduler (in all role only)"]
        STATIC["Static frontend dist + SPA fallback"]
        MW --> RL --> AUTH --> ROUTES
        ROUTES --> WF
        ROUTES --> EX --> ENG --> SAGA
        ENG --> REL
        ENG --> TRACE
        ROUTES --> ADMIN
        ROUTES --> TRACE
    end

    subgraph Worker["Optional worker process (PROCESS_ROLE=worker)"]
        WSCHED["Retry scheduler"]
        WHEALTH["/health and /ready on port 5100"]
    end

    subgraph DB["MongoDB (one shared database)"]
        C1["tenants, apikeys"]
        C2["workflows"]
        C3["workflowexecutions, nodeexecutions, executionevents, sagas"]
        C4["retrytasks, deadletterrecords"]
    end

    Axios -->|"HTTPS JSON + Bearer key"| MW
    WSC -->|"WSS + one-time ticket"| TRACE
    STATIC --> UI
    WF --> C2
    EX --> C3
    SAGA --> C3
    REL --> C4
    AUTH --> C1
    ADMIN --> C3
    ADMIN --> C4
    SCHED --> C4
    SCHED --> EX
    WSCHED --> C4
    WSCHED --> ENG
```

**How to read the diagram.** Request arrows go down from the browser into the API. The API creates a verified tenant context before any route runs. Workflow routes use the workflow service. Execution routes use the execution service, which creates the engine and the Saga service. The retry scheduler calls the execution service's `processDueRetries`. MongoDB stores every collection in one database. The worker process shares the database but not memory.

## 3.2 Frontend architecture

**What it does.** The frontend renders three pages: a landing page, the workflow editor, and the administration dashboard. It builds and edits graphs, saves drafts, starts runs, shows live traces, lists dead-letter records, and shows analytics.

**Why it exists.** Users need a visual way to define branching workflows and observe execution. A JSON-only API would be hard to use in a demonstration.

**Main files and responsibilities.**

| File | Responsibility |
| --- | --- |
| `frontend/src/main.jsx` | React root render |
| `frontend/src/app/App.jsx` | Routes: `/`, `/workflows/editor`, `/workflows/:workflowId/edit`, `/admin`, `/admin/dashboard` |
| `frontend/src/pages/HomePage.jsx` | Landing page with links and project status |
| `frontend/src/pages/WorkflowEditorPage.jsx` | Editor layout, keyboard shortcuts, unsaved-change guard, workflow loading |
| `frontend/src/features/workflows/canvas/workflowStore.js` | Zustand store: nodes, edges, undo/redo, validation, save |
| `frontend/src/features/workflows/canvas/WorkflowCanvas.jsx` | React Flow canvas |
| `frontend/src/features/workflows/canvas/NodePalette.jsx` | Add nodes by drag or click; shows node/edge limits |
| `frontend/src/features/workflows/canvas/ConfigPanel.jsx` | Edit selected node or edge |
| `frontend/src/features/workflows/canvas/EditorToolbar.jsx` | Name/slug, validate, save, undo, redo, delete, layout, import/export |
| `frontend/src/features/workflows/canvas/ValidationPanel.jsx` | Show graph issues and structure readiness |
| `frontend/src/features/workflows/canvas/ApiKeyControl.jsx` | Keep the API key in memory |
| `frontend/src/features/workflows/nodes/*` | Custom node components |
| `frontend/src/features/workflows/edges/WorkflowEdge.jsx` | Edge styling with true/false branch labels |
| `frontend/src/features/workflows/validation/*` | Client graph validation, auto-layout, JSON import/export |
| `frontend/src/features/execution/ExecutionTracePanel.jsx` | Start run, list recent executions, show progress, Saga, retry, DLQ status, events |
| `frontend/src/features/execution/traceStore.js` | Trace state, REST reconciliation, WebSocket subscription |
| `frontend/src/features/execution/traceState.js` | Pure trace reducer helpers |
| `frontend/src/features/execution/DeadLetterPanel.jsx` | List DLQ, inspect attempts, replay, resolve |
| `frontend/src/features/admin/AdminDashboardPage.jsx` | Admin UI |
| `frontend/src/features/admin/dashboardState.js` | Pure dashboard state helpers |
| `frontend/src/services/apiClient.js` | Axios instance, in-memory key, error helpers |
| `frontend/src/services/traceSocket.js` | Reconnecting WebSocket client |
| `frontend/src/styles/*.css` | Global, editor, and admin styles |

**How it communicates.** REST calls use Axios with base URL `import.meta.env.VITE_API_BASE_URL || '/api/v1'`. In production the API and frontend share one origin. The API key is stored in a module-level variable in `apiClient.js`, never in local storage. WebSocket tracing uses `createTraceSocketClient`, which requests a new single-use ticket for every connection attempt and sends `wf-trace.v1` plus `wf-ticket.<ticket>` as subprotocols.

**Failure behavior.** If the API is unreachable, `getApiErrorMessage` returns a clear network message. If a trace socket closes, the client reconnects with delays 500, 1000, 2000, and 4000 ms and re-fetches durable state.

## 3.3 Backend architecture

**Entry point.** `backend/src/server.js` starts the process. It reads `PROCESS_ROLE`.

- `all` (default): connects MongoDB, runs startup recovery, starts the Express API, attaches the WebSocket gateway, and starts the in-process retry scheduler.
- `api`: same as all except the retry scheduler is not started. Keep one replica.
- `worker`: starts only the retry scheduler and a health server on port 5100. No REST API, no WebSocket, no startup recovery.

**Application wiring.** `backend/src/app.js` creates the Express app. Middleware order is important:

1. Request ID and request log (never logs keys, query strings, or bodies).
2. Helmet with a Content Security Policy.
3. CORS restricted to `CLIENT_ORIGIN`.
4. JSON body parser with a 256 KB limit.
5. Public health and readiness routes.
6. API docs outside production, or in production only when `API_DOCS_ENABLED=true`.
7. IP rate limit on `/api/v1`.
8. Protected route groups with `authentication`, `enforceVerifiedTenantContext`, and tenant rate limit.
9. Routers for workflows, API keys, executions, DLQ, and admin analytics.
10. Static frontend files and SPA fallback for non-API paths.
11. 404 JSON handler.
12. Central error handler.

**Layer pattern.** Each module follows a consistent shape: route, controller, service, repository, model, schema. The controller converts HTTP to service calls and serializes responses. The service applies business rules and validation. The repository enforces tenant scoping and safe field allowlists.

**Module responsibilities.**

| Module | Path | Responsibility |
| --- | --- | --- |
| Config | `backend/src/config/` | Environment validation with Zod; Pino logger with redaction |
| Database | `backend/src/db/` | Connection, models, tenant context, tenant-scoped repository |
| Middleware | `backend/src/middleware/` | API-key auth, tenant spoof check, scope and permission checks, rate limits |
| Tenants | `backend/src/modules/tenants/` | Tenant model, quota validation, tenant repository |
| Identity | `backend/src/modules/identity/` | API key format, HMAC-SHA256 hashing, key lifecycle |
| Workflows | `backend/src/modules/workflows/` | Draft schema, graph validation, cycle detection, optimistic save |
| Execution | `backend/src/modules/execution/` | State machine, engine, Saga, compensation, recovery, task executors |
| Reliability | `backend/src/modules/reliability/` | Retry tasks, DLQ, scheduler, replay and resolve |
| Sandbox | `backend/src/modules/sandbox/` | Worker Thread script execution with limits |
| Tracing | `backend/src/modules/tracing/` | Trace tickets, publisher, WebSocket gateway |
| Admin | `backend/src/modules/admin/` | RBAC and MongoDB analytics |
| Observability | `backend/src/observability/` | Optional runtime metrics file for load tests |
| Routes | `backend/src/routes/` | Health and docs routes |
| Errors | `backend/src/shared/errors/` | Typed application errors |

## 3.4 Workflow engine architecture

The engine is split into focused files:

| File | Responsibility |
| --- | --- |
| `backend/src/modules/execution/execution.service.js` | Start execution, validate snapshot, idempotency, list, cancel, process retries, replay DLQ, recovery |
| `backend/src/modules/execution/execution.engine.js` | Sequential DAG walk, per-node attempts, failure handling, trace events |
| `backend/src/modules/execution/execution-state-machine.js` | Pure transition checks for executions and Sagas |
| `backend/src/modules/execution/execution.constants.js` | Status lists and transition tables |
| `backend/src/modules/execution/execution.transitions.js` | Apply transition, write event, publish trace |
| `backend/src/modules/execution/execution.repository.js` | Atomic compare-and-set transition, recovery claims |
| `backend/src/modules/execution/node-execution.repository.js` | Initialize one record per node, update node state, skip pending |
| `backend/src/modules/execution/node-executor.registry.js` | Validate and prepare node configuration; execute node |
| `backend/src/modules/execution/http-task.js` | Safe HTTP call with SSRF checks, timeout, Idempotency-Key |
| `backend/src/modules/execution/expression.js` | Parse and evaluate safe condition expressions |
| `backend/src/modules/execution/safe-config.js` | Allowlists, URL checks, header/body limits, IP blocking |
| `backend/src/modules/execution/retry.policy.js` | Retry policy validation, failure classification, delay computation |
| `backend/src/modules/execution/saga.service.js` | Create Saga, forward steps, compensation orchestration |
| `backend/src/modules/execution/compensation.registry.js` | Allowed compensation handlers (`http_request`, `noop`) |

**How a node is prepared.** `registry.prepareWorkflow(nodes)` calls `prepareNode` for every node. Unknown node types, unknown config keys, bad expressions, bad compensation handlers, and unsafe URLs fail before execution starts.

**How the engine walks the graph.** It builds a map of nodes and outgoing edges, finds the trigger, and enters a `while (currentNodeId)` loop. For each node it executes the handler, decides the next node (a condition chooses the `true` or `false` edge; other nodes must have exactly one outgoing edge), records completion, and moves on. This is a sequential walk, not a parallel scheduler.

## 3.5 Saga orchestration architecture

```mermaid
flowchart LR
    A["Task node starts"] --> B["beginForwardStep: Saga step RUNNING"]
    B --> C["Execute task"]
    C -->|"success"| D["completeForwardStep: COMPLETED"]
    C -->|"retryable failure"| E["Persist RetryTask; execution WAITING"]
    E --> F["Scheduler or inline retry"]
    F --> C
    C -->|"permanent or exhausted"| G["Create DLQ record; failForwardStep"]
    G --> H["handleFailure"]
    D --> I["Next node"]
    I -->|"all done"| J["completeSaga: COMPLETED"]
    H --> K{"Completed compensatable steps?"}
    K -->|"no"| L["failSaga; execution FAILED"]
    K -->|"yes"| M["beginCompensation; execution COMPENSATING"]
    M --> N["compensate: reverse completion order"]
    N --> O{"All succeeded?"}
    O -->|"yes"| P["completeCompensation; execution COMPENSATED"]
    O -->|"no or uncertain"| Q["partialCompensation; execution FAILED"]
```

**Why this design.** Recording the forward step before the side effect means the Saga knows a step was attempted even if the process dies. Recording compensation attempts after each attempt means recovery can tell what was tried. Running compensation in reverse order follows the dependency order of the business actions.

## 3.6 Multi-tenancy architecture

```mermaid
flowchart TB
    R["HTTP request with Authorization: Bearer wfk_keyId_secret"] --> H["Parse and HMAC verify key"]
    H --> K["Load ApiKey record by keyId"]
    K --> T["Check hash, pepper version, revocation, expiry"]
    T --> A["Load Tenant; check active"]
    A --> C["createVerifiedTenantContext(tenantId)"]
    C --> W["WeakSet marks context as trusted"]
    W --> M["enforceVerifiedTenantContext: reject mismatched X-Tenant-Id/body/query"]
    M --> S["requireScope / requirePermission"]
    S --> RP["Repository: requireTenantContext(context)"]
    RP --> Q["MongoDB filter always contains tenantId"]
    Q --> D["Data for one tenant only"]
```

**What is shared.** One application process, one database, one set of collections, one API for all tenants.

**What separates tenants.** A mandatory immutable `tenantId` on every tenant-owned document; tenant-leading compound indexes; repository methods that always add the tenant filter; verified context that cannot be forged; tenant-scoped WebSocket subscriptions; tenant-scoped rate-limit keys; admin analytics scoped to one tenant unless a `platform_admin` key asks for platform data.

**What is not separated.** There is no database per tenant and no schema per tenant. Database credentials are not tenant-specific. A direct database user can see all tenants. This is why application-level controls and tests matter.

## 3.7 Task execution architecture

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Express API
    participant S as ExecutionService
    participant E as Engine
    participant DB as MongoDB
    participant X as External HTTP
    participant T as TracePublisher

    C->>A: POST /api/v1/executions
    A->>S: startExecution(context, body)
    S->>DB: Validate tenant, load workflow
    S->>S: Validate graph + prepare nodes
    S->>DB: Insert WorkflowExecution (PENDING)
    S->>DB: Insert NodeExecutions + Saga
    S->>E: execute(context, execution, prepared)
    loop Each reachable node
        E->>DB: Node RUNNING, Saga forward step
        E->>T: NODE_STARTED
        E->>X: HTTP task (timeout, Idempotency-Key)
        X-->>E: 2xx or error
        E->>DB: Node COMPLETED, Saga step COMPLETED
        E->>T: NODE_COMPLETED
    end
    E->>DB: Execution COMPLETED + event
    E-->>S: final execution
    S-->>A: result
    A-->>C: 201 JSON
```

## 3.8 Distributed communication architecture

**What is actually distributed.**

1. The browser and the server are separate processes on different machines, communicating over HTTP and WebSocket.
2. The API calls external HTTP services over the network when a workflow has `http_request` tasks.
3. MongoDB is a separate database service.
4. The optional worker process is a separate OS process that shares MongoDB with the API and claims retry tasks atomically.
5. Docker Compose and Kubernetes manifests define separate API and worker containers or pods.

**What is not distributed.**

- New execution steps do not run in separate execution workers. All steps run inside the API process that received `POST /executions`.
- There is no message broker, service discovery, distributed lock service, or consensus protocol.
- Trace events are in-memory. In split API/worker mode, worker trace events do not reach API WebSocket subscribers.

**Communication methods.**

| Path | Method | Notes |
| --- | --- | --- |
| Browser to API | HTTPS REST JSON | Bearer API key |
| Browser to API | WebSocket | Ticket in subprotocol header |
| API to external service | HTTP via Node `fetch` | Timeout, no redirects, optional `Idempotency-Key`, SSRF checks |
| API/worker to MongoDB | MongoDB Wire Protocol via Mongoose | Pool size configurable |
| API to worker | None directly | Both use MongoDB records and atomic claims |
| Internal modules | Direct function calls | Single process |

## 3.9 Database architecture

MongoDB with Mongoose 9. One connection is created with `mongoose.createConnection`. `createModels(connection)` builds nine models. `model.init()` creates the indexes at startup. Every tenant-owned collection has indexes that start with `tenantId`. Uniqueness that is tenant-scoped includes `tenantId`. Backend transactions are not used across collections; single-document atomic updates and unique indexes protect critical invariants. Chapter 8 gives the full schema.

## 3.10 API architecture

REST under `/api/v1`. JSON request and response bodies. Standard lists return `{ data, pagination }`. Errors return `{ error: { code, message, details? } }`. Protected routes require `Authorization: Bearer <key>` and a matching API-key scope. Admin analytics routes also require a server-derived permission. The OpenAPI document is built in `backend/src/docs/openapi.js` and exposed by `backend/src/docs/swagger-ui.js` and `backend/src/routes/docs.routes.js`.

## 3.11 Event and messaging architecture

**Durable events.** Every execution state transition inserts a row in `executionevents` with `fromState`, `toState`, `nodeId`, `reason`, and `metadata`. This is an audit log, not a message bus.

**Live trace events.** `createTracePublisher()` keeps a `Map<tenantId, Map<executionId, Set<listener>>>`. The engine, Saga service, transitions, and DLQ service publish events. The WebSocket gateway subscribes listeners for allowed executions and forwards sanitized envelopes to browser clients. Delivery is best effort. Events are never broadcast across tenants or unrelated executions.

**No broker.** There is no Kafka, RabbitMQ, Redis, Celery, SQS, or event bus. `send_email` is a simulation and sends nothing.

## 3.12 Failure recovery architecture

```mermaid
flowchart TD
    START["API process starts (role all or api)"] --> DB["Connect MongoDB"]
    DB --> REC["recoverInterruptedExecutionsForAllTenants"]
    REC --> FOR["For each tenant: list active executions"]
    FOR --> A{"Active retry task exists?"}
    A -->|"yes"| SKIP["Leave WAITING execution for retry scheduler"]
    A -->|"no"| CLAIM["Atomic claimForRecovery with claimId + expiry"]
    CLAIM --> S{"Saga status?"}
    S -->|"COMPENSATED / PARTIALLY_COMPENSATED"| FIN["Finish state from persisted Saga; no new calls"]
    S -->|"COMPENSATING"| RESUME["markInterruptedForwardSteps; compensate only PENDING or FAILED comps"]
    RESUME --> DONE{"All compensation succeeded?"}
    DONE -->|"yes"| COMP["Execution COMPENSATED"]
    DONE -->|"no"| PART["Saga PARTIALLY_COMPENSATED; execution FAILED"]
    S -->|"RUNNING"| FAIL["Mark Saga FAILED; execution FAILED (EXECUTION_INTERRUPTED)"]
```

**What happens on failure of each component.**

| Component fails | Effect | Recovery |
| --- | --- | --- |
| Browser tab | Live trace stops; run continues in API | Reopen editor and reload durable execution |
| API process during forward run | Run stops mid-way; in-memory promise lost | Startup marks forward run `FAILED` with `EXECUTION_INTERRUPTED`; operator starts a new run |
| API process during compensation | Compensation stops | Startup resumes only safe persisted compensation steps; RUNNING steps become `UNCERTAIN` |
| API process during a scheduled retry claim | Claim expires | Expired claim marked `UNCERTAIN`, DLQ record created, no automatic repeat |
| External HTTP service | Task error classified | Retry if allowed; otherwise DLQ and compensation |
| MongoDB down | Readiness 503; operations fail with typed error | Driver reconnects when MongoDB returns; restart if startup connection fails |
| Worker process | No retries processed until another worker or restart | Claims expire safely; no duplicate automatic execution |
| WebSocket | Subscription closes | Client gets new ticket and reloads REST state |

## 3.13 Monitoring and logging architecture

- **Pino logger** (`backend/src/config/logger.js`) writes structured JSON logs. `redactSensitiveText` removes secrets from error messages. Request logs contain request ID, tenant ID, key ID, method, path without query, status, and duration.
- **Request ID** is a server-generated UUID in `X-Request-Id`.
- **Health and readiness**: `/api/v1/health` is a shallow check; `/api/v1/ready` pings MongoDB and returns 503 when not ready.
- **Runtime metrics** (`backend/src/observability/runtime-metrics.js`) write JSONL to `LOAD_TEST_METRICS_FILE` only when configured. No metrics HTTP endpoint is exposed.
- **Admin analytics**: quotas, usage, summaries, failure breakdowns, heatmap buckets, latency summaries, recent failures and DLQ items.

## 3.14 Storage architecture

All durable state is in MongoDB. There is no file storage, object storage, or cache. The frontend build output lives in `frontend/dist` and is served statically by Express when present. Uploaded workflow JSON is read in the browser and stored only as a workflow draft in MongoDB.

## 3.15 Deployment architecture

| Deployment form | Files | Status |
| --- | --- | --- |
| Local development | Root `package.json` scripts, Vite dev server, `backend/.env` | Supported |
| Single free web service on Render | `render.yaml`, `Dockerfile`, `backend/.env.production.example`, `docs/DEPLOYMENT_GUIDE.md` | Prepared; not deployed |
| MongoDB Atlas M0 | `MONGODB_URI` secret | Prepared; not connected |
| Docker Compose with mongo, api, worker | `docker-compose.yml`, `Dockerfile` | Files exist; not run because Docker was unavailable |
| Kubernetes API + worker + optional HPA | `deploy/k8s/*.yaml` | Files exist; not applied |
| CI | `.github/workflows/ci.yml` | Runs checks, tests, build, and a new non-deploying Docker build step; the Docker step had not yet run in GitHub Actions at release time |

**Single-process deployment diagram**

```mermaid
flowchart LR
    U["User browser"] -->|"HTTPS + WSS on one origin"| R["Render Free web service (one instance)"]
    R --> API["Express process: API + WebSocket + recovery + retry scheduler"]
    API -->|"MongoDB driver, TLS"| M["MongoDB Atlas M0 (workflow_engine)"]
```

**Split deployment diagram (prepared)**

```mermaid
flowchart LR
    U["User browser"] -->|"HTTPS + WSS"| API["API container / pod (PROCESS_ROLE=api, one replica)"]
    API -->|"reads/writes"| M["MongoDB"]
    W["Worker container / pod(s) (PROCESS_ROLE=worker)"] -->|"atomic retry claims"| M
    API -.->|"no direct traffic"| W
```

---

# 4. Complete End-to-End Application Workflow

This chapter traces the real order of operations. Function names come from the source files cited.

## 4.1 Application startup

### Local development

The root `package.json` provides:

- `npm run dev`: runs backend `node --watch src/server.js` and frontend `vite` together using `concurrently`.
- `npm run build`: builds the frontend into `frontend/dist`.
- `npm start`: starts the backend.
- `npm test`: runs backend tests, then frontend tests.
- `npm run check`: backend syntax check, then frontend production build.

The frontend dev server defaults to port 5173. The backend defaults to port 5000. `frontend/.env.local` sets `VITE_API_BASE_URL=http://localhost:5000/api/v1` for local development. In production, the default is the same-origin `/api/v1`.

### Backend startup sequence

1. `backend/src/server.js` imports `env` from `backend/src/config/env.js`. Zod validates every environment variable. Invalid values cause a safe error and exit code 1.
2. If the role is `all` or `api` and `API_KEY_PEPPER` is missing, the process exits with an error message.
3. If `MONGODB_URI` is missing, the process exits.
4. `start()` calls `connectDatabase()` in `backend/src/db/connection.js`. It creates one Mongoose connection with pool size `MONGODB_MAX_POOL_SIZE` (default 10), waits for the connection, calls `createModels(connection)`, and calls `model.init()` on every model to create indexes.
5. Runtime metrics start if `LOAD_TEST_METRICS_FILE` is set.
6. For `all` or `api`:
   - `createApp()` wires middleware and routes.
   - Startup recovery runs: `recoverInterruptedExecutionsForAllTenants(getDatabase().models, { logger, tracePublisher })`.
   - The HTTP server listens on `PORT`.
   - `attachExecutionTraceGateway()` attaches the WebSocket endpoint `/api/v1/ws/executions`.
   - In `all` role only, `createRetryScheduler()` starts polling.
7. For `worker`:
   - A small health HTTP server starts on `WORKER_HEALTH_PORT` (default 5100) with `/health` and `/ready`.
   - The retry scheduler starts.
8. On `SIGINT` or `SIGTERM`, `shutdown()` stops the scheduler, closes the health server, closes the WebSocket gateway, closes the HTTP server, stops metrics, and disconnects MongoDB. A 10-second force timer closes remaining connections.
9. The frontend loads `main.jsx`, mounts `App`, and renders the route. The user enters an API key in memory. Axios attaches it to later requests.

## 4.2 Tenant creation and identification

### How tenants are created

There is **no public tenant registration endpoint**. Tenants and privileged keys are created by the local script `backend/scripts/provision-tenant.js`.

Example command:

```text
API_KEY_PEPPER=<at least 32 chars> MONGODB_URI=<uri> \
node backend/scripts/provision-tenant.js \
  --name "Demo tenant" --slug demo-tenant \
  --role tenant_admin \
  --scopes workflows:read,workflows:write,executions:read,executions:write,keys:read,keys:write,dlq:read,dlq:write
```

The script:

1. Validates name, slug, role, and scopes.
2. Connects to MongoDB.
3. Reuses or creates a tenant with `status: active`.
4. Creates a verified tenant context with `createVerifiedTenantContext(tenant._id)`.
5. Calls `apiKeyService.createKey(context, { scopes, expiresAt }, { role })`.
6. Prints the tenant ID, key ID, prefix, role, scopes, and the raw key once. The raw key is never stored.

### How tenant IDs are generated

Tenant `_id` values are MongoDB ObjectIds generated by the driver. Execution IDs are UUIDs from `randomUUID()`. API key IDs are 12 random bytes in hex (24 characters); the secret is 32 random bytes in base64url; the full key looks like `wfk_<keyId>_<secret>`.

### How tenants are identified during requests

1. The client sends `Authorization: Bearer wfk_<keyId>_<secret>`.
2. `createAuthenticationMiddleware` in `backend/src/middleware/auth.middleware.js` extracts the token with `extractBearerToken`.
3. `parseApiKey` checks the key format.
4. `apiKeyService.verifyBearerToken` looks up the key by `keyId`, recomputes the HMAC-SHA256 hash of the secret using the server pepper, and compares with `timingSafeEqual`.
5. It checks pepper version, revocation, expiry, and that the tenant is `active`.
6. It builds `request.auth` with `keyId`, `tenantId`, `role`, `permissions`, and `scopes`.
7. It calls `createVerifiedTenantContext(verified.tenantId)` and sets `request.tenantContext`.

### How tenant context is maintained

`backend/src/db/tenant-context.js` keeps a module-level `WeakSet` named `verifiedContexts`. `createVerifiedTenantContext` freezes the object and adds it to the WeakSet. `requireTenantContext(context)` throws `MissingTenantContextError` unless the exact object is in the WeakSet. Repositories call it as their first step. A plain object like `{ tenantId: "..." }` is rejected.

### Validation and spoofing rejection

`enforceVerifiedTenantContext` checks three client-controlled places: the `X-Tenant-Id` header, a top-level body `tenantId`, and a query `tenantId`. If any exists and does not equal the verified tenant ID, the request fails with `TenantIsolationError` (403). If tenant context is missing, it fails with `MissingTenantContextError`. If the key is missing, malformed, revoked, expired, or wrong, the response is the same generic 401 message.

### How tenant-specific data is accessed

The repository receives the verified context. `createTenantScopedRepository().findById(context, id)` runs `model.findOne({ _id: id, tenantId })`. `findMany`, `updateById`, and `deleteById` all include `tenantId` in the filter. `create` forces `tenantId` from the context and rejects a client `tenantId` field. Execution, node, event, Saga, retry, DLQ, workflow, and API-key repositories follow the same rule.

### What happens when tenant information is missing or invalid

| Case | Result |
| --- | --- |
| No Authorization header | 401 generic authentication failure |
| Malformed or unknown key | 401 generic failure; unknown keys still run a dummy hash comparison |
| Revoked or expired key | 401 |
| Suspended tenant | 401 |
| Mismatched `X-Tenant-Id`, body `tenantId`, or query `tenantId` | 403 tenant isolation error |
| Missing verified context in a repository | Internal `MissingTenantContextError` |
| Cross-tenant resource ID | 404 not found, because the query includes the verified tenant ID |

## 4.3 Workflow creation and definition

### Editor flow

1. User opens `/workflows/editor`.
2. The palette offers four node types: Trigger, Task, Condition, End.
3. The user drags or clicks to add nodes, drags handles to connect them, selects nodes to edit labels and settings, and connects Condition `true` and `false` handles.
4. `workflowStore.js` keeps nodes, edges, selection, undo history, redo history, draft revision, and validation state.
5. The editor checks limits: default 100 nodes and 250 edges. It rejects duplicate edges and self-loops while editing.
6. The user enters a name and slug. `Validate Workflow` runs client validation. `Save Draft` sends `POST /workflows` for a new workflow, or `PUT /workflows/:id/draft` with `draftRevision` for an existing one.

### Node data model

| Node type | Required data | Rules |
| --- | --- | --- |
| `trigger` | `label`, `triggerType`, optional `config` | One trigger; no incoming edges; no user code in config |
| `task` | `label`, `action`, `config` | Supported actions: `http_request`, `transform_data`, `transform_script` (stored as `transform_data` with `script`), `delay`, `send_email`; one outgoing edge unless final |
| `condition` | `label`, `expression` | No incoming restriction; exactly two outgoing edges, one with `sourceHandle: "true"`, one with `"false"` |
| `end` | `label`, optional `summary` | At least one end; no outgoing edges |

Trigger types in the schema are `manual`, `webhook`, and `schedule`. Only manual execution is implemented; there is no webhook or schedule listener.

### Server validation

`validateDraftGraph(input, limits)` in `backend/src/modules/workflows/graph-validation.js`:

1. Checks the graph is a plain object with nodes and edges arrays and no unknown keys.
2. Enforces maximum node and edge counts.
3. Normalizes and validates every node: unique ID, allowed type, typed `data` fields, length limits, safe config text.
4. Validates edges: unique IDs, known endpoints, valid source handle, no self-loop, no duplicate condition branch edges, no duplicate edge.
5. Runs `findCycles()` using depth-first search with three states (unvisited, visiting, visited). A back edge to a visiting node records the cycle with its node IDs and edge IDs and produces `CYCLE_DETECTED`.
6. Returns `{ valid, issues, normalized }`. Invalid drafts fail with 422 and issue details.

`validateWorkflowStructure(nodes, edges)` performs readiness checks used before execution: exactly one trigger, at least one end, no incoming edge to a trigger, no outgoing edge from an end, non-trigger/non-end nodes need an incoming edge, task nodes need exactly one outgoing edge, condition nodes need both branches, all nodes reachable, and a cycle check. The editor shows these as structure issues. Execution rejects a workflow that fails these checks.

### Draft saving and concurrency

`workflowService.saveDraft` validates the draft, then `workflowRepository.saveDraft` runs:

```text
findOneAndUpdate(
  { _id, tenantId, draftRevision: expectedRevision },
  { $set: { draft }, $inc: { draftRevision: 1 } }
)
```

If no document matches, the repository checks whether the workflow exists for the tenant. If it exists, it throws a `ConflictError` (409). If not, it returns not found (404). This prevents one save from silently overwriting another.

### How dependencies and execution order are represented

Edges define order. Each edge has `source`, `target`, optional `sourceHandle` (`true`/`false`), and optional labels. A condition node route is selected by evaluating the expression against the execution input. There is no join or fan-in, because only one path runs.

### How input and output data pass between steps

The execution `input` object is passed to every node handler. Condition expressions read from it by path (for example `order.total > 100`). A node's output is stored in `nodeexecutions` and in the Saga step's `forwardResult`. The engine does not pass one node's output into the next node's input. HTTP task output stores only `statusCode`, `durationMs`, and `attempts`; response bodies and headers are not stored.

## 4.4 Workflow execution

### Start sequence in code

1. `execution.controller.start` calls `executionService.startExecution(request.tenantContext, request.body)`.
2. `startExecution` validates the body with `startExecutionSchema`: `workflowId`, optional `idempotencyKey` (8-128 chars), optional `input` (JSON, max 8192 bytes, no `tenantId` or `$` keys).
3. It loads the tenant and requires `status === 'active'`.
4. It loads the workflow inside the tenant. Missing workflow returns 404.
5. It validates the saved draft with `validateDraftGraph` and `validateWorkflowStructure`.
6. It prepares every node with `registry.prepareWorkflow`. Any bad config fails before any state is written.
7. It builds an immutable snapshot of nodes and edges and computes `workflowSnapshotHash` with SHA-256 over canonical JSON.
8. If an idempotency key is supplied, it computes `idempotencyHash` from workflow ID and input, then calls `replayIdempotent`, which returns an existing execution if the hash matches or throws a 409 conflict if the key was used with different input.
9. It generates `executionId` with `randomUUID()`.
10. It inserts `WorkflowExecution` with status `PENDING`, `activeLock: workflowId`, snapshot, input, and progress counters. Unique indexes prevent duplicate active runs of one workflow and duplicate tenant idempotency keys.
11. It initializes one `NodeExecution` per node with `PENDING` status; a unique index on `(tenantId, executionId, nodeId)` prevents duplicate node records.
12. It creates one `Saga` with status `RUNNING`.
13. It calls `engine.execute(context, execution, prepared, { driveRetries: autoDriveRetries })`.

### How the next task is selected

The engine starts at the trigger node found by type. It does not compute a topological sort. It follows outgoing edges:

- For trigger, task, or end: the current node's outgoing edges are checked. Non-end nodes must have exactly one outgoing edge. The target becomes the next node.
- For condition: `evaluateCondition` returns a boolean. The engine picks the outgoing edge whose `sourceHandle` equals `"true"` or `"false"`. Missing branch edge throws `INVALID_EXECUTION_PATH`.
- If the next node is missing, it throws `MISSING_DEPENDENCY`.
- If a node is reached twice, it throws `INVALID_EXECUTION_PATH`.

### How tasks are executed

`registry.executeNode(descriptor, context)` handles the four node types and four task actions:

| Node or action | Behavior | Output |
| --- | --- | --- |
| `trigger` | Returns immediately | `{ triggered: true }` |
| `end` | Returns immediately | `{ ended: true }` |
| `condition` | Evaluates safe expression | `{ branch: "true" or "false" }` |
| `http_request` | `performHttpRequest` with timeout, Idempotency-Key, SSRF check | `{ statusCode, durationMs, attempts }` |
| `transform_data` with script | Runs sandbox Worker Thread | `{ transformed: true, result, durationMs, note? }` |
| `transform_data` without script | No script; returns metadata | `{ transformed: true, note? }` |
| `delay` | Sleeps up to 5000 ms; checks execution deadline | `{ waitedMs }` |
| `send_email` | Simulation only; sends no email | `{ simulated: true, recipientCount: 1 }` |

### How results and completion are recorded

- Before a task side effect, the engine sets the node to `RUNNING`, records `startedAt`, and calls `sagaService.beginForwardStep`.
- On success it calls `sagaService.completeForwardStep`, marks the node `COMPLETED`, stores the output and `retryCount`, adds the node to the executed set, and publishes trace events.
- When no next node remains, it skips pending nodes with reason `branch_not_taken`, completes the Saga if still `RUNNING`, and transitions the execution to `COMPLETED` with progress and compensation status `NOT_REQUIRED`.

### Progress formula

`buildProgress` counts completed, skipped, and failed node records. `total = max(totalNodes, nodeRecords.length)`. `percent = round(100 * (completed + skipped + failed) / total)`. `retry.totalRetries` is the sum of `retryCount` over node records.

### Timeout

`deadlineAt = nowMs() + EXECUTION_TIMEOUT_MS` (default 30,000 ms). Before and after a node attempt, the engine checks the deadline and throws `EXECUTION_TIMEOUT`. `delay` also refuses a wait that would exceed the deadline. HTTP task timeout is also clamped to the remaining execution time.

## 4.5 Saga orchestration in the implemented system

### What the Saga is in this project

Every execution gets exactly one Saga record (`sagas` collection), linked by `tenantId` and `workflowExecutionId`. The Saga records task-node steps. Trigger, condition, and end nodes are executed but do not create Saga steps.

### How Saga instances are created

`startExecution` calls `sagaService.createSaga(context, { executionId, workflowId })`. The record has `status: RUNNING`, an empty `steps` array, and a zeroed `compensationSummary`.

### How Saga steps are recorded

Before a task runs, `beginForwardStep` appends a step with:

- `stepId` = node ID
- `action` = task action
- `status: RUNNING`
- `compensatable`: true only if the node has a valid compensation config
- `compensation.handler`: `http_request` or `noop`
- `compensation.status`: `PENDING` if compensatable, else `NOT_REQUIRED`
- `compensation.attempts: 0`, empty `attemptHistory`
- `forwardResult: null`, `retryCount: 0`

On success, `completeForwardStep` sets `status: COMPLETED`, stores `forwardResult` and `retryCount`.
On permanent failure, `failForwardStep` sets `status: FAILED` and `compensation.status: NOT_REQUIRED`.
On an uncertain retry claim, `markForwardStepUncertain` sets `status: UNCERTAIN`.

### How forward operations execute

The engine calls the task handler directly. HTTP tasks call the configured URL. Compensation is not run during retries. If a retry is valid, the execution goes to `WAITING`, the node goes to `RETRY_SCHEDULED`, and the Saga remains `RUNNING`.

### When compensation is triggered

In `handleFailure`:

1. Pending node records are marked `SKIPPED` with reason `upstream_failed`.
2. The engine loads the Saga and calls `getRequiredCompensationSteps(saga)`.
3. That function selects steps where `step.status === 'COMPLETED'`, `step.compensatable === true`, and `compensation.status` is `PENDING` or `FAILED`. It deliberately excludes `RUNNING` and `UNCERTAIN`, because those may already have an external effect.
4. If there is no Saga, the Saga is not `RUNNING`, or there are no required steps, the engine fails the Saga if needed and transitions the execution to `FAILED` with compensation status `NOT_REQUIRED`.
5. Otherwise it calls `sagaService.beginCompensation`, transitions the execution to `COMPENSATING`, then calls `sagaService.compensate`.

### Compensation ordering

`getRequiredCompensationSteps(refreshedSaga).reverse()` reverses the order of the Saga steps. Steps are added in forward execution order, so the compensation order is the reverse of the completion order for a linear path. The failed step itself is not compensated because its status is `FAILED`, not `COMPLETED`.

### How compensation executes

For each candidate step in reverse order:

1. The engine looks up the prepared descriptor and its compensation config.
2. If config is missing, it records an `INVALID_COMPENSATION_CONFIG` failure and continues to the next step.
3. It sets `compensation.status = RUNNING` and records `startedAt`.
4. It runs the handler up to `1 + maxRetries` times (handler default retries 0, capped at 2 for HTTP compensation). Backoff is `min(retryBackoffMs * 2^retryIndex, 5000)`.
5. Each attempt is appended to `attemptHistory` with status `SUCCEEDED` or `FAILED`, timestamps, duration, and sanitized error.
6. A failed step does not stop later compensation steps.
7. `COMPENSATION_STARTED`, `COMPENSATION_COMPLETED`, and `COMPENSATION_FAILED` trace events are published.

### Supported compensation handlers

| Handler | Config | Behavior |
| --- | --- | --- |
| `http_request` | `url`, `method`, `headers`, `body`, `timeoutMs`, `maxRetries` (max 2), `retryBackoffMs` | Sends a real HTTP request with `Idempotency-Key: <executionId>:<nodeId>:compensate`; no redirects; same SSRF protection |
| `noop` | Optional `reason` | Does nothing and succeeds |

Unknown handlers and extra keys are rejected when the workflow is prepared.

### How completion is decided

- If `summary.failedSteps.length === 0` and there are no uncertain steps: `completeCompensation` sets Saga to `COMPENSATED`; the execution transitions to `COMPENSATED`.
- Otherwise: `partialCompensation` sets Saga to `PARTIALLY_COMPENSATED`; the execution transitions to `FAILED`. The execution output stores the compensation summary.
- A forward run with no compensation needed ends with Saga `COMPLETED` and execution `COMPLETED`.
- A forward run with no compensatable completed steps ends with Saga `FAILED` and execution `FAILED`.

### Orchestration versus choreography

The project uses **orchestration only**. `saga.service.js` is the central coordinator. There are no Saga events sent to services and no service listens for Saga events. The only events are internal trace events and durable state records.

### What the Saga guarantees and what it does not

**Guarantees in the implementation:** forward steps are persisted before calls; compensation order is reverse; attempts are stored; unsafe uncertain states are not repeated automatically; the Saga state is queryable through the API.

**Not guaranteed:** ACID rollback, atomic commit across services, exactly-once compensation, success of compensation, or compensation of non-HTTP actions. `http_request`, `noop`, `transform_data`, `delay`, and `send_email` only become compensatable if the workflow author configures a compensation. The built-in `send_email` does not actually send mail, so its compensation is only what the author configures.

## 4.6 Workflow state management

### Execution states

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RUNNING: engine starts
    PENDING --> FAILED: bootstrap or immediate failure
    PENDING --> CANCELLED: cancel
    RUNNING --> WAITING: retry scheduled
    RUNNING --> COMPLETED: all nodes done
    RUNNING --> COMPENSATING: failure with compensatable steps
    RUNNING --> FAILED: failure without compensation
    RUNNING --> CANCELLED: not allowed by API while running
    WAITING --> RUNNING: retry claimed or resumed
    WAITING --> FAILED: cancel/recovery path
    WAITING --> CANCELLED: cancel
    COMPENSATING --> COMPENSATED: all compensations succeeded
    COMPENSATING --> FAILED: partial compensation or failure
    COMPENSATING --> CANCELLED: transition table allows it
    COMPLETED --> [*]
    FAILED --> [*]
    COMPENSATED --> [*]
    CANCELLED --> [*]
```

Note: `COMPENSATING -> CANCELLED` exists in the transition table, but there is no public API that cancels a running or compensating execution. `cancelExecution` accepts only `PENDING` or `WAITING`.

### Node states

`PENDING -> RUNNING -> COMPLETED | FAILED | UNCERTAIN`; retryable failure uses `RUNNING -> RETRY_SCHEDULED -> RUNNING`. Unreached nodes become `SKIPPED` with reason `branch_not_taken`, `upstream_failed`, `execution_interrupted`, or `execution_cancelled`.

### Saga states

`RUNNING -> COMPLETED | FAILED | COMPENSATING | CANCELLED`; `COMPENSATING -> COMPENSATED | PARTIALLY_COMPENSATED | FAILED | CANCELLED`. Terminal states have no outgoing transitions.

### Compensation step states

`NOT_REQUIRED`, `PENDING`, `RUNNING`, `COMPLETED`, `FAILED`, `UNCERTAIN`. `NOT_REQUIRED` means the step is not compensatable or its forward step failed. `UNCERTAIN` means the process stopped during the compensation attempt and the external result is unknown.

### State transition validation and persistence

`assertExecutionTransition` checks the transition table and throws `InvalidStateTransitionError`. `executionRepository.transition` reads the current execution, validates the move, then runs `findOneAndUpdate({ tenantId, executionId, status: current.status }, update)`. If another operation changed the status in between, the update does not match and the repository throws an invalid transition error. Terminal states unset `activeLock`, which releases the one-active-execution-per-workflow constraint. Each successful transition writes an `executionevents` record and publishes a trace event.

### Invalid transitions and concurrent updates

- An illegal transition returns 409 `INVALID_STATE_TRANSITION` through the error handler.
- Concurrent transitions cannot both succeed because the status filter is part of the atomic update.
- Concurrent executions of the same workflow are blocked by the unique partial index on `(tenantId, activeLock)` where `activeLock` exists.
- Concurrent draft saves are blocked by the `draftRevision` filter.

### State recovery

On startup, active executions are claimed and resolved as described in Section 3.12. Waiting executions with an active retry task are skipped by recovery because the retry scheduler owns them.

## 4.7 Distributed task execution

This section answers the question directly: **how are tasks dispatched and executed?**

1. **Dispatch:** There is no remote dispatch for new execution tasks. `executionService.startExecution` calls `engine.execute` in the same Node.js process. The engine calls `registry.executeNode` for each node in order.
2. **Workers:** There are no execution workers for new runs. The only worker role processes due retry records.
3. **Task ownership:** Retry tasks use an atomic claim. `retryRepository.claimDue` and `claimById` use `findOneAndUpdate` with conditions on status and due time, setting `status: CLAIMED`, `claimId`, `claimedAt`, and `claimExpiresAt`. Only one worker can obtain a claim.
4. **Result return:** A retry result is written to the node execution, Saga, and execution records in MongoDB. The response is only returned to the original HTTP caller if the retry is driven inline (`EXECUTION_AUTO_DRIVE_RETRIES=true`). With the scheduler, the original request may already have returned `WAITING`.
5. **Worker failure:** An expired claim is found by `findExpiredClaims` and passed to `engine.failExpiredRetryClaim`. The attempt is marked `UNCERTAIN`, the node and Saga step become uncertain, a DLQ record is created, and compensation runs if applicable. The external call is not repeated automatically.
6. **Duplicate messages:** There is no message broker. Duplicate HTTP requests are handled by execution idempotency keys; duplicate retry claims are prevented by atomic claims; duplicate external effects are only reduced if the external service honours `Idempotency-Key`.
7. **Horizontal scaling:** Multiple worker processes can run safely for retries because claims are atomic. The API role is designed for one replica because recovery ownership, rate limits, WebSocket tickets, and trace routing are in-process.

**Execution model classification.**

| Model | Implemented? | Evidence |
| --- | --- | --- |
| Single-process synchronous execution | Yes, for new runs | `execution.engine.js` called inside the `POST /executions` request |
| Multi-threaded execution inside a process | Worker Threads are used only for sandbox scripts and HTTP concurrency at the event-loop level | `sandbox.manager.js` |
| Multi-process execution | Yes, for retry/DLQ scheduling only | `PROCESS_ROLE=worker`, `retry.scheduler.js` |
| Distributed service execution | Partly: API calls external HTTP services; API and worker are separate processes | `http-task.js`, `server.js` |
| Distributed execution across multiple machines for workflow steps | No | Steps are not dispatched to execution workers |

## 4.8 Retry and failure handling

### Retry policy fields

`parseRetryPolicy` in `retry.policy.js` validates a policy attached to an `http_request` task. Hard bounds are:

| Field | Bound | Default |
| --- | --- | --- |
| `maxAttempts` | 1 to 10 | `maxRetries + 1`, default 1 |
| `initialDelayMs` | 0 to 5000 | 50 ms legacy or 50 |
| `maxDelayMs` | 0 to 30,000; at least initial delay | min(30,000, max(initial, 5000)) |
| `backoffMultiplier` | 1 to 4 | 2 |
| `jitterRatio` | 0 to 1 | 0.2 |
| `maxTotalRetryDurationMs` | 0 to 60,000 | 30,000 |
| `retryableStatusCodes` | Up to 20 codes in 400-599 | 408, 425, 429, 500, 502, 503, 504 |
| `retryableNetworkErrorCategories` | Reset, timeout, DNS, unreachable | All four |
| `nonRetryableCategories` | Known categories | Permanent client, invalid config, auth, sandbox, compensation |

Legacy `maxRetries` (0-3) and `retryBackoffMs` map into the same policy.

### Failure classification

`classifyFailure(error, policy)` assigns one of: `TRANSIENT_NETWORK`, `CONNECTION_TIMEOUT`, `RATE_LIMITED`, `RETRYABLE_HTTP_STATUS`, `PERMANENT_CLIENT_ERROR`, `INVALID_TASK_CONFIG`, `AUTH_FAILURE`, `SANDBOX_FAILURE`, `COMPENSATION_FAILURE`, `UNKNOWN`. Only the first four categories can be retryable. 401/403 are auth failures and not retried. Other 4xx are permanent client errors. Unknown errors are not retried.

### Retry flow

1. A task attempt fails and the failure is classified.
2. The engine computes `delayMs` only if `classification.retryable && policy.maxAttempts > attemptNumber` and the policy budget allows.
3. It creates or updates a `RetryTask` with attempt number, `nextAttemptAt`, policy snapshot, failure category, error, and attempt history.
4. The node becomes `RETRY_SCHEDULED`, the execution becomes `WAITING` (`RUNNING -> WAITING`).
5. If `driveRetries` is true (default `EXECUTION_AUTO_DRIVE_RETRIES=true`), the engine sleeps the delay, claims the retry by ID, transitions back to `RUNNING`, and runs the attempt again in the same HTTP request.
6. If `driveRetries` is false, the engine returns the `WAITING` execution. The scheduler later polls, claims due records, and calls `engine.resumeRetry`. `resumeRetry` transitions `WAITING -> RUNNING`, reloads completed nodes, and continues from the retry node with `driveRetries: false`, so a second failure persists another retry instead of looping inline.
7. On success, `recordCompletedAttempt` marks the retry completed and the engine continues to the next node.
8. On exhaustion or a non-retryable failure, the engine records the final attempt, creates a `DeadLetterRecord`, marks the node failed, marks the Saga step failed, records `RETRY_EXHAUSTED` and `DLQ_ITEM_CREATED` trace events, and calls `handleFailure`.

### Timeouts

- Execution deadline: `EXECUTION_TIMEOUT_MS` (default 30 s, max 300 s).
- HTTP task timeout: task `timeoutMs` (100-30,000 ms, default 5,000 ms), clamped to remaining execution time; `AbortController` aborts the fetch.
- `delay` task: 0-5,000 ms.
- Sandbox: script time, startup, shutdown, memory, input/output size, and concurrency limits.
- Wait for a retry backoff includes `Retry-After` from a 429/503 response, clamped to 24 hours, then clamped to `maxDelayMs`.

### Dead-letter queue

A DLQ record is created for permanent failures, exhausted retries, expired retry claims, and sandbox concurrency overload. Records have `status: OPEN`, `REPLAYING`, or `RESOLVED`. Operators can list, inspect attempts, replay, or resolve.

Replay rules in `replayDeadLetter`:

1. A record resolved as a replay returns the existing replay execution idempotently.
2. Only an `OPEN` record can be replayed.
3. An `UNKNOWN` category or `EXTERNAL_OUTCOME_UNKNOWN` error requires `confirmUncertain: true`.
4. The original execution must be terminal `FAILED` or `COMPENSATED`.
5. The tenant must be active and the workflow must exist.
6. The saved draft is validated again; the original snapshot structure and node configs are validated again.
7. The new execution uses the original snapshot, `replayOfExecutionId`, idempotency key `dlq:<dlqId>`, and the normal engine and Saga. HTTP task idempotency keys use the original execution scope, so an external service that honours `Idempotency-Key` can reject a repeated effect.
8. A repeated replay is idempotent and returns 200 with `Idempotency-Replayed: true`.

Manual resolution marks an `OPEN` record `RESOLVED` with a note and actor key ID. A manually resolved record cannot be replayed.

### Compensation failure

Compensation attempts are retried up to the handler's `maxRetries`. If all attempts fail, the step compensation is `FAILED`, later compensations still run, and the Saga ends `PARTIALLY_COMPENSATED` with the execution `FAILED`. An operator can inspect the Saga and repair the external state. There is no public "retry compensation" endpoint; recovery can resume only on startup and only for `PENDING` or `FAILED` compensation states.

## 4.9 Idempotency and duplicate execution prevention

### What is implemented

| Mechanism | Where | What it prevents |
| --- | --- | --- |
| Execution idempotency key | `execution.schema.js`, `execution.service.js`, unique partial index on `(tenantId, idempotencyKey)` | Same key and same workflow/input returns the existing execution (200, `Idempotency-Replayed: true`); same key with different input returns 409 |
| Active execution lock | `activeLock: workflowId` with unique partial index on `(tenantId, activeLock)` | Two active executions of one workflow in one tenant; second returns 409 `ACTIVE_EXECUTION_EXISTS` |
| HTTP `Idempotency-Key` header | `http-task.js`; default `<idempotencyScope>:<nodeId>` | Duplicate external effect if the external service deduplicates |
| Retry claim ID and status filter | `retry.repository.js` | Two retry workers executing the same due retry |
| Recovery claim ID and expiry | `execution.repository.js` | Two recovery processes claiming one active execution |
| DLQ replay key `dlq:<dlqId>` | `execution.service.js` | Duplicate replay executions for the same DLQ record |
| DLQ `claimReplay` | `dead-letter.repository.js` | Concurrent replay attempts |
| Unique indexes for workers and retries | `execution.model.js`, `reliability.model.js` | Duplicate worker/execution/retry records |
| API key rotation creates replacement before revoking old | `api-key.service.js` | Losing access if creation fails |
| API key revoke repeat | `api-key.repository.js` | Changing the first revocation time |

### What is not guaranteed

- **External exactly-once side effects.** If an HTTP request is sent, the external service applies it, and the response is lost, the engine may retry. A service that ignores `Idempotency-Key` can apply the effect twice.
- **Exactly-once compensation.** The same reasoning applies to compensation HTTP calls.
- **Atomic multi-document state.** An execution can have a node updated and a Saga update fail if MongoDB fails between writes. Recovery tries to reconcile from persisted records, but the system does not use multi-document transactions.
- **Duplicate task execution after a crash.** An interrupted forward run is not resumed; uncertain retry attempts are not repeated automatically.

## 4.10 Final result generation

### Successful result

The execution has `status: COMPLETED`, `completedAt`, `progress` with total/completed/skipped/failed counts and percent, `retry.totalRetries`, and `output` containing `completedNodes`, `skippedNodes`, and compensation status `NOT_REQUIRED`. The Saga has `status: COMPLETED` and all forward steps with their `forwardResult`, `retryCount`, and timestamps.

### Failed result without compensation

The execution has `status: FAILED`, `error: { code, message, nodeId }`, and `output.compensation.status: NOT_REQUIRED`. The Saga is `FAILED` with `failureReason`. Node records show the failed node and skipped pending nodes. A DLQ record exists for the failed node (for task failures) or the execution error is recorded for non-task nodes.

### Compensated result

The execution has `status: COMPENSATED` and `output.compensation` with completed step IDs, failed steps, and status. The Saga is `COMPENSATED` with `completedAt` and a summary.

### Partially compensated result

The execution has `status: FAILED` and `output.compensation` with completed, failed, and possibly uncertain steps. The Saga is `PARTIALLY_COMPENSATED`. The DLQ holds the original failed task or uncertain retry.

### Task execution history

`GET /api/v1/executions/:executionId/nodes` returns every node record: type, action, label, status, output, error, retry count, skip reason, start and end times. `GET .../history` returns the state transition events. `GET .../saga` returns the Saga with steps, compensation attempts, and summary.

### Duration and reporting

Duration can be computed from `completedAt - startedAt` on executions and nodes. The retained time is in MongoDB until the database is cleared. The admin dashboard computes execution average, median, p95, and max latency over a UTC date range.

## 4.11 Complete end-to-end flowchart

```mermaid
flowchart TD
    A["Start: npm start or Render service starts"] --> B["Validate environment (Zod)"]
    B -->|"invalid"| BX["Exit code 1, safe error log"]
    B -->|"valid"| C["Connect MongoDB, create indexes"]
    C -->|"failed"| CX["Exit code 1"]
    C -->|"ok"| D["Detect PROCESS_ROLE"]
    D -->|"all / api"| E["Startup recovery of active executions"]
    E --> F["Start Express API + WebSocket gateway"]
    F --> G["Serve built React app"]
    D -->|"worker"| H["Start worker health server + retry scheduler"]
    G --> I["User opens browser, sets API key in memory"]
    I --> J["API request: Authorization Bearer key"]
    J --> K{"Key valid and tenant active?"}
    K -->|"no"| KX["401 generic failure"]
    K -->|"yes"| L["Create verified tenant context"]
    L --> M{"X-Tenant-Id / body / query tenantId conflict?"}
    M -->|"yes"| MX["403 TenantIsolationError"]
    M -->|"no"| N{"Required scope or permission?"}
    N -->|"no"| NX["403 Forbidden"]
    N -->|"yes"| O["Route to workflow, execution, DLQ or admin"]
    O --> P["Create or edit workflow in visual editor"]
    P --> Q["Save draft: validate graph + cycle check + revision check"]
    Q -->|"invalid"| QX["422 validation issues shown in panel"]
    Q -->|"valid"| R["Workflow draft stored in MongoDB"]
    R --> S["User clicks Start run: POST /api/v1/executions"]
    S --> T{"Draft valid and executable?"}
    T -->|"no"| TX["422 validation error"]
    T -->|"yes"| U{"Idempotency key matches existing?"}
    U -->|"same request"| UX["200 return existing execution"]
    U -->|"different input"| UC["409 conflict"]
    U -->|"new"| V["Create execution PENDING + snapshot + node records + Saga"]
    V --> W["Engine starts: execution RUNNING at trigger"]
    W --> X["Execute next node"]
    X --> Y{"Node succeeded?"}
    Y -->|"yes"| Z["Mark node/Saga step COMPLETED; publish trace"]
    Z --> AA{"Next node exists?"}
    AA -->|"yes"| X
    AA -->|"no"| AB["Saga COMPLETED; execution COMPLETED"]
    Y -->|"no, non-task failure"| AC["Record node failed + DLQ"]
    Y -->|"no, task failure"| AD["Classify failure"]
    AD --> AE{"Retry allowed and attempts left?"}
    AE -->|"yes"| AF["Persist RetryTask; execution WAITING; node RETRY_SCHEDULED"]
    AF --> AG{"Auto-drive retries inline?"}
    AG -->|"yes"| AH["Sleep backoff, claim retry by ID, execution RUNNING, retry node"]
    AH --> X
    AG -->|"no"| AI["Scheduler later claims due retry and resumes node"]
    AI --> X
    AE -->|"no, exhausted or permanent"| AJ["Create DLQ record; node FAILED; Saga step FAILED"]
    AC --> AK["handleFailure: skip pending nodes"]
    AJ --> AK
    AK --> AL{"Completed compensatable steps?"}
    AL -->|"no"| AM["Saga FAILED; execution FAILED"]
    AL -->|"yes"| AN["Saga COMPENSATING; execution COMPENSATING"]
    AN --> AO["Compensate in reverse order (PENDING/FAILED only)"]
    AO --> AP{"All compensations succeeded and none uncertain?"}
    AP -->|"yes"| AQ["Saga COMPENSATED; execution COMPENSATED"]
    AP -->|"no"| AR["Saga PARTIALLY_COMPENSATED; execution FAILED"]
    AB --> AS["Persist final state; write execution event; trace event"]
    AM --> AS
    AQ --> AS
    AR --> AS
    AS --> AT["API returns execution JSON to caller"]
    AT --> AU["Frontend updates trace panel / admin dashboard from REST + WebSocket"]
    AU --> AV["End: final status, node history, Saga history, DLQ"]
```

---

# 5. Every Application Page and UI Component

The frontend has **three pages** and shared panels. There is no login page, no tenant management page, no user profile page, no analytics page other than the admin dashboard, and no separate workflow list page. Workflows are opened by URL or created in the editor.

| Route | Page component | Purpose |
| --- | --- | --- |
| `/` | `frontend/src/pages/HomePage.jsx` | Landing page and navigation |
| `/workflows/editor` | `WorkflowEditorPage.jsx` | Create a new workflow |
| `/workflows/:workflowId/edit` | `WorkflowEditorPage.jsx` | Open an existing workflow |
| `/admin`, `/admin/dashboard` | `AdminDashboardPage.jsx` | Administration analytics |
| Any other path | `HomePage.jsx` | Fallback |

All API calls need an API key. The browser has no stored session. If the page is refreshed, the user must enter the key again.

---

## 5.1 Home page

**Source:** `frontend/src/pages/HomePage.jsx`, styled by `frontend/src/styles/global.css`.

| Element | Location | Purpose | Behavior and data |
| --- | --- | --- | --- |
| Brand "W" and "Workflow Engine" | Header left | Identity and home link | Anchor to `/` |
| Phase pill "Week 4 dashboard added" | Header right | Shows project stage | Static text with indicator dot |
| Eyebrow text | Hero | Names the project | Static |
| Heading "Orchestration, built in clear layers." | Hero | Presentation headline | Static |
| Hero copy | Hero | Summarizes delivered features | Static |
| "Open workflow editor" link | Hero meta | Navigate to editor | React Router link to `/workflows/editor` |
| "Open admin dashboard" link | Hero meta | Navigate to dashboard | React Router link to `/admin` |
| Three scope cards | "Foundation scope" section | Summarize Week 1 deliverables: Tenant isolation, Visual workflow canvas, Secure tenant API | Static data array in the file |
| Technology stack strip | Stack section | Shows Client, API, Data, Canvas technologies | Static data |
| Footer | Bottom | Version and stage text | Static |

**Error and empty states.** None needed; the page is static. It has no backend API call.

---

## 5.2 Workflow editor page

**Source:** `frontend/src/pages/WorkflowEditorPage.jsx`.

### Layout and page-level behavior

| Area | Component | Purpose |
| --- | --- | --- |
| Top bar | `EditorToolbar.jsx` | Workflow metadata, validation, saving, tools, API key control |
| Left sidebar | `NodePalette.jsx` | Add nodes, see limits |
| Center | `WorkflowCanvas.jsx` + `ValidationPanel.jsx` | Graph editor and validation feedback |
| Right sidebar | `ConfigPanel.jsx`, `ExecutionTracePanel.jsx`, `DeadLetterPanel.jsx` | Node settings, live execution, failed tasks |

**Page-level effects:**

- If the URL has `workflowId`, `workflowApi.getWorkflow` loads the saved draft. Failure shows "Could not load workflow: ..." in the toolbar notice.
- If there are unsaved changes (`isDirty`), a `beforeunload` listener warns before leaving.
- Keyboard shortcuts: Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo, Ctrl+S save, Ctrl+Enter validate, Delete/Backspace delete selection after confirmation, Esc clear selection. Shortcuts are ignored while typing in an input, textarea, select, or contenteditable element.
- A loading overlay "Loading workflow..." appears while fetching.
- While `isLoading` is true, editing and saving controls are disabled.

### Editor toolbar

**Source:** `frontend/src/features/workflows/canvas/EditorToolbar.jsx`.

| Visible element | Purpose | Interaction and backend connection |
| --- | --- | --- |
| "Workflow Engine" brand link | Return home | Confirms if there are unsaved changes |
| Name input (new draft only) | Workflow name | Updates store; max 120 chars |
| Slug input (new draft only) | Workflow slug | Placeholder `order-approval`; max 80 chars; sent in `POST /workflows` |
| Workflow name and slug text (saved workflow) | Identity | Read-only display |
| Status text "Draft - revision N - Saved/Unsaved changes" | Draft state | Derived from store |
| "Reload latest" | Appears only after a 409 conflict | Confirms, then `reloadWorkflow()` fetches the server draft |
| "Validate Workflow" | Validate current graph | Runs client validation; updates ValidationPanel |
| "Save Draft" | Save to backend | New: `POST /workflows`; existing: `PUT /workflows/:id/draft` with `draftRevision`; shows saving state |
| "Undo" / "Redo" | History navigation | Uses store history; disabled when empty |
| "Delete selected" | Delete selected node or edge | Confirm dialog, then store deletion |
| "Auto layout" | Lay out nodes left to right | Updates positions; undoable |
| "Export JSON" | Download current workflow | Builds safe export object and downloads `<slug>.workflow.json` |
| "Import JSON" | Load a workflow file | Opens hidden file input; parses and validates file; asks before replacing existing graph |
| Toolbar notice | Success or error message | Dismiss button; role alert |
| Shortcut help line | Keyboard reminder | Static |
| API key control | Set or clear the API key in memory | See below |

**Backend endpoints used:** `POST /api/v1/workflows`, `PUT /api/v1/workflows/:workflowId/draft`, `GET /api/v1/workflows/:workflowId`.

**Error handling:** Validation errors show field/graph issues. A 409 on save marks `isConflict` and reveals "Reload latest". Network errors use `getApiErrorMessage`.

### API key control

**Source:** `frontend/src/features/workflows/canvas/ApiKeyControl.jsx`.

| Element | Purpose | Behavior |
| --- | --- | --- |
| Badge "API key set (memory only)" or "No API key" | Connection state | Updates on set or clear |
| "Set API key" / "Change key" / "Close key panel" button | Toggle key form | Expands or collapses form |
| Password input with placeholder `wfk_...` | Enter key | `autoComplete="off"`, max 512 characters |
| "Use key" button | Store key | Calls `setApiKey`; displays success message |
| "Clear key" button | Remove key | Calls `setApiKey(null)` |

The key is stored in a variable inside `apiClient.js`. It is not written to storage. All later Axios requests get `Authorization: Bearer <key>`.

### Node palette

**Source:** `frontend/src/features/workflows/canvas/NodePalette.jsx`.

| Element | Purpose | Behavior |
| --- | --- | --- |
| Heading "Available nodes" | Instruction | Static |
| Four palette cards: Trigger, Task, Condition, End | Add nodes | Drag onto canvas or click to add at a simple grid position |
| Node counter with progress bar | Show `nodes.length / 100` | Disabled when limit reached |
| Edge counter with progress bar | Show `edges.length / 250` | Visual only |
| Branch color legend | Explain true (green) and false (red) branches | Static |

### Workflow canvas and nodes

**Source:** `WorkflowCanvas.jsx`, `nodes/TriggerNode.jsx`, `TaskNode.jsx`, `ConditionNode.jsx`, `EndNode.jsx`, `NodeShell.jsx`, `edges/WorkflowEdge.jsx`.

- The canvas is a React Flow (`@xyflow/react`) controlled component using nodes and edges from the Zustand store.
- On connect, the store rejects duplicate edges, self-loops, cycles, and invalid branch connections.
- Trigger has no input handle. End has no output handle. Condition has two output handles labeled true and false. Task has input and output handles.
- Selecting a node or edge opens it in the config panel.
- Dragging and changes are recorded in undo history by `beginHistorySnapshot` and store handlers.
- The canvas viewport is stored in the draft as `{ x, y, zoom }`.

### Config panel

**Source:** `ConfigPanel.jsx`.

**Empty state:** When nothing is selected, shows "Select a node" with tips about node handles, deleting, and undo/redo.

**Node selected:**

| Node type | Fields | Validation hint |
| --- | --- | --- |
| All types | Label (max 80 characters) | Shown with errors from `validateNodeData` |
| Trigger | Trigger event dropdown (`manual`, `webhook`, `schedule`), Configuration textarea | Config is plain text, max length from graph limits |
| Task | Action dropdown (`http_request`, `transform_data`, `transform_script`, `delay`, `send_email`), Configuration textarea | Errors from validation |
| Condition | Expression textarea, e.g. `order.total > 100`, branch handle legend | Required |
| End | Summary textarea | Optional |

The panel shows issues that involve the selected node and a "Delete node" button with confirmation. For a selected edge, it shows From, To, Branch (True green, False red, or Default), "Delete edge", and "Clear selection".

**Important implementation detail:** the ConfigPanel exposes a **plain text Configuration textarea** (`data.config` string). The execution engine expects structured task config for `http_request` (URL, method, headers, body, timeout, retry policy, compensation) and for scripts. The frontend `graphValidation.js` validates task config as text with a length limit. Therefore, HTTP task configuration and compensation handlers are primarily authored through the REST API or imported JSON in this implementation; the editor UI does not render dedicated fields for URL, retry policy, or compensation. This is an important limitation to state honestly in a demonstration.

### Validation panel

**Source:** `ValidationPanel.jsx`.

| State | Display |
| --- | --- |
| Idle | "Not validated yet. Select Validate Workflow to check the graph." |
| Valid | "Workflow draft is valid and ready to save." |
| Invalid | "N issue(s) found. Fix them before saving." |

Each issue shows a short label (for example Loop, Configuration, Branch handle, Trigger count), the message, and clickable node IDs that select the node. After a valid draft, the panel shows structure readiness. It states that publishing is not implemented and drafts remain editable. Structure issues are advisory for saving but block execution.

### Execution trace panel

**Source:** `ExecutionTracePanel.jsx`, `traceStore.js`, `traceState.js`, `services/traceSocket.js`.

| Element | Purpose | Data source and behavior |
| --- | --- | --- |
| Heading "Execution trace" | Section identity | Static |
| Connection badge | Show trace socket state: Not connected, Connecting, Connected, Reconnecting, Disconnected | From WebSocket client |
| Hint when no saved workflow | "Save the draft first to start an execution and see live tracing." | Store |
| "Start run" | Start execution of the saved draft | `POST /executions` with `{ workflowId }`; may also need `executions:write` scope |
| "Refresh list" | Reload recent executions | `GET /executions?workflowId=...` |
| "Stop tracing" | Unsubscribe and close socket | Visible when an execution is selected |
| Notice banner | Error or status message | Dismiss button |
| Recent executions list | Select an execution to trace | Shows short execution ID and status badge; empty state "No executions for this workflow yet." |
| Selected execution header | Short ID and status | From execution data |
| Progress bar and counts | Percent, completed, failed, skipped, total | From execution/trace progress |
| Errors | Active execution error, subscription error, connection error | Sanitized display |
| Saga compensation block | Status and completed/required counts; per-step status list | Shown when compensation data exists |
| Retry status | Node, attempt/max attempt, status, failure category | From retry trace events |
| Dead-letter status | Node, status, failure category | From DLQ trace events |
| Canvas node states | List of node IDs and statuses | From node trace data |
| Recent trace events | Last 8 events in reverse order with type, node, time | From WebSocket events |
| Reconnect note | "Connection lost. Reconnecting with a new ticket. Durable history will reload after reconnect." | When reconnecting |
| Reconciled note | "Durable history checked at HH:MM:SS" | After REST reconciliation |
| Empty selected state | "Select an execution or start a run to watch node states live..." | When no execution selected |

**How "Start run" flows through the system.** Clicking calls `traceStore.startExecution(workflowId)`, which calls `executionApi.startExecution`. The backend runs the workflow synchronously by default. The response contains the final execution. The store selects the execution, loads nodes and Saga from REST, requests a trace ticket, and connects the WebSocket. If the run already finished, the durable REST data is still shown. Because forward runs are synchronous, live events may arrive after the run completed, or the client may see only the reconciled final state.

### Dead-letter panel

**Source:** `DeadLetterPanel.jsx`.

| Element | Purpose | Behavior |
| --- | --- | --- |
| Heading "Failed tasks" | Section identity | Static |
| "Refresh" / "Loading..." | Reload DLQ list | `GET /dlq?limit=20&sort=-createdAt` |
| Notice line | Success or error message | From API responses |
| Empty state | "No dead-letter records are visible for this API key. DLQ access needs dlq:read or dlq:write scope." | Shown when list is empty |
| Each DLQ card | Node ID, status badge, failure category, attempt count, creation time, error code and message | From list |
| "Attempts" | Expand attempt history | `GET /dlq/:dlqId/attempts` |
| "Replay" (OPEN only) | Create a new execution from the old snapshot | `POST /dlq/:dlqId/replay`; sends `{ confirmUncertain: true }` when category is `UNKNOWN`; on success shows replay execution status |
| "Mark resolved" (OPEN only) | Close without replay | `POST /dlq/:dlqId/resolve` with note "Marked resolved from editor." |
| Attempt list | Attempt number, status, failure category, error code | Expanded inline |

**Error handling:** Every action catches API errors and shows `getApiErrorMessage`. Busy state disables the relevant buttons.

---

## 5.3 Admin dashboard page

**Source:** `frontend/src/features/admin/AdminDashboardPage.jsx`, `dashboardState.js`, `services/adminApi.js`.

### Access model

The page requires an API key with role `tenant_admin` or `platform_admin`. A `tenant_user` key can open the page but receives the restricted view. Roles are assigned only by the internal provisioning script. The page reads `/admin/me` first to learn role, permissions, tenant, and allowed views.

### Header and key bar

| Element | Purpose |
| --- | --- |
| Brand and nav links: Home, Workflow editor, Admin dashboard | Navigation |
| API key badge | Shows connected or not |
| Administrator API key password input and "Use key" | Set key in memory |
| Key message and hint | Success/error and reminder that key is memory-only |

### View states

| State | Display |
| --- | --- |
| Key prompt | "Connect an administrator API key" |
| Loading | "Loading dashboard" |
| Context error | "Could not load administrator access" with Try again |
| Forbidden | "Dashboard access is restricted" with role explanation |
| Data error | "Could not load dashboard analytics" with error and Try again |
| Empty | Empty banner when the selected range has no data |
| Ready | Controls and dashboard sections |

### Dashboard controls

| Control | Options | Behavior |
| --- | --- | --- |
| Date range (UTC) | Last 24 hours (hourly buckets), Last 7 days (daily), Last 31 days (daily) | Changes query from/to and bucket; resets pagination |
| View switch | "Platform" and/or "This tenant" | Platform only for `platform_admin`; tenant view for tenant and platform admins |
| Range text | From and to timestamps, bucket type | From API response |
| Updated time | Last response time | From API response |
| "Refresh" | Reload current view | Refetches |

### Tenant quota and usage section

- For a tenant view: a card for the current tenant with quota bars and current counts.
- For a platform view: a table of all tenants with columns Tenant, Status, Workflows, Executions today, Active now, Retry attempts today, Open DLQ items, and prev/next pagination.
- The note states clearly: "Quotas are displayed, not enforced."

### Execution summary cards

| Card | Meaning |
| --- | --- |
| Tenants (platform) or Workflows (tenant) | Total tenants or total workflows |
| Executions in range | Executions created in selected UTC range |
| Active now | Executions with active statuses |
| Completed in range | Completed executions in range |
| Failed in range | Failed or compensated failures counted by the aggregate definition |
| Retry attempts | Retry attempts in range |
| Retry exhausted | Retry tasks exhausted in range |
| Open DLQ items | Current open DLQ count |
| Compensation failures | Failed compensation attempts in range |

### Failure heatmap and breakdowns

| Element | Meaning |
| --- | --- |
| Failure heatmap grid | UTC time buckets colored from None to Highest by bucket intensity |
| Legend | None, Low, Medium, High, Highest |
| DLQ failure categories | Horizontal bars with category and count |
| Execution error codes | List of error code and count |
| Workflow failures | Table of workflow name/ID and failed execution count |
| Node failures | Table of node, action, and failure count |
| Empty state | "No failures were recorded in this date range." |

### Latency section

- **Execution duration:** completedAt minus startedAt for executions created in range. Shows Average, Median, and Samples.
- **Node execution duration:** NodeExecution completedAt minus startedAt.
- **Retry delay:** Actual wait between consecutive persisted retry attempts.
- **Scheduler waiting:** RetryTask nextAttemptAt minus lastAttemptAt, average delay, pending retries.
- **SVG chart:** Average and p95 duration lines over UTC buckets with point tooltips.
- **Metric definitions:** Expandable details that list the exact source of each metric. Worker utilization is reported as "Not available" because there is no separate execution worker pool.

### Recent failures and DLQ tables

| Section | Columns | Behavior |
| --- | --- | --- |
| Failed executions | Created (UTC), Tenant (platform only), Execution, Status, Error code, Safe error message | For tenant view, paginated with Previous/Next; limit default 5 |
| Recent DLQ items | Created (UTC), Tenant (platform only), Node, Category, Status, Attempts, Safe error summary | From overview response |

Error summaries are sanitized and truncated. Secrets are redacted with `redactSensitiveText` on the server.

---

## 5.4 Complete UI interaction flow

```mermaid
flowchart LR
    A["User opens app"] --> B["Set API key in memory"]
    B --> C["Open workflow editor"]
    C --> D["Create or load draft"]
    D --> E["Add and connect nodes"]
    E --> F["Configure selected node"]
    F --> G["Validate Workflow"]
    G --> H{"Valid?"}
    H -->|"no"| I["Fix issues listed in ValidationPanel"]
    I --> G
    H -->|"yes"| J["Save Draft"]
    J --> K{"Save result?"}
    K -->|"409 conflict"| L["Reload latest"]
    K -->|"success"| M["Click Start run"]
    M --> N["POST /executions"]
    N --> O["Engine runs; persists execution, nodes, Saga"]
    O --> P["Frontend loads execution, nodes, Saga"]
    P --> Q["Request trace ticket, open WebSocket"]
    Q --> R["Trace panel shows status, progress, Saga, retry, DLQ, events"]
    O --> S["If failure, DLQ panel lists failed task"]
    S --> T["Inspect attempts; Replay or Mark resolved"]
    B --> U["Open admin dashboard"]
    U --> V["/admin/me resolves role and permissions"]
    V --> W["Overview, failures, heatmap, latency, quota tables"]
```

### UI limitations to state in a viva

1. No visual browser review was recorded in the final development phase; the UI passed build and pure state tests.
2. The editor's task Configuration field is a plain text area, not a structured form for HTTP settings, retry policies, or compensation handlers.
3. There is no workflow list page; a saved workflow is opened through `/workflows/:id/edit`.
4. The editor has a Trace Panel but no full execution history table; history is available through the API.
5. The admin dashboard keeps the key only in memory and has no logout button other than refreshing or clearing storage; the key disappears on refresh.
6. There is no human login, signup, or tenant self-service.

---

# 6. Every Technology, Framework, Library and Tool

This chapter lists only technologies that exist in the repository. Versions come from `package.json` and `backend/package.json` and `frontend/package.json`. The environment used to run the tests for this book was Node.js v24.22.1 and npm 11.19.1.

## 6.1 Programming languages

| Language | Where it is used | Evidence |
| --- | --- | --- |
| JavaScript (ES modules) | Backend source, scripts, tests, load-test harness helpers | `"type": "module"` in both package files; `.js` and `.mjs` files |
| JavaScript with JSX | React frontend components | `.jsx` files under `frontend/src` |
| JSON | API bodies, workflow export/import, OpenAPI, load-test reports, package files | Multiple files |
| YAML | GitHub Actions, Kubernetes manifests, Render Blueprint, docker-compose | `.github/workflows/ci.yml`, `deploy/k8s/*.yaml`, `render.yaml`, `docker-compose.yml` |
| Markdown | Project documentation | `README.md`, `docs/*.md` |
| CSS | Frontend styling | `frontend/src/styles/*.css` |
| HTML | Vite entry page | `frontend/index.html` |
| SQL | Not used | MongoDB is a document database; no SQL files exist |
| Python | Not used in the project | It is used only by this book's build process, not by the application |
| Java, Go, TypeScript | Not used | No such source files exist |

## 6.2 Backend technologies

### Node.js

- **Full name:** Node.js
- **Category:** JavaScript runtime
- **What it is:** A runtime that runs JavaScript outside the browser using the V8 engine and an event loop.
- **Why selected:** The project was built as a JavaScript full-stack application. Node 22+ provides built-in `fetch`, `node:test`, `crypto`, `worker_threads`, and `vm`.
- **Problem it solves:** One language and package manager for frontend and backend.
- **Where used:** Every backend file; engines field requires `>=22.12.0`.
- **Internal working:** Single-threaded event loop for JavaScript, with a thread pool for some I/O and worker threads for CPU isolation.
- **Interaction:** Runs Express, Mongoose, Pino, `ws`, and tests.
- **If removed:** The backend cannot run.
- **Alternatives:** Deno, Bun, Java/Spring, Python/FastAPI.
- **Example from our project:** `server.js` creates the HTTP server and starts the retry scheduler with `setInterval`.

### Express 5

- **Full name:** Express.js version 5
- **Category:** Web framework
- **What it is:** A minimal HTTP routing and middleware framework for Node.js.
- **Why selected:** Simple middleware chain, familiar routing, async error handling in version 5.
- **Problem it solves:** HTTP routing, middleware, JSON parsing, error handling.
- **Where used:** `backend/src/app.js`, `backend/src/modules/**/*.routes.js`.
- **Internal working:** A router stack matches method and path; middleware functions call `next()`; four-argument functions are error handlers.
- **Interaction:** Receives requests from Helmet, CORS, JSON parser, rate limiters, auth middleware, and routers; uses typed errors from `shared/errors/index.js`.
- **If removed:** No REST API.
- **Alternatives:** Fastify, Koa, Hono.
- **Example:** `app.use('/api/v1/executions', ...protectedMiddleware, createExecutionRouter(...))` in `app.js`.

### Mongoose 9 and MongoDB

- **Full name:** Mongoose object data modelling library for MongoDB
- **Category:** Database driver and ODM
- **What it is:** Defines schemas, models, validation, indexes, and queries over MongoDB.
- **Why selected:** Schema validation, index creation, clear model definitions, a single connection factory.
- **Problem it solves:** Structured documents and safe query construction.
- **Where used:** `backend/src/db/connection.js`, `models.js`, and every `*.model.js`.
- **Internal working:** Creates a connection; compiles schemas into models; `model.init()` builds indexes; queries translate to MongoDB operations.
- **Interaction:** Model files imported by `db/models.js`; repositories call model methods.
- **If removed:** No persistence.
- **Alternatives:** Native MongoDB driver, Prisma with MongoDB, PostgreSQL with an ORM.
- **Example:** `WorkflowExecution.findOneAndUpdate({ tenantId, executionId, status: current.status }, update)` performs an atomic compare-and-set transition.

### MongoDB

- **Full name:** MongoDB
- **Category:** Document database
- **What it is:** A database that stores BSON documents in collections with indexes and atomic single-document operations.
- **Why selected:** Flexible draft graphs, simple free Atlas M0 tier, atomic find-and-modify operations for claims.
- **Problem it solves:** Durable storage for all collections.
- **Where used:** The only database. Default database name `workflow_engine`.
- **Internal working:** Documents, collections, B-tree indexes, replica set in Atlas (M0 is a three-node replica set), standalone in tests via `mongodb-memory-server`.
- **Interaction:** Accessed through Mongoose.
- **If removed:** No durable state; the app cannot start because `MONGODB_URI` is required.
- **Alternatives:** PostgreSQL with JSONB, DynamoDB, Couchbase.
- **Example:** Unique partial index `(tenantId, activeLock)` prevents two active executions of one workflow.

### Zod 4

- **Full name:** Zod schema validation library
- **Category:** Validation
- **What it is:** Declarative runtime validation for JavaScript values.
- **Why selected:** Environment validation and request schema parsing with clear field errors.
- **Problem it solves:** Rejecting bad input before business logic.
- **Where used:** `backend/src/config/env.js`, `workflow.schema.js`, `execution.schema.js`, `api-key.schema.js`, `dead-letter.schema.js`, `admin.schema.js`, frontend validation.
- **Internal working:** `safeParse` returns success or issues; transform and refine chains validate and coerce values.
- **Interaction:** Wrapped by `parseWithSchema` which converts issues into `ValidationError` with details.
- **If removed:** Manual validation would be needed.
- **Alternatives:** Joi, Yup, Valibot.
- **Example:** `startExecutionSchema` limits `input` to 8192 bytes and rejects keys containing `tenantId` or `$`.

### Pino 10

- **Full name:** Pino logger
- **Category:** Structured logging
- **What it is:** A fast JSON logger for Node.js.
- **Why selected:** Structured logs with low overhead and redaction support.
- **Problem it solves:** Operational logs without leaking secrets.
- **Where used:** `backend/src/config/logger.js` and every service.
- **Interaction:** Request middleware logs method, path without query, status, duration, tenant and key IDs.
- **If removed:** Logs would be ad hoc.
- **Alternatives:** Winston, Bunyan.
- **Example:** `logger.info({ tenantId, executionId, status }, 'Execution finished')`.

### Helmet 9

- **Full name:** Helmet security middleware
- **Category:** HTTP security headers
- **Why selected:** Sets common security headers and a Content Security Policy.
- **Where used:** `backend/src/app.js`.
- **Problem it solves:** Reduces browser-side attack surface.
- **Internal working:** Sets headers such as X-Content-Type-Options, X-Frame-Options, and Content-Security-Policy on each response.
- **If removed:** Security headers are missing.
- **Alternatives:** Manual header middleware.
- **Example:** CSP allows inline scripts and jsDelivr only for the Swagger UI page.

### CORS 2

- **Full name:** Cross-Origin Resource Sharing middleware
- **Category:** Browser access control
- **Where used:** `app.js`.
- **Why selected:** Allow the Vite dev server origin in development and the same origin in production.
- **Problem it solves:** Browser cross-origin restrictions.
- **If removed:** Local frontend could not call the API.
- **Alternatives:** Manual CORS headers or a dev proxy.
- **Example:** `cors({ origin: env.CLIENT_ORIGIN, allowedHeaders: ['Authorization', 'Content-Type'] })`.

### express-rate-limit 8

- **Full name:** Express rate limiting middleware
- **Category:** Abuse control
- **What it is:** Counts requests in a time window and returns 429 with headers.
- **Why selected:** Simple in-memory limiter for one API process.
- **Problem it solves:** Basic abuse protection without Redis.
- **Where used:** `backend/src/middleware/rate-limit.middleware.js`.
- **Limits:** IP limit defaults to 100 per 60 seconds; tenant/key limit defaults to 60 per 60 seconds; health and docs are not limited.
- **If removed:** No rate limiting.
- **Alternatives:** Redis-backed limiter for multi-replica deployments.
- **Example:** IP limiter runs before authentication; tenant limiter runs after verified tenant context.

### ws 8

- **Full name:** WebSocket library for Node.js (`ws`)
- **Category:** Real-time transport
- **What it is:** A WebSocket implementation used to attach a WebSocket server to an existing HTTP server.
- **Why selected:** Lightweight, integrates with `http.Server` upgrade events.
- **Problem it solves:** Live execution tracing.
- **Where used:** `backend/src/modules/tracing/trace.gateway.js`.
- **Interaction:** Handles protocol negotiation (`wf-trace.v1`, `wf-ticket.<ticket>`), origin check, subscription messages, heartbeat, and connection limits.
- **If removed:** No live trace; REST polling still works.
- **Alternatives:** Socket.IO, Server-Sent Events.
- **Example:** Endpoint `/api/v1/ws/executions`.

### dotenv 18

- **Full name:** dotenv
- **Category:** Configuration loading
- **Why selected:** Loads `backend/.env` into `process.env` in local development.
- **Where used:** `backend/src/config/env.js` first line `import 'dotenv/config'`.
- **If removed:** Environment must be exported by the shell or host.
- **Alternatives:** Host environment variables only.
- **Example:** `API_KEY_PEPPER` loaded from a local untracked `.env`.

### Node built-in modules used

| Module or API | Use |
| --- | --- |
| `node:crypto` | `randomUUID`, `randomBytes`, `createHmac('sha256')`, `createHash('sha256')`, `timingSafeEqual` |
| `node:http` | HTTP server and worker health server |
| `node:os` | `hostname()` for worker ID |
| `node:dns/promises` | DNS lookup for SSRF protection |
| `node:worker_threads` | Sandbox workers |
| `node:vm` | Restricted script context inside the sandbox worker |
| `node:url`, `node:path`, `node:fs` | Path resolution and static frontend check |
| `globalThis.fetch` | Outbound HTTP task calls |
| `AbortController` | HTTP task and sandbox timeouts |
| `node:test`, `node:assert/strict` | Automated tests |
| `node:vm` | Condition expressions do **not** use it; conditions use a custom parser |

### Development dependency: mongodb-memory-server

- **Category:** Test infrastructure
- **Where used:** Backend integration tests.
- **Purpose:** Starts a real temporary MongoDB server for tests without needing a local installation.
- **If removed:** Integration tests would need an external test database.
- **Alternatives:** A fixed test MongoDB instance or Testcontainers.

## 6.3 Frontend technologies

### React 19

- **Full name:** React
- **Category:** UI library
- **What it is:** Component-based UI rendering library.
- **Why selected:** Standard ecosystem, hooks, compatibility with React Flow.
- **Where used:** All `.jsx` files; entry `frontend/src/main.jsx`.
- **If removed:** No user interface.
- **Alternatives:** Vue, Svelte, Angular.
- **Example:** `WorkflowEditorPage` composes the toolbar, palette, canvas, and panels.

### React Router 7

- **Category:** Client-side routing
- **Where used:** `frontend/src/app/App.jsx`, `EditorToolbar.jsx`, `AdminDashboardPage.jsx`.
- **Purpose:** Page routes and links without full page reloads.
- **If removed:** Only one page could render.
- **Alternatives:** TanStack Router, manual history routing.
- **Example:** `/workflows/:workflowId/edit` loads a saved workflow ID from `useParams`.

### React Flow (`@xyflow/react` 13)

- **Category:** Graph editor library
- **What it is:** A node-and-edge canvas library for React with custom nodes, edges, handles, and viewport control.
- **Why selected:** Provides drag, zoom, connect, and custom node rendering needed for a visual DAG editor.
- **Where used:** `WorkflowCanvas.jsx`, custom nodes and edges; wrapped in `ReactFlowProvider` in `WorkflowEditorPage.jsx`.
- **If removed:** Graph editing would need a custom canvas implementation.
- **Alternatives:** Cytoscape.js, vis-network, jointJS.
- **Example:** Condition nodes expose two source handles named `true` and `false`.

### Zustand 5

- **Category:** State management
- **What it is:** A small store library using hooks.
- **Why selected:** Simpler than Redux for editor and trace state; supports selectors and direct `getState()` access for keyboard handlers.
- **Where used:** `workflowStore.js`, `traceStore.js`.
- **If removed:** State would need React context or prop drilling; editor history and traces would be harder to coordinate.
- **Alternatives:** Redux Toolkit, Context, MobX.
- **Example:** `useWorkflowStore.getState().saveDraft()` runs from the Ctrl+S handler.

### Axios 1

- **Category:** HTTP client
- **Why selected:** Interceptors for the in-memory API key and clear error objects.
- **Where used:** `frontend/src/services/apiClient.js` and API wrappers.
- **If removed:** Use native `fetch` and duplicate auth header code.
- **Alternatives:** `fetch`, ky.
- **Example:** Request interceptor sets `Authorization: Bearer <key>` when a key exists.

### Vite 8

- **Category:** Build tool and dev server
- **What it is:** A fast ES module dev server and production bundler using Rollup.
- **Why selected:** Simple React setup, fast dev reload, environment variables through `import.meta.env`.
- **Where used:** `frontend/vite.config.js`, `npm run build`.
- **If removed:** No frontend build or dev server.
- **Alternatives:** Webpack, Parcel, esbuild directly.
- **Example:** Production build outputs `frontend/dist`, which Express serves.

### Frontend CSS

No Tailwind, Bootstrap, or Material UI is used. Styling is plain CSS in `frontend/src/styles/global.css`, `workflow-editor.css`, and `admin-dashboard.css`.

## 6.4 Distributed systems technologies actually present

| Technology | Present? | Actual role |
| --- | --- | --- |
| Microservices | No (modular monolith) | Modules are separated by folder, not by process |
| Multiple processes | Yes, optional | `PROCESS_ROLE=api` and `PROCESS_ROLE=worker` |
| Message queue or broker | No | No Kafka, RabbitMQ, Redis, SQS, Celery, or NATS |
| Event bus | No | In-process `tracePublisher` only |
| Distributed lock | No | Atomic MongoDB claims act as short-lived leases for retry and recovery |
| Service discovery | No | Direct URL configuration |
| API gateway | No | Express routes directly |
| HTTP service calls | Yes | `http_request` tasks and compensation handlers |
| WebSocket | Yes | Live trace endpoint |
| gRPC | No | Not used |
| Consensus protocol | No | Not used |
| Change Streams | No | Not implemented |
| Kubernetes runtime | Prepared only | Manifests in `deploy/k8s/` |
| Docker | Prepared only | Dockerfile and Compose file; not built in this environment |

## 6.5 Workflow orchestration technologies

The project does **not** use Temporal, Camunda, Apache Airflow, AWS Step Functions, BullMQ, or a rules engine. The workflow engine is custom code:

| Capability | Implementation |
| --- | --- |
| Workflow definition | JSON nodes and edges in a `Workflow.draft` |
| Validation | `backend/src/modules/workflows/graph-validation.js` |
| Dependency resolution | Edge traversal in `execution.engine.js`; no separate scheduler |
| Conditional execution | `expression.js` and condition branch handles |
| Parallel execution | Not implemented |
| State management | `execution-state-machine.js` and atomic transitions |
| Persistence | MongoDB collections |
| Execution history | `executionevents` and `nodeexecutions` |

## 6.6 Saga technologies

Custom implementation:

- Orchestrator: `backend/src/modules/execution/saga.service.js`
- Compensation handler registry: `compensation.registry.js`
- Persistence: `sagas` collection (`saga.repository.js`)
- Supported handlers: `http_request`, `noop`

No external Saga framework, BPMN engine, or transactional outbox is used.

## 6.7 Database technologies

| Item | Implementation |
| --- | --- |
| Database | MongoDB |
| Driver/ODM | Mongoose 9 |
| Database name | `workflow_engine` by default |
| Connection pool | Default 10, configurable 1-100 |
| Migrations | No migration framework; schemas and indexes are created by Mongoose model initialization |
| Transactions | No multi-document MongoDB transactions used |
| Tenant isolation | Shared database and collections with mandatory `tenantId` and tenant-scoped queries |
| Test database | `mongodb-memory-server` temporary server |

## 6.8 Messaging and communication technologies

| Path | Technology |
| --- | --- |
| Browser to server REST | HTTPS, Axios, JSON |
| Browser to server live trace | WebSocket (`ws` server, browser WebSocket client) |
| Server to external services | Node `fetch` over HTTP/HTTPS |
| Server to database | MongoDB wire protocol via Mongoose |
| Server internal | Direct function calls and Node `EventEmitter`-free custom publisher |
| Worker coordination | MongoDB atomic update claims, no direct messaging |

## 6.9 Development and deployment tools

| Tool | Purpose | Status |
| --- | --- | --- |
| npm workspaces | Monorepo package management | Used |
| Git and GitHub | Version control and repository hosting | Used |
| `concurrently` | Run API and frontend dev servers together | Used |
| Docker multi-stage build | Container image | File present, not built here |
| Docker Compose | Local `mongo`, `api`, `worker` services | File present, not started here |
| GitHub Actions | CI: checks and tests | Workflow present, not run for the Docker step |
| Render Blueprint | Single free web service target | `render.yaml` present; not deployed |
| Kubernetes YAML and Kustomize | API/worker deployments, service, ingress, config, secret example, network policy, HPA | Present; not applied |
| `.env` files | Local configuration; examples only in Git | Used |
| Load-test runner | Node runner + k6 profiles | Used for local reports |

## 6.10 Testing tools

| Tool | Purpose | Evidence |
| --- | --- | --- |
| Node built-in test runner (`node --test`) | Backend unit and integration tests, frontend pure state tests | `backend/package.json`, `frontend/package.json` |
| `node:assert/strict` | Assertions | Test files |
| `mongodb-memory-server` | Temporary MongoDB for integration tests | Integration tests |
| Local mock HTTP servers | External service and failure simulation | Integration tests and `load-tests/lib/mock-external.mjs` |
| k6 | HTTP load profiles | `load-tests/k6/workflow-load.js`, `load-tests/README.md` |
| Runtime metrics file | CPU, memory, event loop, MongoDB metrics during load tests | `observability/runtime-metrics.js` |
| `backend/scripts/check-syntax.js` | Syntax check | `npm run check` |
| Node V8 test coverage | Optional coverage | `npm run test:coverage`; no measured threshold is enforced |

No Jest, Vitest, Mocha, Supertest, Pytest, Playwright, Cypress, ESLint, Prettier, TypeScript, or static analysis tool is configured in the repository.

---

# 7. Complete File and Folder Structure

## 7.1 Actual directory tree

```text
.
|-- .dockerignore
|-- .editorconfig
|-- .github/workflows/ci.yml
|-- .gitignore
|-- Dockerfile
|-- README.md
|-- backend
|   |-- .env.example
|   |-- .env.production.example
|   |-- package.json
|   |-- scripts
|   |   |-- check-syntax.js
|   |   |-- container-healthcheck.js
|   |   |-- export-openapi.js
|   |   |-- provision-tenant.js
|   |-- src
|   |   |-- app.js
|   |   |-- server.js
|   |   |-- config
|   |   |   |-- env.js
|   |   |   |-- logger.js
|   |   |-- db
|   |   |   |-- connection.js
|   |   |   |-- models.js
|   |   |   |-- repository-utils.js
|   |   |   |-- tenant-context.js
|   |   |   |-- tenant-scoped-repository.js
|   |   |-- docs
|   |   |   |-- openapi.js
|   |   |   |-- swagger-ui.js
|   |   |-- middleware
|   |   |   |-- auth.middleware.js
|   |   |   |-- rate-limit.middleware.js
|   |   |-- modules
|   |   |   |-- admin
|   |   |   |   |-- admin.controller.js
|   |   |   |   |-- admin.routes.js
|   |   |   |   |-- admin.schema.js
|   |   |   |   |-- admin.service.js
|   |   |   |   |-- analytics.repository.js
|   |   |   |   |-- rbac.js
|   |   |   |-- execution
|   |   |   |   |-- compensation.registry.js
|   |   |   |   |-- execution-event.repository.js
|   |   |   |   |-- execution-state-machine.js
|   |   |   |   |-- execution.constants.js
|   |   |   |   |-- execution.controller.js
|   |   |   |   |-- execution.engine.js
|   |   |   |   |-- execution.errors.js
|   |   |   |   |-- execution.model.js
|   |   |   |   |-- execution.repository.js
|   |   |   |   |-- execution.routes.js
|   |   |   |   |-- execution.schema.js
|   |   |   |   |-- execution.service.js
|   |   |   |   |-- execution.transitions.js
|   |   |   |   |-- expression.js
|   |   |   |   |-- http-task.js
|   |   |   |   |-- node-execution.repository.js
|   |   |   |   |-- node-executor.registry.js
|   |   |   |   |-- recovery.js
|   |   |   |   |-- retry.policy.js
|   |   |   |   |-- safe-config.js
|   |   |   |   |-- saga.repository.js
|   |   |   |   |-- saga.service.js
|   |   |   |-- identity
|   |   |   |   |-- api-key.controller.js
|   |   |   |   |-- api-key.crypto.js
|   |   |   |   |-- api-key.model.js
|   |   |   |   |-- api-key.repository.js
|   |   |   |   |-- api-key.routes.js
|   |   |   |   |-- api-key.schema.js
|   |   |   |   |-- api-key.service.js
|   |   |   |   |-- identity.constants.js
|   |   |   |-- reliability
|   |   |   |   |-- dead-letter.controller.js
|   |   |   |   |-- dead-letter.repository.js
|   |   |   |   |-- dead-letter.routes.js
|   |   |   |   |-- dead-letter.schema.js
|   |   |   |   |-- dead-letter.service.js
|   |   |   |   |-- reliability.model.js
|   |   |   |   |-- retry.repository.js
|   |   |   |   |-- retry.scheduler.js
|   |   |   |-- sandbox
|   |   |   |   |-- index.js
|   |   |   |   |-- sandbox.constants.js
|   |   |   |   |-- sandbox.errors.js
|   |   |   |   |-- sandbox.manager.js
|   |   |   |   |-- sandbox.serializer.js
|   |   |   |   |-- sandbox.validation.js
|   |   |   |   |-- sandbox.worker.js
|   |   |   |-- tenants
|   |   |   |   |-- tenant.model.js
|   |   |   |   |-- tenant.quota.js
|   |   |   |   |-- tenant.repository.js
|   |   |   |-- tracing
|   |   |   |   |-- trace.constants.js
|   |   |   |   |-- trace.gateway.js
|   |   |   |   |-- trace.publisher.js
|   |   |   |   |-- trace.ticket.service.js
|   |   |   |-- workflows
|   |   |   |   |-- graph-validation.js
|   |   |   |   |-- graph.constants.js
|   |   |   |   |-- workflow.controller.js
|   |   |   |   |-- workflow.model.js
|   |   |   |   |-- workflow.repository.js
|   |   |   |   |-- workflow.routes.js
|   |   |   |   |-- workflow.schema.js
|   |   |   |   |-- workflow.service.js
|   |   |   |-- sandbox.js (0-line file; actual module is sandbox/index.js)
|   |   |-- observability/runtime-metrics.js
|   |   |-- routes
|   |   |   |-- docs.routes.js
|   |   |   |-- health.routes.js
|   |   |-- shared/errors/index.js
|   |-- tests
|   |   |-- integration (11 test files)
|   |   |-- unit (14 test files)
|-- deploy/k8s
|   |-- api-deployment.yaml
|   |-- api-service.yaml
|   |-- configmap.yaml
|   |-- ingress.yaml
|   |-- kustomization.yaml
|   |-- namespace.yaml
|   |-- networkpolicy.yaml
|   |-- secret.example.yaml
|   |-- worker-deployment.yaml
|   |-- worker-hpa.yaml
|-- docs
|   |-- DEPLOYMENT_GUIDE.md
|   |-- FAILURE_RECOVERY.md
|   |-- FINAL_PROJECT_REPORT.md
|   |-- OPERATIONS_RUNBOOK.md
|   |-- SECURITY_REVIEW.md
|   |-- admin-dashboard.md
|   |-- architecture.md
|   |-- docker-deployment.md
|   |-- environment-configuration.md
|   |-- kubernetes-deployment.md
|   |-- openapi.json
|   |-- operations-and-cost.md
|   |-- performance-report.md
|   |-- retries-and-dlq.md
|   |-- scaling.md
|   |-- websocket-protocol.md
|   |-- worker-architecture.md
|-- frontend
|   |-- index.html
|   |-- package.json
|   |-- vite.config.js
|   |-- public/favicon.svg
|   |-- src
|   |   |-- app/App.jsx
|   |   |-- main.jsx
|   |   |-- pages/HomePage.jsx
|   |   |-- pages/WorkflowEditorPage.jsx
|   |   |-- features/admin/AdminDashboardPage.jsx
|   |   |-- features/admin/dashboardState.js
|   |   |-- features/execution/ExecutionTracePanel.jsx
|   |   |-- features/execution/DeadLetterPanel.jsx
|   |   |-- features/execution/traceState.js
|   |   |-- features/execution/traceStore.js
|   |   |-- features/workflows/canvas/*.jsx and workflowStore.js
|   |   |-- features/workflows/nodes/*.jsx
|   |   |-- features/workflows/edges/WorkflowEdge.jsx
|   |   |-- features/workflows/validation/*.js
|   |   |-- services/apiClient.js
|   |   |-- services/workflowApi.js
|   |   |-- services/executionApi.js
|   |   |-- services/adminApi.js
|   |   |-- services/traceSocket.js
|   |   |-- styles/global.css
|   |   |-- styles/workflow-editor.css
|   |   |-- styles/admin-dashboard.css
|   |-- tests/admin-dashboard.test.js
|   |-- tests/execution-trace.test.js
|   |-- tests/workflow-editor.test.js
|-- load-tests
|   |-- README.md
|   |-- k6/workflow-load.js
|   |-- lib/*.mjs
|   |-- reports/local/*.json (14 profiles)
|   |-- run-profile.mjs
|   |-- run-suite.mjs
|-- package.json
|-- package-lock.json
|-- render.yaml
```

Empty `.gitkeep` files exist in several placeholder folders (`backend/src/middleware`, `backend/src/modules/executions`, `identity`, `frontend/src/features/auth`, `tenants`, etc.). They do not contain code.

## 7.2 Meaningful backend files

| File | Purpose, key functions, inputs and outputs, when it runs |
| --- | --- |
| `backend/src/server.js` | Process entry point. Validates role, connects DB, runs recovery, starts HTTP server, WebSocket gateway, retry scheduler, worker health server, graceful shutdown. Input: environment. Output: running service. |
| `backend/src/app.js` | `createApp()` builds the Express app and wires all routes and middleware. Input: config options. Output: Express app. |
| `backend/src/config/env.js` | `envSchema` validates all environment variables with Zod and exports frozen `env`. Runs at import. |
| `backend/src/config/logger.js` | Pino logger and `redactSensitiveText`. Used by every service. |
| `backend/src/db/connection.js` | `connectDatabase`, `getDatabase`, `isDatabaseConnected`, `disconnectDatabase`. Creates one connection, builds models, creates indexes. |
| `backend/src/db/models.js` | `createModels(connection)` returns the nine Mongoose models. |
| `backend/src/db/tenant-context.js` | `createVerifiedTenantContext`, `requireTenantContext`. WeakSet-based trust. |
| `backend/src/db/tenant-scoped-repository.js` | `createTenantScopedRepository` with `create`, `findById`, `findMany`, `updateById`, `deleteById`; always filters by tenant. |
| `backend/src/db/repository-utils.js` | Field picking, ObjectId validation, tenant match assertion, database error mapping, `runDatabaseOperation`. |
| `backend/src/middleware/auth.middleware.js` | `extractBearerToken`, `createAuthenticationMiddleware`, `enforceVerifiedTenantContext`, `requireScope`, `requirePermission`. |
| `backend/src/middleware/rate-limit.middleware.js` | `createRateLimiters` builds IP and tenant limiters. |
| `backend/src/shared/errors/index.js` | Typed errors: ValidationError, UnauthorizedError, ForbiddenError, NotFoundError, ConflictError, ActiveExecutionConflictError, InvalidStateTransitionError, TenantIsolationError, MissingTenantContextError, database errors, AuthenticationConfigurationError. |
| `backend/src/routes/health.routes.js` | `livenessHandler`, `readinessHandler`. |
| `backend/src/routes/docs.routes.js` | Serves OpenAPI JSON and Swagger UI. |
| `backend/src/docs/openapi.js` | OpenAPI 3.0.3 document definition. |
| `backend/src/modules/tenants/tenant.model.js` | Tenant schema: name, slug, status, quota; unique slug index. |
| `backend/src/modules/tenants/tenant.quota.js` | `DEFAULT_TENANT_QUOTA`, `TENANT_QUOTA_LIMITS`, `normalizeTenantQuota`. |
| `backend/src/modules/tenants/tenant.repository.js` | Global tenant CRUD for control data. |
| `backend/src/modules/identity/api-key.crypto.js` | `parseApiKey`, `generateApiKeyMaterial`, `hashApiKeySecret`, `verifyApiKeySecret`, `verifyAgainstDummyHash`. |
| `backend/src/modules/identity/api-key.model.js` | ApiKey schema with unique `keyId`, hidden `secretHash`, role, scopes, expiry, revocation. |
| `backend/src/modules/identity/api-key.service.js` | Create, verify, record usage, list, identify, rotate, revoke. |
| `backend/src/modules/identity/api-key.repository.js` | Tenant-scoped key persistence; `findByKeyIdForAuth` explicitly selects `secretHash`; revocation keeps first time. |
| `backend/src/modules/identity/api-key.controller.js` | HTTP serialization; returns raw key once on create and rotate. |
| `backend/src/modules/identity/api-key.routes.js` | Routes with `keys:read` and `keys:write` scopes. |
| `backend/src/modules/identity/identity.constants.js` | Key format, prefix `wfk_`, key ID length, secret length, allowed scopes, default scopes, auth failure message. |
| `backend/src/modules/workflows/workflow.model.js` | Workflow schema: tenantId, name, slug, draft nodes/edges/viewport, draftRevision, version fields; unique `(tenantId, slug)`. |
| `backend/src/modules/workflows/workflow.repository.js` | Tenant-scoped CRUD, `listPage` with safe regex search, `saveDraft` with optimistic revision check. |
| `backend/src/modules/workflows/workflow.service.js` | Create, save draft, get, list; validates graph. |
| `backend/src/modules/workflows/workflow.controller.js` | Serializes workflow responses. |
| `backend/src/modules/workflows/workflow.routes.js` | `GET /`, `POST /`, `GET /:id`, `PUT /:id/draft`. |
| `backend/src/modules/workflows/workflow.schema.js` | Zod schemas for create, save draft, list. |
| `backend/src/modules/workflows/graph-validation.js` | `findCycles`, `validateDraftGraph`, `validateWorkflowStructure`, node data validation. |
| `backend/src/modules/workflows/graph.constants.js` | Node types, actions, limits, `resolveGraphLimits`. |
| `backend/src/modules/execution/execution.constants.js` | Execution, node, Saga, compensation statuses and transition tables. |
| `backend/src/modules/execution/execution-state-machine.js` | `canTransitionExecution`, `assertExecutionTransition`, `canTransitionSaga`, `assertSagaTransition`, `isTerminalExecutionStatus`. |
| `backend/src/modules/execution/execution.errors.js` | `NodeExecutionError` with code. |
| `backend/src/modules/execution/execution.model.js` | Four schemas: WorkflowExecution, NodeExecution, ExecutionEvent, Saga; all indexes. |
| `backend/src/modules/execution/execution.repository.js` | Create, find by ID/idempotency key, list page, atomic `transition`, `updateFields`, recovery claims. |
| `backend/src/modules/execution/node-execution.repository.js` | `initializeForExecution`, `updateNode`, `listByExecution`, `skipPending`, `skipUnfinished`. |
| `backend/src/modules/execution/execution-event.repository.js` | `create`, `listByExecution`. |
| `backend/src/modules/execution/execution.transitions.js` | `createExecutionTransitions().transition`: repository transition, event record, log, trace. |
| `backend/src/modules/execution/execution.schema.js` | `startExecutionSchema`, `listExecutionsQuerySchema`, `parseExecutionInput`, safe input check. |
| `backend/src/modules/execution/execution.service.js` | `createExecutionService`, `createExecutionServiceForModels`; start, list, get, nodes, history, Saga, cancel, processDueRetries, replayDeadLetter, recoverInterruptedExecutions. |
| `backend/src/modules/execution/execution.engine.js` | Execution engine: sequential run, retries, failure handling, compensation trigger, expired claim handling. |
| `backend/src/modules/execution/node-executor.registry.js` | Prepare and execute nodes and task actions; wires sandbox and compensation registry. |
| `backend/src/modules/execution/http-task.js` | Parse HTTP task config; perform one request with SSRF checks, timeout, no redirects, Idempotency-Key. |
| `backend/src/modules/execution/expression.js` | Parse and evaluate `path operator literal` conditions. |
| `backend/src/modules/execution/safe-config.js` | Allowed keys, integer and string limits, headers, body, URL validation, hostname/IP blocking. |
| `backend/src/modules/execution/retry.policy.js` | Retry policy parsing, failure classification, backoff and jitter, Retry-After parsing. |
| `backend/src/modules/execution/compensation.registry.js` | Validate and execute `http_request` and `noop` compensations. |
| `backend/src/modules/execution/saga.service.js` | Saga lifecycle, forward steps, compensation orchestration, interrupted step marking. |
| `backend/src/modules/execution/saga.repository.js` | Tenant-scoped Saga CRUD, status transitions, step updates, compensation attempts. |
| `backend/src/modules/execution/recovery.js` | `recoverInterruptedExecutionsForAllTenants`: iterates tenants and calls service recovery. |
| `backend/src/modules/execution/execution.controller.js` | Serializers and HTTP handlers for execution routes and trace ticket. |
| `backend/src/modules/execution/execution.routes.js` | Execution routes with scopes. |
| `backend/src/modules/reliability/reliability.model.js` | RetryTask and DeadLetterRecord schemas and indexes. |
| `backend/src/modules/reliability/retry.repository.js` | Create, active lookup, atomic `claimDue`, `claimById`, record failed/completed/uncertain attempts, expired claims, cancel. |
| `backend/src/modules/reliability/dead-letter.repository.js` | Create, get, list, attempts, claim replay, finish replay, release replay, resolve. |
| `backend/src/modules/reliability/retry.scheduler.js` | Bounded polling scheduler: list active tenants, process per tenant with concurrency limit, runOnce, start, stop. |
| `backend/src/modules/reliability/dead-letter.service.js` | List, get, attempts, resolve, replay delegation. |
| `backend/src/modules/reliability/dead-letter.controller.js` | Serializers and HTTP handlers. |
| `backend/src/modules/reliability/dead-letter.routes.js` | DLQ routes with `dlq:read` / `dlq:write`. |
| `backend/src/modules/sandbox/sandbox.manager.js` | Worker Thread lifecycle, concurrency cap, timeouts, termination, JSON serialization checks. |
| `backend/src/modules/sandbox/sandbox.worker.js` | Runs script in a restricted `vm` context inside a worker thread. |
| `backend/src/modules/sandbox/sandbox.constants.js` | Default and maximum sandbox limits. |
| `backend/src/modules/sandbox/sandbox.validation.js` | Script length and content validation. |
| `backend/src/modules/sandbox/sandbox.serializer.js` | Size-limited JSON check/serialization. |
| `backend/src/modules/sandbox/sandbox.errors.js` | `SandboxError`. |
| `backend/src/modules/tracing/trace.constants.js` | Protocol version, path, subprotocol names, event types, client message types. |
| `backend/src/modules/tracing/trace.ticket.service.js` | Issue and consume single-use tickets; stores only SHA-256 hashes. |
| `backend/src/modules/tracing/trace.publisher.js` | Sanitize envelopes, publish to tenant/execution listeners. |
| `backend/src/modules/tracing/trace.gateway.js` | WebSocket upgrade auth, origin check, subscribe/unsubscribe/ping, limits, heartbeat, REST snapshot. |
| `backend/src/modules/admin/rbac.js` | Roles, permissions, role-to-permission map, helpers. |
| `backend/src/modules/admin/admin.schema.js` | Query validation, UTC range resolution, bucket generation. |
| `backend/src/modules/admin/analytics.repository.js` | MongoDB aggregations for summary, time series, percentiles, latency, failures, DLQ, tenant usage. |
| `backend/src/modules/admin/admin.service.js` | Role checks, context, tenant overview/failures, platform overview/tenants, sanitization. |
| `backend/src/modules/admin/admin.controller.js` | HTTP serialization for admin routes. |
| `backend/src/modules/admin/admin.routes.js` | Routes with permission middleware. |
| `backend/src/observability/runtime-metrics.js` | Optional JSONL metrics for load tests: CPU, memory, event loop delay, MongoDB commands, WebSocket counts, sandbox workers. |
| `backend/scripts/provision-tenant.js` | Internal tenant and key creation CLI. |
| `backend/scripts/export-openapi.js` | Writes `docs/openapi.json`. |
| `backend/scripts/check-syntax.js` | Syntax check for source files. |
| `backend/scripts/container-healthcheck.js` | Node-based container health check used by Dockerfile, Compose, and manifest probes. |

## 7.3 Meaningful frontend files

| File | Purpose and key contents |
| --- | --- |
| `frontend/src/main.jsx` | Mounts React app |
| `frontend/src/app/App.jsx` | Route table |
| `frontend/src/pages/HomePage.jsx` | Landing page |
| `frontend/src/pages/WorkflowEditorPage.jsx` | Editor shell, load workflow, keyboard shortcuts, unsaved guard |
| `frontend/src/features/workflows/canvas/workflowStore.js` | Zustand editor store with history, validation, save, import/export helpers |
| `WorkflowCanvas.jsx` | React Flow canvas, drag/drop, node types |
| `NodePalette.jsx` | Add nodes and show limits |
| `ConfigPanel.jsx` | Node and edge settings |
| `EditorToolbar.jsx` | Save/validate/tools/API key |
| `ValidationPanel.jsx` | Issue list and structure readiness |
| `ApiKeyControl.jsx` | In-memory key entry |
| `features/workflows/nodes/*.jsx` | Trigger, Task, Condition, End, NodeShell visuals and handles |
| `features/workflows/edges/WorkflowEdge.jsx` | Edge rendering with branch style |
| `features/workflows/validation/graphValidation.js` | Client graph validation and constants |
| `features/workflows/validation/layout.js` | Auto-layout |
| `features/workflows/validation/workflowTransfer.js` | Export, import, validation of transfer JSON |
| `features/execution/ExecutionTracePanel.jsx` | Trace and run UI |
| `features/execution/traceState.js` | Pure reducer and node label definitions |
| `features/execution/traceStore.js` | Trace store: REST load, socket lifecycle, event reconciliation |
| `features/execution/DeadLetterPanel.jsx` | DLQ list and actions |
| `features/admin/AdminDashboardPage.jsx` | Admin UI sections |
| `features/admin/dashboardState.js` | Pure dashboard reducer, ranges, role labels, formatting |
| `services/apiClient.js` | Axios, in-memory key, error helpers |
| `services/workflowApi.js` | Workflow calls |
| `services/executionApi.js` | Execution and DLQ calls |
| `services/adminApi.js` | Admin calls |
| `services/traceSocket.js` | Ticket-based reconnecting socket client |
| `styles/*.css` | Styling |

## 7.4 Tests, load tests, deployment, and configuration files

| File group | Purpose |
| --- | --- |
| `backend/tests/unit/*.test.js` | 14 unit files: database foundation, database hardening, state machine, graph structure, retry policy, retry scheduler concurrency, sandbox, security helpers, SSRF, trace protocol, workflow graph validation, admin RBAC, API-key crypto |
| `backend/tests/integration/*.test.js` | 11 integration files: tenant isolation, workflow draft, API-key auth, hardening, execution Saga, recovery, retry/DLQ, sandbox, trace, admin dashboard, worker role |
| `frontend/tests/*.test.js` | 3 files: workflow editor store/tools, execution trace state, admin dashboard state |
| `load-tests/k6/workflow-load.js` | k6 HTTP load script |
| `load-tests/lib/runtime.mjs` | Starts ephemeral MongoDB, API child process, readiness wait, cleanup |
| `load-tests/lib/workflows.mjs` | Seeds tenants, keys, workflows |
| `load-tests/lib/mock-external.mjs` | Mock external HTTP service with success and failure routes |
| `load-tests/lib/profiles.mjs` | 14 profiles |
| `load-tests/lib/analysis.mjs` | Reads MongoDB persisted outcomes and HTTP metrics |
| `load-tests/lib/recovery-scenario.mjs` | Restart recovery test |
| `load-tests/lib/websocket-scenario.mjs` | WebSocket broadcast test |
| `load-tests/run-profile.mjs`, `run-suite.mjs` | Runners |
| `load-tests/reports/local/*.json` | Committed results |
| `deploy/k8s/*.yaml` | Namespace, API deployment and service, worker deployment and HPA, configmap, secret example, ingress, network policy, kustomization |
| `Dockerfile` | Three-stage image build |
| `docker-compose.yml` | Local mongo, api, worker |
| `render.yaml` | Render Blueprint for one free web service |
| `.github/workflows/ci.yml` | CI pipeline |
| `backend/.env.example`, `.env.production.example` | Placeholder environment templates |
| `backend/package.json`, `frontend/package.json`, root `package.json` | Scripts, dependencies, workspaces |
| `docs/*.md`, `docs/openapi.json` | Existing project documents and API specification |

## 7.5 File relationships and entry points

### Entry points

1. **Backend runtime entry:** `backend/src/server.js`.
2. **Backend app factory:** `backend/src/app.js`, called by server and tests.
3. **Frontend runtime entry:** `frontend/index.html` -> `frontend/src/main.jsx` -> `app/App.jsx`.
4. **Provisioning entry:** `backend/scripts/provision-tenant.js`.
5. **Test entry:** `node --test` discovers `backend/tests/**/*.test.js`; frontend tests are explicit files.
6. **Load-test entry:** `load-tests/run-profile.mjs` or `run-suite.mjs`.

### Dependency flow

```text
server.js -> env.js, connection.js, app.js, recovery.js, tracing gateway, retry scheduler
app.js -> middleware/auth, rate-limit, each router -> controller -> service -> repository -> Mongoose model
execution.service.js -> execution.engine.js -> node-executor.registry.js -> http-task.js / sandbox / expression
execution.engine.js -> saga.service.js -> saga.repository.js + compensation.registry.js
execution.engine.js -> retry.repository.js + dead-letter.repository.js
execution.transitions.js -> execution.repository.js + execution-event.repository.js + trace.publisher.js
trace.gateway.js -> trace.ticket.service.js + trace.publisher.js + execution.service (REST snapshot)
identity service -> api-key.repository.js + tenant.repository.js + rbac.js
admin service -> analytics.repository.js + tenant.repository.js + rbac.js
```

---

# 8. Complete Database Explanation

## 8.1 Database technology and initialization

- **Database:** MongoDB, accessed through Mongoose 9. The test environment used MongoDB 8.3.16 via `mongodb-memory-server`. The target production database is MongoDB Atlas M0.
- **Database name:** `MONGODB_DB_NAME`, default `workflow_engine`.
- **Initialization:** `connectDatabase()` in `backend/src/db/connection.js` creates one connection with `bufferCommands: false`, waits for it, calls `createModels(connection)`, and then `model.init()` on every model to create indexes.
- **Migrations:** There is no migration tool. Schema changes are applied by model definition. Existing documents are not transformed by a migration script.
- **Connection pool:** `MONGODB_MAX_POOL_SIZE`, default 10, range 1-100.

## 8.2 Collections, columns, types, keys, and indexes

There are nine collections.

### 1. `tenants`

| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | Primary key |
| `name` | String | Required, 2-100 characters |
| `slug` | String | Required, unique, lowercase, pattern `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 2-64 characters |
| `status` | String | `active` or `suspended`, default `active` |
| `quota.maxWorkflows` | Number | Default 100, integer 1-100000 |
| `quota.maxExecutionsPerDay` | Number | Default 1000, 1-1000000 |
| `quota.maxActiveExecutions` | Number | Default 20, 1-1000 |
| `quota.maxRetriesPerDay` | Number | Default 5000, 0-1000000 |
| `quota.maxDlqItems` | Number | Default 500, 0-100000 |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps |

**Indexes:** unique `{slug: 1}` (`uniq_tenant_slug`); `{createdAt: 1}`.

**Representative document:**

```json
{
  "_id": { "$oid": "6753a1f0c2b8e4a1d9f01234" },
  "name": "Demo tenant",
  "slug": "demo-tenant",
  "status": "active",
  "quota": {
    "maxWorkflows": 100,
    "maxExecutionsPerDay": 1000,
    "maxActiveExecutions": 20,
    "maxRetriesPerDay": 5000,
    "maxDlqItems": 500
  },
  "createdAt": "2026-12-18T10:00:00.000Z",
  "updatedAt": "2026-12-18T10:00:00.000Z"
}
```

### 2. `apikeys`

| Field | Type | Rules |
| --- | --- | --- |
| `keyId` | String | Required, lowercase hex 16-64 characters (generated as 24 hex characters), unique |
| `prefix` | String | Required, first `wfk_` plus first 4 key ID chars, max 24 |
| `secretHash` | String | Required, 64-char HMAC-SHA256 hex; `select: false` |
| `tenantId` | ObjectId ref Tenant | Required, immutable |
| `role` | String | `tenant_user`, `tenant_admin`, `platform_admin`; default `tenant_user`; immutable |
| `scopes` | String[] | Allowed scopes; at least one |
| `expiresAt` | Date | Nullable |
| `revokedAt` | Date | Nullable |
| `lastUsedAt` | Date | Nullable, updated at most once per 60 seconds per key |
| `pepperVersion` | Number | Default 1, integer >= 1 |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Allowed scopes:** `workflows:read`, `workflows:write`, `keys:read`, `keys:write`, `executions:read`, `executions:write`, `dlq:read`, `dlq:write`.

**Default scopes for a key created through the public API without scopes:** `workflows:read`, `workflows:write`. The provisioning script defaults to all eight scopes when `--scopes` is omitted.

**Indexes:** unique `{keyId: 1}`; `{tenantId: 1, createdAt: -1}`.

The raw key and hash are never returned by list or identify endpoints. Only `verifyBearerToken` uses `findByKeyIdForAuth`, which explicitly selects `+secretHash`.

### 3. `workflows`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId ref Tenant | Required, immutable |
| `name` | String | Required, 1-120 characters |
| `slug` | String | Required, lowercase, 2-80, pattern lowercase-number-hyphen |
| `draft` | Object | `{ nodes: [], edges: [], viewport: {x,y,zoom} or null }` |
| `draft.nodes[].id` | String | Required |
| `draft.nodes[].type` | String | `trigger`, `task`, `condition`, `end` |
| `draft.nodes[].position` | Object | `{x, y}` |
| `draft.nodes[].data` | Mixed | Validated by `graph-validation.js` |
| `draft.edges[].id` | String | Required |
| `draft.edges[].source`, `target` | String | Required |
| `draft.edges[].sourceHandle` | String/null | `true`, `false`, or null |
| `draft.edges[].targetHandle`, `label` | String/null | Optional |
| `draftRevision` | Number | Default 0, non-negative integer; optimistic lock |
| `nextVersion`, `latestVersion` | Number | Versioning placeholders; publishing is not implemented |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:** unique `{tenantId: 1, slug: 1}` (`uniq_workflow_tenant_slug`); `{tenantId: 1, updatedAt: -1}`; `{tenantId: 1, createdAt: -1}`.

### 4. `workflowexecutions`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId | Required, immutable |
| `executionId` | String | Required, immutable, max 128 |
| `workflowId` | ObjectId | Required, immutable |
| `workflowRevision` | Number | Required, integer >= 0 |
| `workflowVersion` | String | Required, e.g. `draft:3` |
| `workflowSnapshotHash` | String | Required, 64-char SHA-256 hex |
| `workflowSnapshot` | Object | `{nodes, edges}`; immutable copy of graph |
| `status` | String | One of eight execution statuses; default `PENDING` |
| `activeLock` | ObjectId | Present only while active; equals workflow ID |
| `idempotencyKey` | String | Optional, immutable, max 128 |
| `idempotencyHash` | String | Optional, 64-char SHA-256 hex |
| `replayOfExecutionId` | String | Optional, immutable, set for DLQ replay |
| `currentNodeId` | String | Nullable |
| `input` | Mixed | Execution input |
| `output` | Mixed | Final output and compensation summary |
| `error` | Mixed | `{ code, message, nodeId? }` |
| `progress` | Mixed | `{ totalNodes, completedNodes, skippedNodes, failedNodes, percent }` |
| `retry` | Mixed | `{ totalRetries }` |
| `recovery` | Object | `{ claimId, claimedAt, claimExpiresAt, attempts, completedAt, lastError }` |
| `startedAt`, `completedAt` | Date | Nullable |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**

- unique `{tenantId: 1, executionId: 1}`
- unique partial `{tenantId: 1, idempotencyKey: 1}` where `idempotencyKey` is a string
- unique partial `{tenantId: 1, activeLock: 1}` where `activeLock` exists
- `{tenantId: 1, workflowId: 1, createdAt: -1}`
- `{tenantId: 1, status: 1, updatedAt: -1}`
- `{tenantId: 1, createdAt: -1}`
- `{tenantId: 1, status: 1, createdAt: -1}`

The partial `activeLock` index is the key concurrency guard: only one document per tenant and workflow can contain `activeLock`. Terminal transitions unset it.

### 5. `nodeexecutions`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId | Required, immutable |
| `executionId` | String | Required, immutable |
| `workflowId` | ObjectId | Required, immutable |
| `nodeId` | String | Required |
| `nodeType` | String | `trigger`, `task`, `condition`, `end` |
| `action` | String | Task action or null |
| `label` | String | Default empty |
| `order` | Number | Default 0, node order in snapshot |
| `status` | String | `PENDING`, `RUNNING`, `RETRY_SCHEDULED`, `COMPLETED`, `FAILED`, `SKIPPED`, `UNCERTAIN` |
| `startedAt`, `completedAt` | Date | Nullable |
| `output` | Mixed | Safe output only |
| `error` | Object | `{ code, message }` |
| `retryCount` | Number | 0-100 |
| `skipReason` | String | Nullable, max 120 |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:** unique `{tenantId: 1, executionId: 1, nodeId: 1}`; `{tenantId: 1, executionId: 1, order: 1}`; `{tenantId: 1, workflowId: 1, createdAt: -1}`; `{tenantId: 1, status: 1, createdAt: -1}`; `{tenantId: 1, createdAt: -1}`.

### 6. `executionevents`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId | Required, immutable |
| `executionId` | String | Required, immutable |
| `workflowId` | ObjectId | Required, immutable |
| `eventType` | String | Enum `STATE_TRANSITION`, default `STATE_TRANSITION` |
| `fromState` | String | Previous status or null |
| `toState` | String | Required status |
| `nodeId` | String | Nullable |
| `reason` | String | Nullable, max 200 |
| `metadata` | Mixed | Extra safe fields (retry ID, attempt, recovery attempt) |
| `createdAt` | Date | Creation timestamp only |

**Indexes:** `{tenantId: 1, executionId: 1, createdAt: 1}`; `{tenantId: 1, workflowId: 1, createdAt: -1}`.

### 7. `sagas`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId | Required, immutable |
| `sagaId` | String | Required UUID, immutable |
| `workflowExecutionId` | String | Required, immutable; unique per tenant with tenantId |
| `workflowId` | ObjectId | Required, immutable |
| `status` | String | `RUNNING`, `COMPLETED`, `FAILED`, `COMPENSATING`, `COMPENSATED`, `PARTIALLY_COMPENSATED`, `CANCELLED` |
| `failureReason` | Mixed | `{ code, message, nodeId? }` |
| `compensationSummary` | Mixed | Required, completed, failed, pending, uncertain counts |
| `steps` | Array | Saga step documents |
| `startedAt` | Date | Required |
| `completedAt` | Date | Nullable |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Saga step fields:** `stepId` (node ID), `action`, `label`, `status` (`PENDING`, `RUNNING`, `COMPLETED`, `FAILED`, `UNCERTAIN`), `compensatable`, `forwardResult`, `retryCount`, `error`, `startedAt`, `completedAt`, and nested `compensation`:

- `handler`: `http_request`, `noop`, or null
- `status`: `NOT_REQUIRED`, `PENDING`, `RUNNING`, `COMPLETED`, `FAILED`, `UNCERTAIN`
- `attempts`: number
- `attemptHistory[]`: `{attempt, status: SUCCEEDED|FAILED|UNCERTAIN, startedAt, completedAt, durationMs, error}`
- `lastError`, `startedAt`, `compensatedAt`

**Indexes:** unique `{tenantId: 1, sagaId: 1}`; unique `{tenantId: 1, workflowExecutionId: 1}`; `{tenantId: 1, status: 1, updatedAt: -1}`; `{tenantId: 1, updatedAt: -1}`.

### 8. `retrytasks`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId | Required, immutable |
| `retryId` | String | Required UUID, immutable |
| `executionId` | String | Required, immutable |
| `workflowId` | ObjectId | Required, immutable |
| `nodeId` | String | Required, immutable |
| `attemptNumber` | Number | Next attempt number, 2-100 |
| `maxAttempts` | Number | 1-10 |
| `firstFailedAt` | Date | Required |
| `nextAttemptAt` | Date | Required |
| `lastAttemptAt` | Date | Required |
| `retryPolicy` | Object | Policy snapshot with bounds |
| `failureCategory` | String | One of ten categories |
| `error` | Object | Safe `{code, message, statusCode?}` |
| `status` | String | `PENDING`, `CLAIMED`, `EXHAUSTED`, `COMPLETED`, `CANCELLED`, `UNCERTAIN` |
| `attemptHistory[]` | Array | `{attempt, status, failureCategory, error, retryAfterMs, startedAt, completedAt, durationMs}` |
| `claimId`, `claimedAt`, `claimExpiresAt` | Mixed | Claim ownership and lease |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:** unique `{tenantId: 1, retryId: 1}`; unique `{tenantId: 1, executionId: 1, nodeId: 1}`; `{tenantId: 1, status: 1, nextAttemptAt: 1}`; `{tenantId: 1, executionId: 1, status: 1}`; `{tenantId: 1, createdAt: -1}`; `{tenantId: 1, status: 1, lastAttemptAt: -1}`.

### 9. `deadletterrecords`

| Field | Type | Rules |
| --- | --- | --- |
| `tenantId` | ObjectId | Required, immutable |
| `dlqId` | String | Required UUID, immutable |
| `executionId` | String | Required, immutable |
| `workflowId` | ObjectId | Required, immutable |
| `nodeId` | String | Required, immutable |
| `failureCategory` | String | One of ten categories |
| `error` | Object | Safe error summary |
| `attemptHistory[]` | Array | Same shape as retry attempts |
| `retryPolicy` | Object | Policy snapshot |
| `status` | String | `OPEN`, `REPLAYING`, `RESOLVED`; default `OPEN` |
| `lastAttemptAt` | Date | Required |
| `resolution` | Object | `{type: REPLAY|MANUAL, replayExecutionId, replayStatus, note, startedAt, resolvedAt, resolvedByKeyId}` |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:** unique `{tenantId: 1, dlqId: 1}`; unique `{tenantId: 1, executionId: 1, nodeId: 1}`; `{tenantId: 1, status: 1, createdAt: -1}`; `{tenantId: 1, executionId: 1, createdAt: -1}`; `{tenantId: 1, createdAt: -1}`.

## 8.3 Relationships

```mermaid
erDiagram
    TENANT ||--o{ APIKEY : owns
    TENANT ||--o{ WORKFLOW : owns
    TENANT ||--o{ WORKFLOWEXECUTION : owns
    TENANT ||--o{ NODEEXECUTION : owns
    TENANT ||--o{ EXECUTIONEVENT : owns
    TENANT ||--o{ SAGA : owns
    TENANT ||--o{ RETRYTASK : owns
    TENANT ||--o{ DEADLETTERRECORD : owns
    WORKFLOW ||--o{ WORKFLOWEXECUTION : executed_as
    WORKFLOWEXECUTION ||--o{ NODEEXECUTION : contains
    WORKFLOWEXECUTION ||--o{ EXECUTIONEVENT : records
    WORKFLOWEXECUTION ||--|| SAGA : orchestrates
    WORKFLOWEXECUTION ||--o{ RETRYTASK : schedules
    WORKFLOWEXECUTION ||--o{ DEADLETTERRECORD : fails_into
```

MongoDB does not enforce these references as foreign keys. The application enforces them through ObjectId validation and tenant-scoped queries. The only referential-like guarantees are unique indexes on composite keys.

## 8.4 Tenant isolation at the database level

**Strategy:** shared database, shared collections, shared documents with a mandatory `tenantId` field.

- Every tenant-owned document has `tenantId` as an immutable `ObjectId` reference.
- Every query in a tenant-scoped repository includes `tenantId` in the filter.
- Tenant-owned indexes begin with `tenantId` where possible. Tenant-scoped uniqueness includes `tenantId` (workflow slug, execution ID, idempotency key, Saga per execution, retry per execution/node, DLQ per execution/node).
- Cross-tenant object ID lookups return no document, which the service maps to 404.
- The `tenants` and `apikeys` control collections are special: tenant lookup uses the global `_id`, while API-key management is tenant-scoped. Platform analytics selects tenant IDs from the tenant list and uses `$in` filters with tenant-leading indexes.

**What MongoDB does not enforce.** There is no database-level row security. A bug in a query that omits `tenantId` could leak data. The project reduces this risk with the verified context, the shared repository factory, field allowlists, and isolation tests. It does not fully eliminate the risk.

## 8.5 Insert, read, update, delete, validation, and errors

| Operation | Example location | Details |
| --- | --- | --- |
| Insert | `tenant-scoped-repository.create`, `workflowRepository.create` | Forces tenant ID; picks allowed fields; runs Mongoose validation |
| Read | `findOne({ tenantId, ... })`, `listPage` | Tenant filter always included; `.lean()` for reads |
| Update | `updateById`, `saveDraft`, `executionRepository.transition` | `findOneAndUpdate` with `runValidators`; allowlisted fields |
| Delete | `createTenantScopedRepository.deleteById` | Used rarely; there are no public delete routes for workflows or executions |
| Validation | Mongoose schema plus Zod plus service checks | Both type/format and business rules |
| Error handling | `runDatabaseOperation` in `repository-utils.js` | Maps duplicate key errors to ConflictError and other database failures to typed database errors; does not leak raw MongoDB errors to clients |

## 8.6 Database consistency during workflow execution

- **One execution state change** is an atomic single-document `findOneAndUpdate` with the previous status in the filter.
- **One retry claim** is an atomic single-document `findOneAndUpdate` with due time and status in the filter.
- **One node update** is an atomic single-document update.
- **One draft save** is an atomic single-document update with `draftRevision` in the filter.
- **One API key revocation** is a single-document update; revoke is idempotent.

**No multi-document transactions are used.** The engine performs several writes per node: execution current node, node execution, Saga step, trace event, transition event. A process crash between writes can leave mixed state. Startup recovery reconciles what it can from persisted records:

- It will not re-run an interrupted forward execution.
- It marks an interrupted running forward Saga step as `UNCERTAIN` for `http_request` and `FAILED` for local actions.
- It resumes only safe compensation states (`PENDING` or recorded `FAILED`).
- It finishes an execution from a persisted completed Saga if the crash happened between Saga completion and execution transition.

**Consistency level.** The system provides durable single-document consistency and best-effort Saga business consistency. It does not provide atomic distributed transactions, snapshot isolation across collections, or exactly-once side effects.

## 8.7 What survives a restart and what does not

| Data | Survives restart? | Notes |
| --- | --- | --- |
| Tenants, API keys, workflow drafts | Yes | MongoDB |
| Executions, nodes, events, Sagas | Yes | MongoDB |
| Retry tasks and DLQ records | Yes | MongoDB; scheduler resumes after restart |
| Active forward execution mid-run | Partially | Marked `FAILED` (`EXECUTION_INTERRUPTED`), not resumed |
| Pending/Waiting retry execution | Yes | Skipped by recovery; retry scheduler owns it |
| In-memory API rate-limit counters | No | Reset |
| WebSocket connections and trace tickets | No | Reset; clients need a new ticket |
| Trace event history | No | In-memory only; durable REST state remains |
| In-process retry backoff sleep | No | If `autoDriveRetries` was inline, the request dies with the process; recovery handles it |
| Frontend API key | No | Memory only; refresh clears it |
| Durable state of servers | Yes, if MongoDB is Atlas | Local Compose MongoDB uses a volume |

## 8.8 Representative execution and Saga documents

```json
{
  "tenantId": { "$oid": "6753a1f0c2b8e4a1d9f01234" },
  "executionId": "8f1c2c53-7d9a-4a0c-9f5e-1b2d3c4e5f60",
  "workflowId": { "$oid": "6753a200c2b8e4a1d9f01299" },
  "workflowRevision": 4,
  "workflowVersion": "draft:4",
  "workflowSnapshotHash": "<64 hex chars>",
  "workflowSnapshot": {
    "nodes": [
      { "id": "trigger-1", "type": "trigger", "data": { "label": "Start", "triggerType": "manual" } },
      { "id": "task-http", "type": "task", "data": { "label": "Reserve stock", "action": "http_request", "config": { "url": "https://example.test/reserve", "method": "POST", "compensation": { "type": "http_request", "url": "https://example.test/release", "method": "POST" } } } }
    ],
    "edges": [
      { "id": "e1", "source": "trigger-1", "target": "task-http", "sourceHandle": null, "targetHandle": null, "label": null }
    ]
  },
  "status": "COMPENSATED",
  "currentNodeId": "task-pay",
  "input": { "order": { "id": "ORD-1", "total": 250 } },
  "output": {
    "compensation": {
      "status": "COMPLETED",
      "requiredSteps": 1,
      "completedStepIds": ["task-http"],
      "failedSteps": []
    }
  },
  "error": { "code": "HTTP_TASK_FAILED", "message": "HTTP task failed with status 503.", "nodeId": "task-pay" },
  "progress": { "totalNodes": 5, "completedNodes": 2, "skippedNodes": 2, "failedNodes": 1, "percent": 100 },
  "retry": { "totalRetries": 0 },
  "startedAt": "2026-12-18T10:05:00.012Z",
  "completedAt": "2026-12-18T10:05:01.540Z"
}
```

```json
{
  "tenantId": { "$oid": "6753a1f0c2b8e4a1d9f01234" },
  "sagaId": "b2b9a7e1-7d8c-4a56-9a10-2f2d3c4e5f61",
  "workflowExecutionId": "8f1c2c53-7d9a-4a0c-9f5e-1b2d3c4e5f60",
  "workflowId": { "$oid": "6753a200c2b8e4a1d9f01299" },
  "status": "COMPENSATED",
  "failureReason": { "code": "HTTP_TASK_FAILED", "message": "HTTP task failed with status 503.", "nodeId": "task-pay" },
  "compensationSummary": { "requiredSteps": 1, "completedSteps": 1, "failedSteps": 0, "pendingSteps": 0 },
  "steps": [
    {
      "stepId": "task-http",
      "action": "http_request",
      "label": "Reserve stock",
      "status": "COMPLETED",
      "compensatable": true,
      "compensation": {
        "handler": "http_request",
        "status": "COMPLETED",
        "attempts": 1,
        "attemptHistory": [
          {
            "attempt": 1,
            "status": "SUCCEEDED",
            "startedAt": "2026-12-18T10:05:01.201Z",
            "completedAt": "2026-12-18T10:05:01.355Z",
            "durationMs": 154,
            "error": null
          }
        ],
        "lastError": null,
        "startedAt": "2026-12-18T10:05:01.199Z",
        "compensatedAt": "2026-12-18T10:05:01.355Z"
      },
      "forwardResult": { "statusCode": 200, "durationMs": 121, "attempts": 1 },
      "retryCount": 0,
      "error": null,
      "startedAt": "2026-12-18T10:05:00.050Z",
      "completedAt": "2026-12-18T10:05:00.171Z"
    }
  ],
  "startedAt": "2026-12-18T10:05:00.050Z",
  "completedAt": "2026-12-18T10:05:01.560Z"
}
```

---

# 9. Complete API Documentation

## 9.1 General API rules

- **Base path:** `/api/v1`.
- **Format:** JSON request and response bodies. Body limit 256 KB.
- **Authentication:** Protected routes require `Authorization: Bearer wfk_<keyId>_<secret>`. Health, readiness, and docs are public.
- **Tenant selection:** The tenant comes only from the verified key. `X-Tenant-Id`, body `tenantId`, or query `tenantId` are rejected if they differ from the key's tenant.
- **Scopes:** Each protected route requires one scope. Admin routes require a server-derived permission instead.
- **Success shape:** Single object `{ "data": ... }`. Lists `{ "data": [...], "pagination": { "limit", "skip", "total" } }`. Draft save adds `{ "validation": { "valid", "issues" } }`.
- **Error shape:** `{ "error": { "code": "...", "message": "...", "details": [...] } }`. In production, 5xx messages are hidden.
- **Request ID:** Response header `X-Request-Id`.
- **Rate limits:** IP limit 100 per 60 s; tenant/key limit 60 per 60 s by default. Returns 429 with `Retry-After`.
- **CORS:** Only `CLIENT_ORIGIN`.
- **API docs:** `GET /api/v1/openapi.json` and `GET /api/v1/docs`. Enabled outside production; disabled by default in production unless `API_DOCS_ENABLED=true`.

### Common error codes

| HTTP | Code | Meaning |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | Malformed JSON |
| 401 | `UNAUTHORIZED` | Missing or invalid API key |
| 403 | `FORBIDDEN` | Missing scope or permission |
| 403 | `TENANT_ISOLATION_VIOLATION` | Supplied tenant value does not match verified tenant |
| 404 | `NOT_FOUND` | Resource does not exist for this tenant |
| 409 | `CONFLICT` | Draft revision conflict, idempotency conflict, DLQ state conflict |
| 409 | `ACTIVE_EXECUTION_EXISTS` | Another active execution of this workflow exists |
| 409 | `INVALID_STATE_TRANSITION` | Cancel or state change not allowed |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 256 KB |
| 422 | `VALIDATION_ERROR` | Schema or graph validation failed; `details` lists issues |
| 429 | `RATE_LIMITED` | Rate limit exceeded |
| 500 | `INTERNAL_SERVER_ERROR` | Unexpected error |
| 503 | readiness only | Database unavailable |

## 9.2 Endpoint summary

| Method | URL | Auth | Scope or permission | Controller | Purpose |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/v1/health` | No | None | `livenessHandler` | Liveness |
| GET | `/api/v1/ready` | No | None | `readinessHandler` | Readiness with MongoDB ping |
| GET | `/api/v1/openapi.json` | No (when docs enabled) | None | docs router | OpenAPI document |
| GET | `/api/v1/docs` | No (when docs enabled) | None | docs router | Swagger UI HTML |
| GET | `/api/v1/workflows` | Yes | `workflows:read` | `workflowController.list` | List workflows |
| POST | `/api/v1/workflows` | Yes | `workflows:write` | `workflowController.create` | Create workflow |
| GET | `/api/v1/workflows/:workflowId` | Yes | `workflows:read` | `workflowController.get` | Get workflow |
| PUT | `/api/v1/workflows/:workflowId/draft` | Yes | `workflows:write` | `workflowController.saveDraft` | Save validated draft |
| GET | `/api/v1/api-keys` | Yes | `keys:read` | `apiKeyController.list` | List key metadata |
| POST | `/api/v1/api-keys` | Yes | `keys:write` | `apiKeyController.create` | Create key |
| GET | `/api/v1/api-keys/:keyId` | Yes | `keys:read` | `apiKeyController.get` | Identify key |
| POST | `/api/v1/api-keys/:keyId/rotate` | Yes | `keys:write` | `apiKeyController.rotate` | Create replacement and revoke old |
| POST | `/api/v1/api-keys/:keyId/revoke` | Yes | `keys:write` | `apiKeyController.revoke` | Revoke key |
| GET | `/api/v1/executions` | Yes | `executions:read` | `executionController.list` | List executions |
| POST | `/api/v1/executions` | Yes | `executions:write` | `executionController.start` | Start execution |
| GET | `/api/v1/executions/:executionId` | Yes | `executions:read` | `executionController.get` | Get execution |
| GET | `/api/v1/executions/:executionId/nodes` | Yes | `executions:read` | `executionController.nodes` | Node records |
| GET | `/api/v1/executions/:executionId/history` | Yes | `executions:read` | `executionController.history` | State transition history |
| GET | `/api/v1/executions/:executionId/saga` | Yes | `executions:read` | `executionController.saga` | Saga steps and compensation |
| POST | `/api/v1/executions/:executionId/trace-ticket` | Yes | `executions:read` | `executionController.traceTicket` | Issue WebSocket ticket |
| POST | `/api/v1/executions/:executionId/cancel` | Yes | `executions:write` | `executionController.cancel` | Cancel PENDING/WAITING |
| GET | `/api/v1/dlq` | Yes | `dlq:read` | `deadLetterController.list` | List DLQ records |
| GET | `/api/v1/dlq/:dlqId` | Yes | `dlq:read` | `deadLetterController.get` | Get DLQ record |
| GET | `/api/v1/dlq/:dlqId/attempts` | Yes | `dlq:read` | `deadLetterController.attempts` | Attempt history and policy |
| POST | `/api/v1/dlq/:dlqId/replay` | Yes | `dlq:write` | `deadLetterController.replay` | Replay as new execution |
| POST | `/api/v1/dlq/:dlqId/resolve` | Yes | `dlq:write` | `deadLetterController.resolve` | Manual resolve |
| GET | `/api/v1/admin/me` | Yes | Authenticated | `adminController.me` | Role, permissions, tenant, access |
| GET | `/api/v1/admin/dashboard/overview` | Yes | `analytics:tenant:read` | `adminController.tenantOverview` | Tenant analytics |
| GET | `/api/v1/admin/dashboard/failures` | Yes | `analytics:tenant:read` | `adminController.tenantFailures` | Paginated failures |
| GET | `/api/v1/admin/platform/overview` | Yes | `platform_admin` + `analytics:platform:read` | `adminController.platformOverview` | Platform analytics |
| GET | `/api/v1/admin/platform/tenants` | Yes | `platform_admin` + `analytics:platform:read` | `adminController.platformTenants` | Tenant quota rows |
| WS | `/api/v1/ws/executions` | Ticket | `executions:read` at ticket/subscribe | `trace.gateway` | Live trace socket |

## 9.3 Detailed endpoint reference

### GET `/api/v1/workflows`

- **Purpose:** List workflows for the verified tenant.
- **Query:** `limit` 1-100 (default 50), `skip` 0+, `sort` in `name`, `-name`, `createdAt`, `-createdAt`, `updatedAt`, `-updatedAt`, `q` 1-80 characters for name/slug search.
- **Response 200:** `{ data: [Workflow], pagination: { limit, skip, total } }`.
- **Validation errors:** 422 for unknown query keys or bad values.
- **Database:** `Workflow.find({ tenantId, ... })`, `countDocuments`.
- **Call chain:** route -> `workflowController.list` -> `workflowService.listWorkflowsPage` -> `workflowRepository.listPage`.
- **Frontend:** Not used by a dedicated page; available to API clients and `workflowApi.listWorkflows`.

**Example response:**

```json
{
  "data": [
    {
      "id": "6753a200c2b8e4a1d9f01299",
      "name": "Order approval",
      "slug": "order-approval",
      "draft": { "nodes": [], "edges": [], "viewport": null },
      "draftRevision": 2,
      "nextVersion": 0,
      "latestVersion": null,
      "createdAt": "2026-12-18T10:00:00.000Z",
      "updatedAt": "2026-12-18T10:01:00.000Z"
    }
  ],
  "pagination": { "limit": 50, "skip": 0, "total": 1 }
}
```

### POST `/api/v1/workflows`

- **Body:** `{ "name": "Order approval", "slug": "order-approval", "draft": { "nodes": [], "edges": [] } }`. `draft` optional.
- **Validation:** name 1-120, slug lowercase hyphenated, strict body, graph validation if draft present.
- **Response 201:** `{ data: Workflow }`.
- **Errors:** 409 duplicate slug in tenant; 422 validation.
- **Database:** insert into `workflows` with tenant ID and `draftRevision: 0`.
- **Frontend:** `EditorToolbar` Save Draft for a new workflow via `workflowApi.createWorkflow`.

### GET `/api/v1/workflows/:workflowId`

- **Params:** 24-hex workflow ID.
- **Response 200:** `{ data: Workflow }`.
- **Errors:** 404 if missing or belongs to another tenant.
- **Frontend:** `WorkflowEditorPage` loads `/workflows/:workflowId/edit`.
- **Example:** `GET /api/v1/workflows/6753a200c2b8e4a1d9f01299`.

### PUT `/api/v1/workflows/:workflowId/draft`

- **Body:** `{ "draftRevision": 2, "draft": { "nodes": [...], "edges": [...], "viewport": {...} } }`.
- **Validation:** strict body; draft graph validation and cycle detection.
- **Response 200:** `{ data: Workflow, validation: { valid: true, issues: [] } }`.
- **Errors:** 404 not found; 409 conflict if `draftRevision` is stale; 422 invalid graph.
- **Database:** atomic `findOneAndUpdate` with tenant, ID, and revision; increments revision.
- **Frontend:** Save Draft in `workflowStore.saveDraft`.

**Example request and response:**

```text
PUT /api/v1/workflows/6753a200c2b8e4a1d9f01299/draft
Authorization: Bearer wfk_...
Content-Type: application/json

{
  "draftRevision": 2,
  "draft": {
    "nodes": [
      { "id": "trigger-1", "type": "trigger", "position": { "x": 40, "y": 80 },
        "data": { "label": "Start", "triggerType": "manual" } },
      { "id": "cond-1", "type": "condition", "position": { "x": 260, "y": 80 },
        "data": { "label": "High value?", "expression": "order.total > 100" } },
      { "id": "end-1", "type": "end", "position": { "x": 520, "y": 40 },
        "data": { "label": "Done" } }
    ],
    "edges": [
      { "id": "e1", "source": "trigger-1", "target": "cond-1" },
      { "id": "e2", "source": "cond-1", "target": "end-1", "sourceHandle": "true" },
      { "id": "e3", "source": "cond-1", "target": "end-1", "sourceHandle": "false" }
    ],
    "viewport": { "x": 0, "y": 0, "zoom": 1 }
  }
}
```

A draft with two edges from one condition to the same end is valid graph structure for saving, but execution requires the reachable path rules. A cycle returns 422 with a `CYCLE_DETECTED` issue.

### API key endpoints

**GET `/api/v1/api-keys`** — query `limit`, `skip`; response `{ data: [ApiKey], pagination }`. Metadata only: `keyId`, `prefix`, `role`, `scopes`, `status`, `expiresAt`, `revokedAt`, `lastUsedAt`, `pepperVersion`, timestamps.

**POST `/api/v1/api-keys`** — optional body `{ "scopes": ["workflows:read"], "expiresAt": "2027-01-01T00:00:00.000Z" }`. Strict schema; role is not accepted from the client; a public key is always `tenant_user`. Response 201: `{ data: { keyId, prefix, ..., apiKey: "wfk_..." } }`. The raw key is shown once.

**GET `/api/v1/api-keys/:keyId`** — response 200 metadata; 404 if not in tenant.

**POST `/api/v1/api-keys/:keyId/rotate`** — optional `{ "expiresAt": null }`. Creates a new key with the same role and scopes, then revokes the old key. Response 201 with new raw key and `replacedKey`. A repeated rotate on an inactive key returns 409.

**POST `/api/v1/api-keys/:keyId/revoke`** — response 200 with metadata. Repeat calls keep the first revocation time.

**Example key creation response:**

```json
{
  "data": {
    "keyId": "a1b2c3d4e5f60718293a4b5c",
    "prefix": "wfk_a1b2",
    "role": "tenant_user",
    "scopes": ["workflows:read", "workflows:write"],
    "status": "active",
    "expiresAt": null,
    "revokedAt": null,
    "lastUsedAt": null,
    "pepperVersion": 1,
    "createdAt": "2026-12-18T10:02:00.000Z",
    "updatedAt": "2026-12-18T10:02:00.000Z",
    "apiKey": "wfk_a1b2c3d4e5f60718293a4b5c_<secret shown once>"
  }
}
```

### GET `/api/v1/executions`

- **Query:** `limit` 1-100, `skip` 0+, `sort` in `createdAt`, `-createdAt`, `updatedAt`, `-updatedAt`, `workflowId` 24-hex, `status` one of the eight statuses.
- **Response 200:** `{ data: [Execution], pagination }`.
- **Call chain:** controller -> `executionService.listExecutionsPage` -> `executionRepository.listPage`.
- **Frontend:** `traceStore.refreshExecutions`.

### POST `/api/v1/executions`

- **Body:** `{ "workflowId": "<24 hex>", "idempotencyKey": "order-123-run-1", "input": { "order": { "total": 250 } } }`.
- **Validation:** strict; idempotency key 8-128 chars; input at most 8192 bytes, depth at most 6, no `tenantId` or `$` keys.
- **Behavior:** validates saved draft, prepares nodes, creates snapshot, node records, Saga, and runs the engine synchronously.
- **Response 201:** `{ data: Execution }` with final state. If an idempotency key matches an existing execution: 200 with header `Idempotency-Replayed: true`. If another execution of the same workflow is active: 409 `ACTIVE_EXECUTION_EXISTS`.
- **Errors:** 404 workflow; 422 invalid draft/config; 401; 403; 429.
- **Frontend:** "Start run" in the trace panel.

**Example request:**

```text
POST /api/v1/executions
Authorization: Bearer wfk_...
Content-Type: application/json

{
  "workflowId": "6753a200c2b8e4a1d9f01299",
  "idempotencyKey": "order-ORD-1042-run-1",
  "input": { "order": { "id": "ORD-1042", "total": 250, "currency": "INR" } }
}
```

**Example response (completed):**

```json
{
  "data": {
    "executionId": "0c8e1d62-2f62-4c2b-9d67-8a9f00b1c234",
    "workflowId": "6753a200c2b8e4a1d9f01299",
    "workflowRevision": 4,
    "workflowVersion": "draft:4",
    "workflowSnapshotHash": "<64 hex chars>",
    "status": "COMPLETED",
    "currentNodeId": null,
    "idempotencyKey": "order-ORD-1042-run-1",
    "input": { "order": { "id": "ORD-1042", "total": 250, "currency": "INR" } },
    "output": {
      "completedNodes": 2,
      "skippedNodes": 1,
      "compensation": {
        "status": "NOT_REQUIRED",
        "requiredSteps": 0,
        "completedStepIds": [],
        "failedSteps": []
      }
    },
    "error": null,
    "progress": { "totalNodes": 3, "completedNodes": 2, "skippedNodes": 1, "failedNodes": 0, "percent": 100 },
    "retry": { "totalRetries": 0 },
    "startedAt": "2026-12-18T10:05:00.010Z",
    "completedAt": "2026-12-18T10:05:00.230Z",
    "createdAt": "2026-12-18T10:05:00.002Z",
    "updatedAt": "2026-12-18T10:05:00.231Z"
  }
}
```

### GET `/api/v1/executions/:executionId`

- **Response 200:** `{ data: Execution }`. Serializer hides the workflow snapshot from the response.
- **Errors:** 404 cross-tenant or missing.

### GET `/api/v1/executions/:executionId/nodes`

- **Response 200:** `{ data: [NodeExecution] }` each with `executionId`, `workflowId`, `nodeId`, `nodeType`, `action`, `label`, `status`, `output`, `error`, `retryCount`, `skipReason`, `startedAt`, `completedAt`.
- **Frontend:** `traceStore.selectExecution` reconciliation.

### GET `/api/v1/executions/:executionId/history`

- **Response 200:** `{ data: [ExecutionEvent] }` ordered oldest to newest by creation time.
- **Event fields:** `eventType`, `fromState`, `toState`, `nodeId`, `reason`, `metadata`, `createdAt`.

### GET `/api/v1/executions/:executionId/saga`

- **Response 200:** `{ data: Saga }` with `sagaId`, `executionId`, `workflowId`, `status`, `failureReason`, `compensationSummary`, `steps[]`, `startedAt`, `completedAt`, `createdAt`, `updatedAt`.
- **Errors:** 404 execution or Saga not found.
- **Frontend:** trace store loads Saga after selecting an execution.

### POST `/api/v1/executions/:executionId/trace-ticket`

- **Response 201:** `{ data: { ticket, expiresAt, expiresInMs, protocolVersion: "v1" } }`.
- **Validation:** execution must belong to tenant; key must have `executions:read`.
- **Frontend:** `traceSocket` calls this before every WebSocket connection.

### POST `/api/v1/executions/:executionId/cancel`

- **Allowed states:** `PENDING` or `WAITING` only.
- **Behavior:** transitions to `CANCELLED`, cancels retry records, skips unfinished nodes, cancels Saga, publishes skip trace events.
- **Response 200:** `{ data: Execution }`.
- **Errors:** 409 `INVALID_STATE_TRANSITION` for other states. A synchronous `RUNNING` execution cannot be cancelled through this API.

### DLQ endpoints

**GET `/api/v1/dlq`** — query `limit` 1-100, `skip`, `sort` (`createdAt`, `-createdAt`, `updatedAt`, `-updatedAt`), `status` (`OPEN`, `REPLAYING`, `RESOLVED`), `executionId`, `failureCategory`. Response `{ data: [DeadLetter], pagination }`. Each record includes `dlqId`, `executionId`, `workflowId`, `nodeId`, `failureCategory`, `error`, `attemptHistory`, `retryPolicy`, `status`, `lastAttemptAt`, `resolution`, timestamps.

**GET `/api/v1/dlq/:dlqId`** — response `{ data: DeadLetter }`.

**GET `/api/v1/dlq/:dlqId/attempts`** — response `{ data: { dlqId, attempts: [...], retryPolicy } }`.

**POST `/api/v1/dlq/:dlqId/replay`** — body optional `{ "confirmUncertain": true }` (only allowed key). Response 201 with `{ data: { deadLetter, execution } }`; repeated replay returns 200 with `Idempotency-Replayed: true`. Errors: 404; 409 if not open, already replaying, original not terminal, or uncertain without confirmation; 422; 401/403.

**POST `/api/v1/dlq/:dlqId/resolve`** — body optional `{ "note": "..." }` max 500 chars. Response 200 `{ data: DeadLetter }`. Only `OPEN` can resolve; otherwise 409.

**Example replay request and response:**

```text
POST /api/v1/dlq/3a68a6b8-7a2e-4f90-a46e-66c8bb41d2aa/replay
Authorization: Bearer wfk_...

{ "confirmUncertain": false }
```

```json
{
  "data": {
    "deadLetter": {
      "dlqId": "3a68a6b8-7a2e-4f90-a46e-66c8bb41d2aa",
      "status": "RESOLVED",
      "failureCategory": "RETRYABLE_HTTP_STATUS",
      "resolution": {
        "type": "REPLAY",
        "replayExecutionId": "91bb2cd4-0c44-4b1e-9f78-2a0e6f6cb111",
        "replayStatus": "COMPLETED",
        "startedAt": "2026-12-18T10:10:00.000Z",
        "resolvedAt": "2026-12-18T10:10:00.480Z",
        "resolvedByKeyId": "a1b2c3d4e5f60718293a4b5c"
      }
    },
    "execution": {
      "executionId": "91bb2cd4-0c44-4b1e-9f78-2a0e6f6cb111",
      "workflowId": "6753a200c2b8e4a1d9f01299",
      "status": "COMPLETED",
      "replayOfExecutionId": "0c8e1d62-2f62-4c2b-9d67-8a9f00b1c234"
    }
  }
}
```

### Admin endpoints

**GET `/api/v1/admin/me`** — any authenticated key. Response:

```json
{
  "data": {
    "role": "tenant_admin",
    "permissions": ["analytics:tenant:read"],
    "tenant": {
      "tenantId": "6753a1f0c2b8e4a1d9f01234",
      "name": "Demo tenant",
      "slug": "demo-tenant",
      "status": "active",
      "quota": { "maxWorkflows": 100, "maxExecutionsPerDay": 1000, "maxActiveExecutions": 20, "maxRetriesPerDay": 5000, "maxDlqItems": 500 }
    },
    "canAccess": { "tenantDashboard": true, "platformDashboard": false }
  }
}
```

**GET `/api/v1/admin/dashboard/overview`** — requires `analytics:tenant:read`. Query `from`, `to` (ISO-8601 with timezone), `bucket` (`hour` or `day`). Default range: last 7 days, daily. Max 31 days; hourly max 7 days. Response `data` includes `scope: "tenant"`, `tenant`, `range`, `summary`, `quotas`, `quotaUsage`, `failureHeatmap`, `breakdowns`, `latency`, `timeSeries`, `recentFailures`, `recentDlq`, `metricSources`, `generatedAt`. Detailed fields are described in Chapter 11 and the admin dashboard docs.

**GET `/api/v1/admin/dashboard/failures`** — requires `analytics:tenant:read`. Query `from`, `to`, `limit` 1-25 (schema allows up to 100 but controller/query uses 25 per docs), `skip`. Response `{ data: [sanitized failure rows], pagination, range, timeZone: "UTC" }`.

**GET `/api/v1/admin/platform/overview`** — requires platform admin role and permission. Same shape as tenant overview with `scope: "platform"`; `workflowsTotal` is `null` on purpose; includes tenant slugs and latest cross-tenant failures/DLQ.

**GET `/api/v1/admin/platform/tenants`** — requires platform admin. Query `from`, `to`, `limit` 1-25, `skip`. Response `{ data: [tenant quota/usage rows], pagination, range, timeZone }`.

**Example failure row (sanitized):**

```json
{
  "executionId": "8f1c2c53-7d9a-4a0c-9f5e-1b2d3c4e5f60",
  "workflowId": "6753a200c2b8e4a1d9f01299",
  "status": "FAILED",
  "error": {
    "code": "HTTP_TASK_FAILED",
    "message": "HTTP task failed with status 503.",
    "statusCode": 503,
    "nodeId": "task-pay"
  },
  "createdAt": "2026-12-18T10:05:00.000Z",
  "startedAt": "2026-12-18T10:05:00.012Z",
  "completedAt": "2026-12-18T10:05:01.540Z"
}
```

### WebSocket endpoint `/api/v1/ws/executions`

- **Negotiation:** client sends subprotocols `wf-trace.v1` and `wf-ticket.<ticket>`.
- **Ticket:** obtained from `POST /executions/:executionId/trace-ticket`; TTL default 30 s; single use; stored only as SHA-256 hash.
- **Origin:** must match `CLIENT_ORIGIN` or request host; a missing Origin header is allowed for non-browser clients with a valid ticket.
- **Client messages:** `SUBSCRIBE { protocolVersion, executionId }`, `UNSUBSCRIBE { executionId }`, `PING`.
- **Server messages:** `CONNECTION_ESTABLISHED`, `SUBSCRIPTION_ACCEPTED`, `SUBSCRIPTION_REJECTED`, `SUBSCRIPTION_REMOVED`, `EXECUTION_STARTED`, `NODE_STARTED`, `NODE_PROGRESS_UPDATED`, `NODE_COMPLETED`, `NODE_FAILED`, `NODE_SKIPPED`, `RETRY_SCHEDULED`, `RETRY_STARTED`, `RETRY_COMPLETED`, `RETRY_EXHAUSTED`, `DLQ_ITEM_CREATED`, `DLQ_ITEM_REPLAYED`, `DLQ_ITEM_RESOLVED`, `SAGA_COMPENSATION_STARTED`, `COMPENSATION_STARTED`, `COMPENSATION_COMPLETED`, `COMPENSATION_FAILED`, `EXECUTION_COMPLETED`, `EXECUTION_FAILED`, `EXECUTION_CANCELLED`, `HEARTBEAT`, `CONNECTION_ERROR`.
- **Limits:** per-tenant connections default 20, per-connection subscriptions 20, per-tenant subscriptions 100, message rate 30 per 10 s, max queued events 100, max buffered bytes 65,536, max payload 4,096 bytes, heartbeat 30 s.
- **Delivery:** best effort. MongoDB is the source of truth. On connect or subscribe, the gateway sends a REST-backed snapshot.
- **Split mode:** worker trace events are not bridged to API subscribers because the publisher is in-memory.

**Example server event:**

```json
{
  "protocolVersion": "v1",
  "eventId": "d7d7b5c6-3f8c-4c16-9f5e-3a5e8d8a7c11",
  "type": "NODE_COMPLETED",
  "timestamp": "2026-12-18T10:05:00.171Z",
  "executionId": "0c8e1d62-2f62-4c2b-9d67-8a9f00b1c234",
  "nodeId": "task-reserve",
  "status": "COMPLETED",
  "progress": { "totalNodes": 5, "completedNodes": 2, "skippedNodes": 0, "failedNodes": 0, "percent": 40 },
  "data": { "retryCount": 0 }
}
```

## 9.4 End-to-end API request pipeline

```mermaid
sequenceDiagram
    participant Client
    participant App as Express app
    participant Auth as Auth middleware
    participant Route as Route + scope
    participant Svc as Service
    participant Repo as Repository
    participant DB as MongoDB

    Client->>App: HTTP request
    App->>App: Request ID, Helmet, CORS, JSON parser
    App->>App: IP rate limit
    App->>Auth: Protected route
    Auth->>DB: Load ApiKey + Tenant
    Auth-->>App: request.auth + verified tenantContext
    App->>App: enforceVerifiedTenantContext
    App->>App: Tenant rate limit
    App->>Route: requireScope or requirePermission
    Route->>Svc: call with tenantContext
    Svc->>Repo: tenant-scoped operation
    Repo->>DB: query with tenantId
    DB-->>Repo: documents
    Repo-->>Svc: result
    Svc-->>Route: result
    Route-->>App: JSON serialized
    App-->>Client: status + X-Request-Id
```

---

# 10. Distributed Systems Concepts, Algorithms and Mathematics

This chapter separates three things clearly:

1. **Concepts that apply to the project and are actually implemented.**
2. **Concepts that are useful background but only partly relevant.**
3. **Concepts that are alternatives only and are not implemented.**

## 10.1 Distributed systems fundamentals and where the project stands

| Concept | Meaning | In this project |
| --- | --- | --- |
| Client-server | A client sends requests; a server processes them | Browser client, Express server |
| Network communication | Data moves between processes over a network | HTTPS, WSS, MongoDB protocol |
| Partial failure | One part fails while another keeps working | External HTTP task can fail while API stays alive |
| Network latency | Delay before a response arrives | Measured in local load tests as HTTP and MongoDB latency |
| Consistency | All readers see the same data | Strong within one MongoDB document; eventual business consistency across services |
| Availability | Service remains usable when components fail | Single API process is a single point of failure; free Render tier sleeps |
| Fault tolerance | Ability to continue or recover | Retries, DLQ, recovery; no automatic resumption of forward runs |
| Scalability | Ability to handle more load | Retry workers can scale; API is designed for one replica |
| CAP theorem | Under a network partition, a distributed store chooses consistency or availability | One MongoDB primary handles writes; not a custom distributed store |
| Strong vs eventual consistency | Immediate agreement vs later agreement | Single-document atomicity is strong; cross-service Saga result is eventual and best effort |
| Distributed coordination | Agreeing on who does what | Atomic MongoDB claims coordinate retry/recovery workers; no consensus protocol |
| Exactly-once | A side effect happens once despite retries | **Not guaranteed** across external services |

### CAP in one paragraph

The CAP theorem says a distributed data store cannot simultaneously guarantee consistency, availability, and partition tolerance during a network partition. MongoDB Atlas uses a primary with secondary replicas. Writes go to the primary. If a partition removes the primary, the cluster elects a new one and some operations may wait or fail. Your application code does not choose a CAP mode; it depends on MongoDB's defaults. The project's own Saga consistency is eventual business consistency.

## 10.2 Multi-tenancy mechanisms

| Mechanism | Implementation | Purpose |
| --- | --- | --- |
| Tenant identification | API key lookup returns tenant ID | Never trust client tenant input |
| Tenant context | Frozen object in a WeakSet, passed to every repository | Prevent forged or missing context |
| Tenant isolation | `tenantId` in every filter, document, and index | Prevent cross-tenant reads and writes |
| Shared resources | One API, one database, one pool | Low cost |
| Tenant-specific configuration | Quotas in tenant document | Display and future enforcement |
| Cross-tenant admin access | `platform_admin` role with bounded queries | Platform analytics |
| Cross-tenant leakage risk | Shared database; application must filter correctly | Covered by tests; not physical separation |

**Tenant isolation is not encryption or physical separation.** An operator with MongoDB credentials can read all tenants. Within the application API, all tenant-owned access goes through verified context and tenant-scoped queries.

## 10.3 Graph validation and cycle detection

### Directed acyclic graph (DAG)

A DAG is a directed graph with no directed cycles. Workflow nodes are vertices and edges are directed links. Cycles would allow an infinite loop, so the validator rejects them.

### Depth-first search (DFS) cycle detection

`findCycles(nodes, edges)` in `backend/src/modules/workflows/graph-validation.js`:

1. Build an adjacency list from source to outgoing edges.
2. Mark every node state `UNVISITED` (0).
3. For each unvisited node, call `visit(nodeId)`.
4. In `visit`: set state `VISITING` (1), push node on `nodeStack`.
5. For each outgoing edge to `target`:
   - If `target` is `UNVISITED`, record the incoming edge and visit it.
   - If `target` is `VISITING`, a back edge exists. Slice `nodeStack` from the index of `target` to the end. Those nodes plus the closing edge form a cycle. Store the cycle if its sorted node key is new.
   - If `target` is `VISITED` (2), skip it.
6. Pop the node from the stack and set state `VISITED`.

```text
function findCycles(nodes, edges):
    build adjacency Map<nodeId, Edge[]>
    state = all nodes UNVISITED
    stack = []
    cycles = []
    for each node in nodes:
        if state[node] == UNVISITED:
            visit(node)
    return cycles

function visit(id):
    state[id] = VISITING
    stack.push(id)
    for each edge from id:
        t = edge.target
        if state[t] == UNVISITED:
            visit(t)
        else if state[t] == VISITING:
            record cycle from t to end of stack + edge
    stack.pop()
    state[id] = VISITED
```

**Inputs:** normalized node list and edge list. **Output:** array of `{ nodeIds, edgeIds }`.
**Complexity:** O(V + E) time and O(V + E) space for V nodes and E edges.
**Limitation:** it finds cycles in the full graph, including nodes not reachable from the trigger. That is intentional for draft safety.

### Structural readiness checks

`validateWorkflowStructure` adds rules: exactly one trigger, at least one end, incoming/outgoing constraints, branch completeness, reachability, and no cycles. These are separate from draft validity so the editor can save a work-in-progress draft.

### Topological sort (not implemented)

A topological sort orders all nodes so each edge goes from earlier to later. It is a common way to schedule parallel DAG execution. The project **does not compute a topological order**; it walks one active path sequentially. If parallel execution is added later, a topological level scheduler would be a natural extension.

## 10.4 State machine

Let `S` be the set of execution states:

`S = {PENDING, RUNNING, WAITING, COMPLETED, FAILED, COMPENSATING, COMPENSATED, CANCELLED}`

The transition relation `T` is:

- PENDING -> RUNNING, FAILED, CANCELLED
- RUNNING -> WAITING, COMPLETED, FAILED, COMPENSATING, CANCELLED
- WAITING -> RUNNING, FAILED, CANCELLED
- COMPENSATING -> COMPENSATED, FAILED, CANCELLED
- terminal states -> empty set

The validator rejects any pair not in `T`. Every transition is persisted with a compare-and-set filter:

```text
findOneAndUpdate(
  { tenantId, executionId, status: previousStatus },
  { $set: { status: nextStatus, ...fields } }
)
```

If the filter matches no document, another writer changed the state first, so the transition fails. This is optimistic concurrency control without locks.

The Saga state machine has `RUNNING`, `COMPENSATING`, and terminal states `COMPLETED`, `FAILED`, `COMPENSATED`, `PARTIALLY_COMPENSATED`, `CANCELLED`.

## 10.5 Saga compensation logic

### Reverse order

Suppose completed compensatable steps are added in order `s1, s2, s3`, and step `s4` fails. `getRequiredCompensationSteps` returns `[s1, s2, s3]` (only steps whose compensation is `PENDING` or `FAILED`), and `.reverse()` yields `[s3, s2, s1]`. Compensation runs `s3`, then `s2`, then `s1`.

**Why reverse?** Later steps often depend on earlier ones. For example, shipping depends on payment, and payment depends on stock reservation. Releasing stock before cancelling payment would be wrong. Reverse order follows the dependency chain.

### Transaction boundary

Each forward step is its own unit: one external call or one local action, persisted around the call. There is no transaction spanning all steps. Compensation is another set of units, each persisted with attempts.

### Time and space

For `n` Saga steps, forward tracking is O(n) documents inside one Saga record (bounded by the node limit of 100). Compensation is O(n) calls in the worst case. Attempt history is bounded by `maxAttempts` (max 10 for forward retry policy) and compensation maxRetries (max 2 for HTTP compensation).

### Safety rule for uncertain states

A step with `compensation.status = RUNNING` at recovery time could have already reached the external service. Marking it `UNCERTAIN` prevents a second compensation call. A step with `compensation.status = COMPLETED` is never repeated. Only `PENDING` (never attempted) and `FAILED` (recorded failure) are retried. This is a safety-first choice at the cost of leaving some cases for an operator.

## 10.6 Retry backoff mathematics

### Exponential backoff with jitter

From `computeRetryDelay` in `backend/src/modules/execution/retry.policy.js`:

Let:

- `a` = failed attempt number (1-based)
- `d0` = `initialDelayMs`
- `M` = `backoffMultiplier` (1 to 4)
- `Dmax` = `maxDelayMs`
- `j` = `jitterRatio` (0 to 1)
- `u` = random number in [0, 1)
- `T` = `maxTotalRetryDurationMs`
- `t0` = `firstFailedAt` in ms
- `t` = current time in ms
- `R` = `Retry-After` delay in ms, or null

Step 1: exponent capped at 30:

`e = min(a - 1, 30)`

Step 2: capped exponential:

`E = min(Dmax, d0 * M^e)`

Step 3: multiplicative jitter in the range `[1 - j, 1]` of `E`:

`J = max(0, floor(E * (1 - j + j * u)))`

Step 4: cap again:

`d = min(Dmax, J)`

Step 5: honour `Retry-After` as a floor:

`if R != null: d = min(Dmax, max(d, R))`

Step 6: total budget check:

`elapsed = max(0, t - t0)`
`remaining = T - elapsed`
`if remaining <= 0 or d > remaining: return null` (no more retries)

Otherwise return `d`.

**Numerical example.** `d0 = 100 ms`, `M = 2`, `Dmax = 2000 ms`, `j = 0.2`, `T = 5000 ms`, `u = 0.5`.

| Failed attempt | Exponential E | Jittered J | Final d |
| --- | --- | --- | --- |
| 1 | 100 | floor(100 * (0.8 + 0.2*0.5)) = 90 | 90 ms |
| 2 | 200 | floor(200 * 0.9) = 180 | 180 ms |
| 3 | 400 | 360 | 360 ms |
| 4 | 800 | 720 | 720 ms |
| 5 | 1600 | 1440 | 1440 ms |
| 6 | min(2000, 3200) = 2000 | 1800 | 1800 ms |

The jitter spreads retries of many clients so they do not all retry at the same instant (the thundering herd problem).

**Complexity:** O(1) time and space for each delay.

### Failure classification

The classification is a decision tree over error code, HTTP status, network category, and policy lists. Retryable categories are `TRANSIENT_NETWORK`, `CONNECTION_TIMEOUT`, `RATE_LIMITED`, and `RETRYABLE_HTTP_STATUS`. Policy lists can remove categories through `nonRetryableCategories`. The `Retry-After` header is parsed as either delay-seconds or an HTTP date and clamped to 24 hours.

### Timeout interaction

The HTTP attempt timeout is:

`timeout = min(config.timeoutMs, 30_000, deadlineAt - now)`

If the remaining execution deadline is already zero or less, the attempt fails with `EXECUTION_TIMEOUT` without calling the network.

## 10.7 Idempotency and claiming

### Idempotency hash

`idempotencyHash = SHA-256(canonicalJSON({ workflowId, input }))`

Canonical JSON sorts object keys recursively. Same key + same hash returns the existing execution. Same key + different hash returns 409. The unique partial index on `(tenantId, idempotencyKey)` enforces uniqueness at the database level; the service handles a race by re-reading the existing execution.

### Retry claim update

A due claim is a single MongoDB operation conceptually:

```text
findOneAndUpdate(
  { tenantId, status: "PENDING", nextAttemptAt: { $lte: now } },
  { $set: { status: "CLAIMED", claimId, claimedAt: now, claimExpiresAt: now + ttl } },
  { sort: { nextAttemptAt: 1 } }
)
```

Only one caller can change a document from `PENDING` to `CLAIMED`. Another caller finds no matching document or a different one. If the owner dies, the record stays `CLAIMED` until `claimExpiresAt`. The scheduler finds expired claims and marks them `UNCERTAIN`, creates a DLQ record, and runs failure handling. It does not repeat the call.

### At-least-once, at-most-once, exactly-once

| Delivery model | Meaning | Project position |
| --- | --- | --- |
| At-most-once | Send once; may lose | Not the retry model |
| At-least-once | Retry until acknowledged; duplicates possible | Retry model for HTTP tasks |
| Exactly-once delivery | Hard/impossible end-to-end without receiver cooperation | Not claimed |
| Exactly-once effect | Achieved by receiver idempotency | Only if external service honours `Idempotency-Key` |

## 10.8 Concurrency and performance concepts

| Concept | Meaning | Project behavior |
| --- | --- | --- |
| Synchronous execution | Caller waits for completion | Default `POST /executions` waits for the run |
| Asynchronous execution | Caller gets an immediate acceptance and work continues later | `EXECUTION_AUTO_DRIVE_RETRIES=false` returns `WAITING`; the scheduler continues |
| Thread | OS or runtime execution unit | Worker Threads for sandbox scripts |
| Process | Separate OS process with its own memory | Optional retry worker |
| Concurrent tasks | Tasks overlapping in time | Different HTTP requests and different tenants can overlap in the event loop |
| Parallel tasks in one workflow | Two nodes of the same run at once | Not implemented |
| Race condition | Two writers change shared state unexpectedly | Reduced by atomic compare-and-set, unique indexes, claims |
| Lock | Mechanism to prevent concurrent access | No explicit lock; short-lived claims and CAS |
| Deadlock | Two actors wait on each other | No lock-based waits, so classic deadlock is not possible |
| Resource contention | Actors compete for CPU or DB | Controlled by pool size, sandbox concurrency, scheduler concurrency, rate limits |
| Throughput | Completed work per second | Measured as executions/s in load tests |
| Latency | Time per operation | Measured as HTTP, execution, node, retry, and scheduler delays |

### Rate limiting math

The IP limiter is a fixed-window counter with defaults: 100 requests per 60 seconds per IP. The tenant limiter is keyed by tenant and key: 60 requests per 60 seconds. `express-rate-limit` returns 429 when the count exceeds the maximum and sets `Retry-After`.

### Progress and retry summary formulas

`progress.totalNodes = max(snapshotNodeCount, nodeRecordCount)`
`resolved = completed + skipped + failed`
`percent = total == 0 ? 100 : round(100 * resolved / total)`
`retry.totalRetries = sum(retryCount of every node record)`

## 10.9 Percentile mathematics in analytics

`computePercentileStats` in `backend/src/modules/admin/analytics.repository.js` computes exact interpolated median and p95 with two bounded aggregations: a `$group` for count/average/max and a `$setWindowFields` rank lookup for only the needed ranks.

For `n` samples and percentile `p` in [0, 1]:

`zeroBased = (n - 1) * p`
`low = floor(zeroBased) + 1` (1-based rank)
`high = ceil(zeroBased) + 1`
`fraction = zeroBased - floor(zeroBased)`
`value = x_low + (x_high - x_low) * fraction`

**Example.** Sorted durations `[100, 200, 300, 400, 500]`, `n = 5`.

- Median `p = 0.5`: `zeroBased = 2`, `low = 3`, `high = 3`, value = `x3 = 300`.
- p95 `p = 0.95`: `zeroBased = 3.8`, `low = 4`, `high = 5`, `fraction = 0.8`, value = `400 + (500 - 400) * 0.8 = 480`.

The code applies the same formula to average, median, p95, and max for executions, nodes, retries, and time series. Time-series percentiles use MongoDB `$percentile`. Exact bounded rank lookup avoids loading all rows into application memory.

## 10.10 Actual versus alternative techniques

| Technique | Actual in project | Alternative, not implemented |
| --- | --- | --- |
| Workflow scheduling | Sequential edge walk | Topological parallel scheduler |
| Cycle detection | DFS | Kahn's algorithm |
| State consistency | Single-document CAS | MongoDB multi-document transactions |
| Worker coordination | Atomic claims and lease expiry | Redis locks, etcd, ZooKeeper |
| Messaging | Direct calls and polling | Kafka, RabbitMQ, SQS |
| Saga | Central orchestration | Choreography with events |
| Retry persistence | MongoDB RetryTask | Broker delayed queues |
| Idempotency | Keys, hashes, claims | Transactional outbox and inbox |
| Tracing | In-memory WebSocket pub/sub | Distributed tracing with OpenTelemetry and Kafka |
| Rate limiting | In-memory fixed window | Redis sliding window |
| Tenant isolation | Shared DB + app filters | Database per tenant |
| Sandbox | Worker Thread + `vm` | gVisor or container per script |

---

# 11. Evaluation and Performance Reports

## 11.1 What is measured and how

The project has three measurement sources:

1. **Automated tests:** 157 backend tests and 17 frontend tests. These verify correctness and failure paths.
2. **Committed local load-test reports:** 14 profiles in `load-tests/reports/local/*.json`.
3. **Admin dashboard analytics:** runtime queries over persisted executions, nodes, retries, Sagas, and DLQ for tenant-scoped analytics.

The load tests use a Node runner (`load-tests/run-profile.mjs`) that starts an ephemeral isolated MongoDB through `mongodb-memory-server`, spawns the API as a child process with load-test-only raised rate limits, starts a mock external HTTP server, seeds tenants/workflows, runs k6, analyzes persisted MongoDB outcomes, and writes JSON. It refuses non-local MongoDB URIs and non-load-test database names.

## 11.2 Metrics definitions

| Metric | Definition | How measured |
| --- | --- | --- |
| Submitted executions | `POST /api/v1/executions` requests started by k6 | k6 counter |
| Active executions | VUs currently cycling requests; also persisted overlap | k6 and MongoDB timestamps |
| Executing pipelines | Persisted executions with overlapping `startedAt`/`completedAt` | MongoDB analysis |
| HTTP success rate | Requests with expected HTTP outcome | k6 and persisted outcome match |
| Throughput | Terminal executions per second over the run | Computed from results |
| HTTP latency | Time to complete POST request | k6 p50/p95/p99 |
| End-to-end latency | Request start to persisted completion | Harness analysis |
| Execution latency | `completedAt - startedAt` from execution records | Admin analytics and load analysis |
| Node latency | Node `completedAt - startedAt` | Admin analytics |
| Retry wait | Actual wait between consecutive persisted retry attempts | Admin analytics |
| Scheduler waiting | `RetryTask.nextAttemptAt - lastAttemptAt` | Admin analytics |
| Retry success rate | Retries completed instead of exhausted | Can be derived from retry records and tests; not reported as a single load metric |
| Compensation success rate | Compensations completed vs failed | Tested; failure-heavy load profile records 194 compensated executions |
| Recovery time | Time from restart to ready and to durable retry completion | Recovery scenario |
| API CPU | `%` of one core | `runtime-metrics.js` using process CPU usage |
| API RSS | Resident set size | `runtime-metrics.js` |
| Event loop delay | p95 and max | `runtime-metrics.js` |
| MongoDB command latency | p50/p95/p99 | Command monitoring in load-test mode |
| Pool usage | Max checked out and checkout failures | Metrics |
| WebSocket delivery lag | Time from publish to client receive | WebSocket scenario |
| Concurrency | Peak VUs and peak overlapping active/executing executions | Profile data |

## 11.3 Environment and workload

| Item | Value |
| --- | --- |
| Host | Shared cloud sandbox VM, Linux gVisor kernel, 4 vCPU / 8 GiB RAM |
| Node | v24.22.1 |
| MongoDB | 8.3.16 ephemeral standalone via `mongodb-memory-server`, no replica set |
| k6 | v2.4.0 |
| API | One process, `NODE_ENV=production`, pool size 10, runtime metrics enabled |
| Dataset example (p1000) | 50 tenants x 21 seeded workflows = 1,050 workflows; 4 workflow kinds: delay_short, dag_small, condition, dag_large |
| Rate limits | Raised only for the load run (IP and tenant 100,000/min) so limits do not mask capacity |
| Results scope | Local only, not Atlas and not Render |

## 11.4 Committed profile results

| Profile | VUs or shape | Submitted | Throughput | HTTP p50 / p95 / p99 (ms) | Peak active / executing |
| --- | --- | ---: | ---: | --- | --- |
| baseline | 10 VUs | 228 | 19.40/s | 420.47 / 643.36 / 716.65 | 10 / 10 |
| ramp | 10 to 100 VUs | 638 | 28.95/s | 1,057.17 / 2,658.21 / 3,293.91 | 86 / 78 |
| p100 | 100 VUs | 592 | 34.44/s | 2,520.81 / 4,137.9 / 4,542.33 | 100 / 99 |
| p500 | 500 VUs | 605 | 21.37/s | 22,144.28 / 25,140.93 / 25,533.88 | 493 / 491 |
| p1000 | 1,000 VUs + 1 dashboard VU, 20 s | 1,312 | 32.91/s | 19,795.54 / 27,537.3 / 29,081.7 | 1,000 / 1,000 |
| sustained | 100 VUs, 60 s | 1,735 | 28.25/s | 3,395.8 / 5,341.57 / 6,414.18 | 99 / 99 |
| burst | 0 to 500 VUs | 519 | 22.23/s | 18,437.19 / 20,143.13 / 20,413.67 | 492 / 487 |

### p1000 detailed headline

| Metric | Result |
| --- | --- |
| Submitted attempts | 1,312 |
| HTTP success / expected outcome | 100% / 100% |
| Persisted outcomes | 1,312 COMPLETED; 0 leftover active; 0 DLQ |
| Throughput | 32.91 executions/s |
| End-to-end p50 / p95 | 20,528 / 28,538 ms |
| Execution p50 / p95 | 14,982 / 22,088.1 ms |
| API CPU average / peak | 93.98 / 146.61 (% of one core) |
| API RSS max | 626 MB |
| Event loop delay p95 / max | 39.81 / 149.29 ms |
| MongoDB command p50 / p95 / p99 | 4.7 / 10.3 / 15.6 ms |
| Pool max checked out / checkout failures | 10 / 0 |

### Other profiles

| Profile | Key results |
| --- | --- |
| failure_heavy | 829 submitted; 344 completed, 291 failed, 194 compensated; 485 DLQ records; 100% expected outcomes |
| scheduler | 100 completed; retry wait p95 3,901.35 ms; scheduler lag p95 3,801.35 ms |
| sandbox (2 workers) | 208 completed at 20.45/s |
| sandbox_w8 (8 workers) | 276 completed at 26.98/s |
| sandbox_overload | 20 VUs with 2 workers: 200 concurrency rejections, 200 SANDBOX_FAILURE DLQ records |
| websocket | 100 connections across 5 tenants, 818 events, p95 delivery lag 1 ms, all subscriptions cleaned up |
| recovery | Interrupted forward execution FAILED (`EXECUTION_INTERRUPTED`); waiting retry COMPLETED 1,567 ms after restart; API ready 525 ms after restart |

## 11.5 Interpretation

1. **The synchronous single-process model is the main throughput limit.** Throughput stayed around 19-39 executions/s across mixed profiles even when concurrency rose to 1,000. More concurrent callers mostly waited longer; p95 HTTP latency rose from under 1 s at low load to about 27.5 s at p1000.
2. **MongoDB was not the bottleneck in this setup.** Command latency stayed around 5-16 ms and the pool had zero checkout failures.
3. **CPU was heavily used.** Average CPU near 94% of one core at p1000 shows the single process is CPU-bound on graph execution, JSON handling, persistence, and tracing.
4. **Durable scheduler throughput is low per tenant.** 100 due retries took about 3.8 s of scheduling lag because processing is sequential per tenant.
5. **Sandbox concurrency is a hard capacity limit.** With 2 workers, overload is rejected and creates DLQ records instead of queueing.
6. **Live trace is fast locally.** 818 events to 100 subscribers with p95 lag 1 ms.
7. **Recovery behaves as designed.** Forward work is failed safely; durable waiting retry survives restart.

## 11.6 What is not measured

- No deployment on Render Free or Atlas M0; no cold-start or free-tier sleep measurement.
- No load test above 1,000 concurrent pipelines.
- No long-duration soak test beyond the sustained profile.
- No production multi-tenant noisy-neighbour test.
- No real external service latency or failure profile; the mock service is local.
- No compensation success-rate aggregate across all runs; only the failure-heavy profile summary.
- No measured test coverage percentage; a coverage command exists but no threshold is enforced.
- No browser rendering performance measurements.
- Passing tests and local load results do not prove production reliability.

---

# 12. Testing and Quality Assurance

## 12.1 Test framework and commands

- **Backend:** Node built-in test runner, `node --test --test-concurrency=1`. Script: `npm run test --workspace backend`.
- **Frontend:** Node test runner on pure store/state modules. Script: `npm run test --workspace frontend`.
- **Temporary database:** `mongodb-memory-server` starts a real MongoDB process; tests use an isolated database name and never read `MONGODB_URI`.
- **Mock services:** Integration tests start local HTTP servers for HTTP tasks, compensations, and failure scenarios.

**Result verified for this book on 18 December 2026:**

| Suite | Tests | Suites | Pass | Fail | Skipped | Duration |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Backend | 157 | 25 | 157 | 0 | 0 | about 47.5 s |
| Frontend | 17 | 3 | 17 | 0 | 0 | about 1 s |

## 12.2 Backend integration tests

| File | Purpose and main scenarios |
| --- | --- |
| `backend/tests/integration/tenant-isolation.test.js` | Cross-tenant reads, updates, draft saves, executions, Saga and DLQ access denied; tenant spoofing through header, body, query; repository rejects missing or forged context |
| `workflow-draft.test.js` | Create and save drafts, graph validation errors, cycles, limits, revision conflicts, missing workflow, unknown fields |
| `api-key-auth.test.js` | Key creation, one-time raw key, HMAC verification, malformed/unknown/revoked/expired keys, scope checks, rotation, revocation idempotence, role restrictions |
| `hardening.test.js` | Security hardening: headers, request IDs, body limits, rate limits, error shape, secret redaction, production behavior |
| `execution-saga.test.js` | Forward execution, condition branches, snapshot immutability, idempotency, active-execution lock, Saga success, failure without compensation, reverse compensation, partial compensation, compensation retries, uncertain compensation, cancel |
| `execution-recovery.test.js` | Startup recovery claims, interrupted forward run failed, safe compensation resume, running compensation becomes uncertain, pending retry left to scheduler, concurrent recovery claims, recovery metadata |
| `execution-retry-dlq.test.js` | Retry policy behavior, persisted retry tasks, scheduler claiming, backoff and Retry-After, exhaustion, DLQ creation, inspection, replay, uncertain confirmation, resolution, concurrent claims |
| `execution-sandbox.test.js` | Sandbox script success, failure, compensation of earlier task, limits, concurrency rejection DLQ |
| `execution-trace.test.js` | Trace ticket issuance, single-use consumption, WebSocket connect and subscribe, tenant rejection, event flow, reconnect and snapshot, protocol and limits |
| `admin-dashboard.test.js` | Role permissions, tenant overview, failures pagination, platform views, forbidden access for tenant users and tenant admins, quotas, heatmap and latency fields, cross-tenant denial |
| `worker-role.test.js` | Worker process role starts health endpoints, does not expose API, processes due retries, stops on signal, concurrency behavior |

## 12.3 Backend unit tests

| File | What it validates |
| --- | --- |
| `database-foundation.test.js` | Missing connection errors, invalid config, verified tenant context immutability and rejection of forged contexts, tenant-scoped repository rejection |
| `database-hardening.test.js` | Repository field protections and connection/config validation edge cases |
| `execution-state-machine.test.js` | Every allowed and forbidden execution and Saga transition |
| `graph-structure.test.js` | Structural readiness rules |
| `workflow-graph-validation.test.js` | Node and edge validation, cycles, branch handles, limits, normalization |
| `retry-policy.test.js` | Policy parsing bounds, classification, backoff, jitter, Retry-After, total budget |
| `retry-scheduler-concurrency.test.js` | Scheduler concurrent workers do not process the same tenant retry twice; claim behavior |
| `sandbox.test.js` | Script validation, limits, timeout, concurrency cap, safe output |
| `security-helpers.test.js` | Token extraction, safe config helpers, secret redaction |
| `ssrf-protection.test.js` | Blocking loopback, private, link-local, metadata, IPv4-mapped IPv6, DNS-resolved private addresses, allowing private only when configured |
| `trace-protocol.test.js` | Envelope creation, sanitization, protocol constants, ticket behavior |
| `admin-rbac.test.js` | Role normalization, permission mapping, platform admin check |
| `api-key-crypto.test.js` | Key parse and generation, HMAC verification, timing-safe checks, malformed input |

## 12.4 Frontend tests

| File | Scenarios |
| --- | --- |
| `frontend/tests/workflow-editor.test.js` | Node types, config, connections, undo/redo, delete, duplicate edge and cycle rejection, auto-layout, JSON export/import, structure readiness separate from draft validity, revision conflict handling |
| `frontend/tests/execution-trace.test.js` | Starting runs, REST reconciliation, live trace state, retry/uncertain/DLQ event handling, deduplication |
| `frontend/tests/admin-dashboard.test.js` | Dashboard state reducer, ranges, role-based view allowance, formatting, quota percentages |

## 12.5 Important reliability scenarios and what they prove

| Scenario | Test evidence | What it proves |
| --- | --- | --- |
| Tenant A tries to read Tenant B workflow/execution/Saga/DLQ | `tenant-isolation.test.js`, `admin-dashboard.test.js` | API scoping blocks cross-tenant access; returns 404/403 |
| Tenant spoofing header/body/query | `tenant-isolation.test.js` | Client cannot choose another tenant |
| Invalid workflow (cycle, bad branch, bad config) | `workflow-graph-validation.test.js`, `workflow-draft.test.js` | Bad graph cannot be saved or executed |
| Task failure after earlier success | `execution-saga.test.js` | Reverse compensation runs; earlier step compensated |
| Compensation failure | `execution-saga.test.js` | Saga `PARTIALLY_COMPENSATED`; execution `FAILED`; attempts persisted |
| Uncertain external outcome | `execution-recovery.test.js`, `execution-retry-dlq.test.js` | No automatic repetition; `UNCERTAIN` and DLQ |
| Retry success and exhaustion | `execution-retry-dlq.test.js`, `retry-policy.test.js` | Persisted retries, backoff, DLQ creation |
| Duplicate execution request | `execution-saga.test.js` | Same idempotency key and input returns existing; different input conflicts; active lock blocks duplicate |
| Restart during forward run | `execution-recovery.test.js` | Run marked `EXECUTION_INTERRUPTED`, not re-run |
| Restart during compensation | `execution-recovery.test.js` | Safe compensation resumed; running compensation becomes uncertain |
| Two retry workers compete | `retry-scheduler-concurrency.test.js` | Only one claims each due retry |
| Sandbox overload | `execution-sandbox.test.js`, `sandbox.test.js` | Concurrency cap rejects and creates DLQ |
| Worker role isolation | `worker-role.test.js` | Worker has only health routes and scheduler |
| Production config errors | `hardening.test.js` and smoke test report | Missing pepper or URI exits 1 without leaking secrets |

## 12.6 Gaps in testing

- The UI was not tested in a real browser (no Playwright/Cypress) and was not visually reviewed.
- No test runs against a real MongoDB replica set or Atlas.
- Change Streams have no tests because the feature does not exist.
- No formal property-based or fuzz tests.
- No chaos test that kills MongoDB during a write.
- No long-running soak or memory-leak test beyond the sustained load profile.
- No coverage threshold is enforced.
- No test for Kubernetes or Compose runtime behavior.

---

# 13. All Project Limitations

This chapter lists real limitations. For each item it states what it means, why it exists, how it affects the project, whether it is present, whether it is addressed, and how to improve it.

## 13.1 Distributed systems limitations

| Limitation | Meaning and cause | Present? | Effect | Addressed? | Improvement |
| --- | --- | --- | --- | --- | --- |
| Single execution process | New runs execute synchronously in one API process | Yes | API is a single point of failure; throughput limited to about 19-39 runs/s locally | Partly: retries moved to worker role | Add durable execution queue with leases and execution workers |
| No network partition handling | Application does not detect or route around MongoDB partitions | Yes | DB outage causes errors until driver reconnects | Driver reconnect only | Health checks, alerts, secondary reads if needed |
| No service discovery | External URLs are fixed in workflow config | Yes | Changing endpoints requires editing workflows | No | Service registry or connector layer |
| No message broker | No Kafka, RabbitMQ, Redis, SQS | By design | No durable event bus, no decoupled workers for new runs | In-process trace and polling | Add broker only if budget allows |
| No distributed tracing | Trace events are per process, not correlated across services | Yes | Harder to debug multi-service chains | Request IDs and local logs | OpenTelemetry spans and trace context propagation |
| No consensus | No Raft/Paxos; relies on MongoDB | Yes | Depends on database availability | MongoDB handles replication | Use managed replica set; app does not need consensus |
| Split worker trace gap | Worker-emitted trace events stay in the worker process | Yes | API subscribers do not see live retries run by worker | Durable state is in MongoDB | Shared pub/sub only with a broker or Redis |

## 13.2 Multi-tenancy limitations

| Limitation | Meaning and cause | Present? | Effect | Addressed? | Improvement |
| --- | --- | --- | --- | --- | --- |
| Shared database and tables | All tenants share one database and collections | Yes | A query bug could leak data; DB admin sees all | Verified context, repository, indexes, tests | Optional per-tenant encryption or database-per-tenant for large customers |
| No database row security | MongoDB does not enforce tenant filters | Yes | Application code is the only API boundary | Shared repository factory | Add static checks and query audit monitoring |
| Noisy neighbour | One tenant can consume shared CPU, DB, and sandbox capacity | Yes | One tenant's load slows others | Rate limits per IP/tenant; quotas displayed only | Enforce quotas and fair-use backpressure |
| Quotas display only | `quota` values are not enforced | Yes | A tenant can exceed configured limits | Dashboard shows ratios | Add checks before create/execute/retry |
| Tenant suspension | A suspended tenant is blocked at key verification | Yes | Existing keys stop working | Implemented | Add admin reactivation workflow |
| Tenant self-service | No public tenant creation | Yes | Provisioning needs a CLI with DB access | Provisioning script | Add secure onboarding service |

## 13.3 Workflow limitations

| Limitation | Meaning and cause | Present? | Effect | Addressed? | Improvement |
| --- | --- | --- | --- | --- | --- |
| No parallel branches | Engine follows one path; no fan-out/fan-in | Yes | Cannot model concurrent steps | Not addressed | Topological level scheduler and join nodes |
| No publishing/versions | Executions snapshot the saved draft as `draft:<revision>` | Yes | Draft edits affect future runs; no immutable release | Snapshot per run protects running executions | Add workflow versions and publish endpoint |
| Limited expression language | Only `path operator literal`; no AND/OR, functions, or arithmetic | Yes | Complex conditions need split nodes | Custom parser for safety | Extend grammar carefully without `eval` |
| No loop support | Cycles are rejected | Yes | Retry loops must be modelled with task retry | Intentional safety | Add bounded loop node with counters |
| Trigger types not wired | Schema accepts manual, webhook, schedule; only manual is executable | Yes | No automatic starts | Partial | Add authenticated webhook and scheduler |
| No Change Streams | No listener on MongoDB changes | Yes | Cannot react to data changes | Not implemented | Watch with resume tokens and tests |
| Shared input only | Every node reads the same execution input; output is not chained | Yes | Steps cannot transform data for later steps | Output stored for audit only | Add typed data mapping between nodes |
| Node limits | 100 nodes and 250 edges by default | Yes | Very large graphs rejected | Configurable with hard caps | Raise caps with pagination and scheduling |
| Timeout cap | Execution default 30 s, max 300 s | Yes | Long human or batch processes cannot run | Bounded | Durable waits and external signals |
| Editor config gap | Task config is a plain text field in UI; structured HTTP config must come from API/import | Yes | Harder to author HTTP tasks in the browser | Validation on server | Structured forms for URL, method, headers, retry, compensation |

## 13.4 Saga limitations

| Limitation | Meaning and cause | Present? | Effect | Addressed? | Improvement |
| --- | --- | --- | --- | --- | --- |
| Best-effort compensation | No ACID rollback across services | Yes, by design | Compensation can fail or be partial | Persisted attempts, DLQ, partial state | Outbox pattern, manual reconciliation |
| Irreversible operations | Some business actions cannot be undone | Yes | Author must design compensations carefully | No handler could be `noop` | Policy checks and approval steps |
| Compensation of local actions | `delay`, `send_email`, `transform` have no automatic undo | Yes | Only explicit configured compensation runs | Config supports any allowed handler | Add action-specific default compensations |
| Compensation order for branched graphs | Reverse step order works for linear paths | Branched graphs cannot exist in parallel, so path is linear | Future parallel branches need partial-order compensation | Documented | Dependency-aware compensation order |
| External idempotency dependency | Duplicate effects possible if service ignores `Idempotency-Key` | Yes | Response loss + retry may repeat | Header sent; uncertain outcomes not repeated | Provider-side idempotency and reconciliation |
| No manual compensation retry API | Recovery resumes only on startup | Yes | Operator cannot trigger safe resume directly | DLQ replay starts a new run | Add audited compensation resume endpoint |
| Uncertain outcomes need humans | UNCERTAIN steps are not repeated | Yes, by design | Some cases wait for operator | DLQ confirmation flow | Build an operator reconciliation workflow |

## 13.5 Performance limitations

| Limitation | Meaning | Present? | Effect | Improvement |
| --- | --- | --- | --- | --- |
| Synchronous API | Caller waits for run completion | Yes | Long runs hold connections and increase latency | Async start plus polling; durable queue |
| Single API replica | In-memory rate limits, tickets, recovery, trace routing | Yes | Cannot horizontally scale API safely | Shared stores and distributed leases |
| Polling retry scheduler | Polls every 1 s, sequential per tenant | Yes | Up to batch-size retries per tenant per poll; measured p95 lag ~3.8 s for 100 retries | Priority queue or per-record delay scheduling |
| Single process CPU | Node event loop handles everything | Yes | CPU-bound around 1 core; p95 latency grows under load | Multiple API/execution workers |
| Sandbox rejection | Over concurrency cap requests are rejected, not queued | Yes | Load spikes create DLQ items | Bounded sandbox queue with backpressure |
| Small DB pool | Default 10 | Yes | Designed for one process | Raise or separate pools per role if needed |
| Cold start on free tier | Render Free sleeps after 15 idle minutes | Yes (target) | About one minute delay for first request | Paid instance or keep-alive, subject to budget |
| Free tier storage | Atlas M0 512 MB and ~100 ops/s | Yes (target) | Large history can fill storage | Retention policy, archiving |
| Large history growth | No TTL or cleanup for executions/events | Yes | Database grows indefinitely | TTL indexes or scheduled retention |

## 13.6 Application limitations

| Limitation | Meaning | Present? | Effect | Improvement |
| --- | --- | --- | --- | --- |
| No human login | Only API keys; no username/password or SSO | Yes | Anyone with a tenant key acts as the tenant | Add user accounts and sessions |
| Limited authorization model | Scopes plus three roles; no per-resource ACLs | Yes | Coarse control | Fine-grained RBAC/ABAC |
| Key in memory only | Refresh clears browser key | Yes | User re-enters key | Secure session with HttpOnly cookie |
| No key migration tool | Changing `API_KEY_PEPPER` invalidates existing keys | Yes | Rotating pepper needs re-issuance | Multi-pepper verification pipeline |
| Sandbox not hostile-code boundary | `node:vm` in Worker Thread is not a strong security sandbox | Yes | Only trusted tenant operators should write scripts | Container/gVisor isolation |
| SSRF DNS rebinding window | DNS check happens before fetch; rebinding can occur between them | Yes | Narrow TOCTOU risk | Pin resolved IP or egress proxy |
| No redirect following | HTTP tasks never follow redirects | Yes | Some APIs need direct URLs | Safe redirect handling with revalidation |
| No response body storage | HTTP task stores only status, duration, attempts | Yes | Later steps cannot use response data | Add mapped output fields with size and secret limits |
| No real email | `send_email` is a simulation | Yes | Not a complete notification feature | Integrate email provider |
| No backups automation on free tier | Only manual `mongodump` | Yes | Data loss risk | Scheduled backup to free object storage or paid plan |
| Free instance not for production | No uptime guarantee | Yes | Suitable for project demo, not SLA workloads | Funded infrastructure |
| UI visual verification missing | Build and state tests only | Yes | Visual bugs may exist | Browser E2E tests and manual review |
| No pagination on node/Saga lists | Node list bounded by 100-node graph; Saga steps bounded | Low risk | Large graphs need caps | Pagination if limits grow |

## 13.7 Research and evaluation limitations

| Limitation | Meaning | Present? | Effect | Improvement |
| --- | --- | --- | --- | --- |
| Local mock workload | External calls hit a local mock server | Yes | Real network latency and failures not represented | Test with real sandbox service or injectable delay/failure proxy |
| Shared VM variance | Repeated runs vary (baseline about 19-54/s) | Yes | Results are single samples | Dedicated benchmark host, multiple repeats, confidence intervals |
| Only up to 1,000 concurrent pipelines | Higher loads not tested | Yes | Scalability beyond p1000 unknown | Test 2,000+ after execution worker changes |
| No real Atlas results | Ephemeral local MongoDB used | Yes | Atlas latency and limits unmeasured | Staging test on Atlas M0 |
| No comparison baseline against other engines | No Camunda/Temporal benchmark | Yes | Cannot claim relative speed | Fair benchmark with same workloads |
| No coverage measurement reported | Command exists only | Yes | Unknown line coverage | Measure and publish coverage |
| Engineering, not novel research | No new algorithm proposed | Yes | Contribution is integration | Be honest; extend with research question if required |

---

# 14. Future Scope

## 14.1 Realistic next steps (short term)

| Improvement | What it is | Limitation solved | How to implement | Modules to modify | Benefits | Challenges |
| --- | --- | --- | --- | --- | --- | --- |
| Enforce tenant quotas | Reject or delay work above configured limits | Noisy neighbour; display-only quotas | Check counts before create/execute/retry; return 429 or 409 with typed error | `execution.service.js`, `workflow.service.js`, `retry.repository.js`, `admin` | Fair use of shared DB | Counting consistency under concurrency; clear client messaging |
| Structured task config forms | Dedicated UI fields for URL, method, timeout, retry, compensation | Editor cannot build HTTP tasks fully | Add fields to `ConfigPanel.jsx` and serializers into `data.config` | Frontend canvas/config and validation | Usable editor without API/import | More UI complexity and validation parity |
| Async execution start | Return 202 + execution ID and run in background | Sync request holds connection; cannot cancel RUNNING | Persist PENDING, enqueue a durable execution task, return immediately, worker executes with lease | `execution.service.js`, `execution.routes.js`, new queue, worker role | Better latency and cancellation | Durable lease design, worker crash recovery |
| Durable execution queue and leases | Queue records for PENDING runs with atomic claim and lease expiry | Single-process execution limit | Add `executiontasks` collection; workers claim and resume; use heartbeat/lease renewal | New module, `server.js`, `execution.engine.js` | Horizontal execution scale and multi-replica API | At-least-once execution and idempotency at node boundaries |
| Webhook and schedule triggers | Start workflows on external events/time | Trigger types are decorative | Add authenticated webhook route with per-workflow secret; add scheduler worker for cron expressions | New trigger module, `workflow.model.js`, `app.js` | Real automation | Replay protection, auth, rate limits |
| Workflow publishing and versions | Immutable published versions | Draft snapshot only | Add `workflowversions` collection; publish endpoint validating structure; execute published version | Workflow module, execution start | Safe change management | Version migration and storage growth |
| TTL and retention | Delete or archive old records | Unbounded DB growth | TTL indexes or scheduled cleanup worker with tenant policy | Models, new retention job | Lower storage on M0 | Audit requirements vs deletion |
| Compensation resume API | Operator-triggered safe resume | Recovery only at startup | Add endpoint that calls `compensate` from safe persisted states with audit metadata | `execution.service.js`, controller, routes | Faster incident repair | Duplicate side-effect risk; confirmation controls |

## 14.2 Intermediate improvements

| Improvement | Why needed | Implementation sketch | Challenges |
| --- | --- | --- | --- |
| Parallel branches and joins | Real workflows need fan-out/fan-in | Add `branch`/`join` node types or multiple outgoing edges; compute topological levels; run independent nodes concurrently; store per-branch state; define compensation partial order | Concurrency control on node records, deterministic compensation order, higher DB load |
| Bounded sandbox queue | Avoid DLQ on burst overload | Queue tasks with max wait and tenant fair share | Backpressure, memory limits |
| Dead-letter prioritization and assignment | Operators need triage | Add priority, assignee, tags to DLQ records | Schema and API changes |
| Role management API | Provision admins without CLI | Admin-only key role change with audit | Privilege escalation protection |
| User accounts and sessions | Secure browser use | User collection, password hashing or OIDC, HttpOnly cookies, CSRF | Bigger security surface |
| Distributed rate limits | Multi-replica API | Redis or MongoDB-backed limiter | Adds dependency; zero-cost constraint |
| Shared trace fan-out | Split worker/API live trace | Broker or Redis pub/sub, or API-subscribed worker stream | New infrastructure |
| Better observability | Production debugging | OpenTelemetry, Prometheus, health dashboards, alerts | Cost and operations |
| Retention of response data | Output chaining | Allowlisted response JSON with size cap and redaction | Data leakage and storage |
| Node connectors | Avoid raw HTTP authoring | Typed connectors for common services with auth secrets stored separately | Secret management |

## 14.3 Advanced research possibilities

| Idea | What it is | Why it is research-level | Challenges |
| --- | --- | --- | --- |
| Adaptive retry policies | Learn backoff and retryability from observed failure patterns per service | Requires online learning and safety guarantees | Model drift, unpredictable external services |
| Automated compensation synthesis | Suggest compensations for API operations from OpenAPI specs | Semantic mapping is hard | Irreversible operations, correctness proof |
| Formal verification of Saga safety | Prove no duplicate unsafe compensation under crashes | Requires formal model of external effects | State space, abstraction |
| Multi-tenant performance isolation | Hard CPU and DB quotas under one M0 cluster | Needs scheduling and storage controls | Fairness, overhead |
| Durable execution with event sourcing | Rebuild state from an append-only log | Compaction, versioning, replay cost | Storage and migration |
| Exactly-once effect gateway | A side-effect proxy enforcing deduplication for non-idempotent services | Needs receiver or proxy participation | Coverage gaps |
| Distributed workflow placement | Place tasks near data or tenant region | Policy and data sovereignty | Latency, consistency |
| AI-assisted workflow optimization | Recommend graph simplification or retry settings | Evaluation and explainability | Hallucination risk, trust |

## 14.4 Technologies that could be added later (not now)

- **Message broker:** Kafka, RabbitMQ, or a cloud queue for durable task dispatch. It is not used now.
- **Redis:** shared cache, rate-limit store, locks, or trace pub/sub. It is not used now.
- **Kubernetes runtime:** manifests exist, but no cluster is running them now.
- **OpenTelemetry:** distributed traces and metrics. Not used now.
- **Container isolation for sandbox:** gVisor, Firecracker, or separate pods. Not used now.
- **Workflow DSL:** YAML or BPMN import/export. Not used now.

---

# 15. Complete Development Journey

The repository has 17 commits. The list below comes from `git log`. It is the actual visible history.

| Order | Commit | Summary |
| --- | --- | --- |
| 1 | `c3cbabb` | Initial cloud project |
| 2 | `e3aacdf` | Import cloud project files |
| 3 | `af54e6b` | Initialize project scaffold and architecture docs |
| 4 | `153c200` | docs: finalize zero-cost system architecture |
| 5 | `ce59f7b` | feat(week1): implement tenant-isolated MongoDB foundation |
| 6 | `889684e` | feat(week1): implement visual DAG workflow canvas |
| 7 | `4413c83` | feat(week1): implement secure tenant API middleware |
| 8 | `5e9cc6b` | feat(week1): harden and enhance workflow platform |
| 9 | `9f18028` | feat(week2): implement state machine and saga orchestration |
| 10 | `71b392f` | fix(week2): harden execution and saga recovery |
| 11 | `35cc6ed` | feat(week3): implement isolated transformation sandbox |
| 12 | `da7dcd3` | feat(week3): add live websocket execution tracing |
| 13 | `1ab7c4c` | feat(week3): implement durable retries and dead letter queue |
| 14 | `a4e308d` | feat(week4): add tenant administration and analytics dashboard |
| 15 | `dfff945` | test(week4): add concurrent workflow stress benchmarks |
| 16 | `0918b4c` | feat(week4): containerize workflow engine and prepare worker deployment |
| 17 | `fbcb089` | chore(release): finalize production deployment and project documentation |

Counting the listed lines gives 17 entries (the log showed 17 commits). The sequence shows the real development order.

## 15.1 Initial setup and architecture

The first commits imported a cloud project and set up the scaffold. Architecture documents defined a **zero-cost target**: one free web service, one free MongoDB cluster, no Redis, no paid brokers. This constraint shaped almost every design choice: in-memory rate limits, polling scheduler, API-key auth instead of a user service, and one-process execution.

## 15.2 Week 1: foundation

**Database foundation.** Implemented MongoDB connection, models, tenant context WeakSet, tenant-scoped repositories, and tenant-leading indexes. Tests checked that plain objects cannot become tenant contexts.

**Visual editor.** Built the React Flow canvas with four node types, branch handles, validation, undo/redo, auto-layout, and JSON import/export.

**Secure API and middleware.** Added API keys with HMAC-SHA256 and server pepper, timing-safe comparison, scopes, tenant spoof rejection, IP and tenant rate limits, Helmet, CORS, request IDs, and error shaping.

**Hardening.** Added graph cycle detection, parser limits, safe config allowlists, and tests. Later weeks added the server execution boundary.

## 15.3 Week 2: execution and Saga

**State machine.** Added execution statuses and transition tables, atomic transitions in the repository, node execution records, execution events, immutable workflow snapshots, idempotency keys, and active-execution lock.

**Engine.** Implemented sequential graph walk, condition evaluation, HTTP task handling with URL checks and timeouts, and safe node preparation.

**Saga.** Added Saga records, forward step tracking before side effects, compensation handlers `http_request` and `noop`, reverse-order compensation, attempt history, and partial/uncertain states.

**Hardening and recovery.** Added startup recovery with claims, recovery of safe compensation, handling of interrupted forward steps as failed for review, `UNCERTAIN` handling, and tests for recovery races.

## 15.4 Week 3: reliability, sandbox, tracing, and DLQ

**Sandbox.** Implemented Worker Thread execution with restricted `vm`, time/memory/size/concurrency limits, script validation, and safe serialization.

**Tracing.** Added ticket-based WebSocket authentication, in-process publisher keyed by tenant and execution, protocol messages, limits, heartbeats, and reconnect reconciliation.

**Durable retries and DLQ.** Added policy validation with hard bounds, failure classification, exponential backoff with jitter, `Retry-After` parsing, persisted retry tasks, atomic claims, expired claim handling, DLQ records, replay and resolve APIs, and the retry scheduler.

## 15.5 Week 4: administration, analytics, stress tests, and deployment preparation

**Admin dashboard.** Added roles and permissions, tenant and platform analytics, quotas (display only), failure heatmaps, breakdowns, latency summaries with exact percentiles, and the React dashboard.

**Stress tests.** Built 14 k6/Node profiles. Measured up to 1,000 concurrent executing pipelines locally on a 4 vCPU VM. Recorded throughput, latency, CPU, memory, event loop delay, DB latency, sandbox overload, WebSocket lag, and restart recovery.

**Deployment preparation.** Added multi-stage Dockerfile, Docker Compose with mongo/api/worker, worker role in `server.js`, Kubernetes manifests, Render Blueprint, deployment docs, health checks, and a non-deploying Docker build step in CI.

**Release and documentation.** Finalized README, final project report, security review, failure recovery guide, operations runbook, performance report, and OpenAPI document. Fixed a real SSRF egress issue and the production frontend localhost default. The final verification reported 157 backend tests and 17 frontend tests passing, a successful frontend production build, a production-mode smoke test, and zero dependency audit findings.

## 15.6 Key design decisions and why they were made

| Decision | Reason | Consequence |
| --- | --- | --- |
| Shared MongoDB with tenant column | Lowest cost on Atlas M0 | Application must enforce isolation; tested heavily |
| Verified context in WeakSet | Prevent forged tenant objects | Some extra ceremony in every layer |
| MongoDB instead of SQL | Flexible graph JSON, free tier, atomic find-and-modify | No joins, no multi-doc ACID by default |
| Single API process | Zero-cost, simple rate limits and tracing | Limited throughput and single point of failure |
| Synchronous start | Simple correct behavior and easy demonstration | Long requests and no running cancel |
| Snapshot on execution start | Draft can change without altering a run | No published versions yet |
| Explicit compensation config | Avoid arbitrary code execution | Workflow author must define undo calls |
| Persist forward step before side effect | Recovery knows what was attempted | More writes per step |
| Best-effort compensation | Cross-service atomicity is impossible without protocol support | Partial states need operators |
| Uncertain outcomes never auto-repeat | Avoid duplicate external effects | Some cases require human review |
| Worker role only for retries | DB claims allow safe multi-process retry | No distributed execution of new runs |
| API keys instead of user login | Time budget and zero cost | Key management burden; no human accounts |
| In-memory tracing and rate limits | No Redis | Must keep one API replica |
| `vm` sandbox in Worker Thread | Zero dependencies and bounded resources | Not a hostile-code boundary |

## 15.7 Current implementation status

| Area | Status |
| --- | --- |
| Tenant isolation | Implemented and tested |
| Visual editor | Implemented; build and state tested; not visually reviewed in the final phase |
| Workflow validation | Implemented and tested |
| Execution engine | Implemented and tested; sequential only |
| Saga compensation | Implemented and tested; best effort |
| Retries and DLQ | Implemented and tested; polling scheduler |
| Recovery | Implemented and tested for restart scenarios |
| Sandbox | Implemented and tested with documented limits |
| Live tracing | Implemented and tested |
| Admin dashboard | Implemented; API and state tested |
| Docker, Compose, Kubernetes | Prepared, not run here |
| Live deployment | Not done |
| Event triggers, Change Streams, publishing, parallel execution, quotas enforcement, human login | Not implemented |

---

# 16. Complete Diagram Set

This chapter collects the full diagram set. Earlier chapters contain the high-level architecture diagram (Chapter 3), the Saga flow, the recovery flow, the state machine, the execution sequence, the startup flow, the entity relationship diagram, and the complete end-to-end flowchart (Chapter 4). This chapter provides the **master diagram** and the remaining focused diagrams. Each diagram reflects the real implementation. Mermaid code blocks render in any Mermaid-capable Markdown viewer.

## 16.1 Master project workflow diagram

```mermaid
flowchart TD
    S0(["Application startup"]) --> S1["server.js imports validated env"]
    S1 --> S2{"MONGODB_URI present?"}
    S2 -->|"no"| E0["Exit 1 with safe log"]
    S2 -->|"yes"| S3["connectDatabase: connection + 9 models + indexes"]
    S3 --> S4{"PROCESS_ROLE"}
    S4 -->|"worker"| W0["Start worker health server + retry scheduler"]
    S4 -->|"all or api"| S5["createApp: Express middleware + routes"]
    S5 --> S6["Startup recovery: claim active executions"]
    S6 --> S7["Start HTTP server + attach WebSocket trace gateway"]
    S7 --> S8["If all: start retry scheduler"]
    S8 --> F0(["Frontend initialization"])
    F0 --> F1["React mounts App, routes load"]
    F1 --> F2["User sets API key in memory"]
    F2 --> F3["Blank API key -> no Authorization header -> 401"]
    F3 --> T0["Tenant identification"]
    T0 --> T1["Parse Bearer key, load ApiKey + Tenant"]
    T1 --> T2{"Valid hash, active tenant, not expired?"}
    T2 -->|"no"| T3["401 generic auth failure"]
    T2 -->|"yes"| T4["createVerifiedTenantContext(tenantId)"]
    T4 --> T5{"Client X-Tenant-Id/body/query conflicts?"}
    T5 -->|"yes"| T6["403 tenant isolation error"]
    T5 -->|"no"| T7{"Scope or permission present?"}
    T7 -->|"no"| T8["403 forbidden"]
    T7 -->|"yes"| WF0["Workflow creation"]
    WF0 --> WF1["User builds Trigger, Task, Condition, End graph"]
    WF1 --> WF2["Validate Workflow: client checks"]
    WF2 --> WF3{"Client graph valid?"}
    WF3 -->|"no"| WF4["Show issues in ValidationPanel"]
    WF4 --> WF1
    WF3 -->|"yes"| WF5["Save Draft: server validateDraftGraph"]
    WF5 --> WF6{"Server validation + cycle check pass?"}
    WF6 -->|"no"| WF7["422 with issues; draft not saved"]
    WF6 -->|"yes"| WF8{"draftRevision matches?"}
    WF8 -->|"no"| WF9["409 conflict; Reload latest"]
    WF8 -->|"yes"| WF10["Store draft; increment revision"]
    WF10 --> EX0["Workflow execution: POST /api/v1/executions"]
    EX0 --> EX1["Validate body, tenant active, workflow exists"]
    EX1 --> EX2{"Draft valid and structure ready?"}
    EX2 -->|"no"| EX3["422 not executable"]
    EX2 -->|"yes"| EX4{"prepareWorkflow node configs valid?"}
    EX4 -->|"no"| EX3
    EX4 -->|"yes"| EX5{"Idempotency key existing?"}
    EX5 -->|"same hash"| EX6["200 return existing execution"]
    EX5 -->|"different hash"| EX7["409 idempotency conflict"]
    EX5 -->|"none"| EX8["Insert execution PENDING + snapshot + nodes + Saga"]
    EX8 --> EX9{"Unique activeLock or key conflict?"}
    EX9 -->|"yes"| EX10["409 ACTIVE_EXECUTION_EXISTS / conflict"]
    EX9 -->|"no"| EX11["Engine: RUNNING at trigger"]
    EX11 --> EX12["Select next reachable node"]
    EX12 --> EX13{"Condition node?"}
    EX13 -->|"yes"| EX14["Evaluate expression -> true or false edge"]
    EX13 -->|"no"| EX15["Exactly one outgoing edge"]
    EX14 --> EX16["Task or control node executes"]
    EX15 --> EX16
    EX16 --> EX17{"Attempt succeeded?"}
    EX17 -->|"yes"| EX18["Mark node + Saga step COMPLETED; trace"]
    EX18 --> EX19{"Next node?"}
    EX19 -->|"yes"| EX12
    EX19 -->|"no"| EX20["Skip unexecuted nodes; Saga COMPLETED; execution COMPLETED"]
    EX17 -->|"task failed"| EX21["Classify failure"]
    EX21 --> EX22{"Retry allowed and attempts remain?"}
    EX22 -->|"yes"| EX23["Persist RetryTask; node RETRY_SCHEDULED; execution WAITING"]
    EX23 --> EX24{"Inline auto-drive?"}
    EX24 -->|"yes"| EX25["Sleep backoff, claim retry, RUNNING, retry node"]
    EX25 --> EX16
    EX24 -->|"no"| EX26["Scheduler later claims due retry and resumes node"]
    EX26 --> EX16
    EX22 -->|"no, exhausted or permanent"| EX27["Retry EXHAUSTED; node FAILED; Saga step FAILED; DLQ OPEN"]
    EX17 -->|"control node failed"| EX28["Node FAILED; no retry"]
    EX27 --> EX29["handleFailure: skip pending nodes"]
    EX28 --> EX29
    EX29 --> EX30{"Completed compensatable steps?"}
    EX30 -->|"no"| EX31["Saga FAILED; execution FAILED; compensation NOT_REQUIRED"]
    EX30 -->|"yes"| EX32["Saga COMPENSATING; execution COMPENSATING"]
    EX32 --> EX33["Compensate completed steps in reverse order"]
    EX33 --> EX34{"All compensation succeeded without uncertainty?"}
    EX34 -->|"yes"| EX35["Saga COMPENSATED; execution COMPENSATED"]
    EX34 -->|"no"| EX36["Saga PARTIALLY_COMPENSATED; execution FAILED"]
    EX20 --> P0["Database persistence of final state"]
    EX31 --> P0
    EX35 --> P0
    EX36 --> P0
    P0 --> P1{"Write succeeded?"}
    P1 -->|"no"| P2["Typed DB error; recovery or operator inspects"]
    P1 -->|"yes"| R0["API response with execution JSON"]
    R0 --> R1["Frontend trace panel loads execution, nodes, Saga"]
    R1 --> R2["Request ticket; connect WebSocket; reconcile REST"]
    R2 --> R3["Admin dashboard aggregates stored records"]
    R3 --> R4(["Final results, history, analytics"])
```

## 16.2 Focused diagrams

### Diagram 1: System architecture

Refer to Chapter 3.1 for the full diagram. In one line: Browser (React, Axios, WebSocket) -> Express API (middleware, routes, services, engine, Saga, scheduler) -> MongoDB; optional worker process shares MongoDB for retry scheduling.

### Diagram 2: Multi-tenant architecture

```mermaid
flowchart TB
    subgraph Shared["Shared application"]
        API["One Express API process"]
        ENG["One execution engine"]
        DB["One MongoDB database: workflow_engine"]
        COL["Shared collections with tenantId on every owned document"]
    end
    T1["Tenant A keys + workflows + executions"] --> API
    T2["Tenant B keys + workflows + executions"] --> API
    T3["Tenant C keys + workflows + executions"] --> API
    API --> ENG --> DB --> COL
    COL -->|"filter { tenantId: A }"| TA["Tenant A rows only"]
    COL -->|"filter { tenantId: B }"| TB["Tenant B rows only"]
    COL -->|"platform_admin bounded query"| PL["Cross-tenant aggregate"]
```

**Explanation.** Many tenants use the same process and database. The only separator inside the database is `tenantId`, applied by repositories and indexes. The platform admin path is explicit and role-checked.

### Diagram 3: Tenant identification and isolation

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant K as apikeys
    participant T as tenants
    participant R as Repository
    participant D as MongoDB

    C->>A: Authorization: Bearer wfk_keyId_secret
    A->>A: extractBearerToken + parseApiKey
    A->>K: findByKeyIdForAuth(keyId) select +secretHash
    K-->>A: key record
    A->>A: HMAC-SHA256(secret, pepper) + timingSafeEqual
    A->>A: Check pepperVersion, revokedAt, expiresAt
    A->>T: findById(record.tenantId)
    T-->>A: active tenant
    A->>A: createVerifiedTenantContext(tenantId) into WeakSet
    A->>A: reject mismatched X-Tenant-Id/body/query
    A->>A: requireScope / requirePermission
    A->>R: operation(context, ...)
    R->>R: requireTenantContext(context) -> tenantId
    R->>D: find({ tenantId, ...filters })
    D-->>R: only that tenant's rows
```

### Diagram 4: Workflow definition and execution

```mermaid
flowchart LR
    D["Saved draft JSON: nodes + edges + viewport"] --> V["validateDraftGraph + findCycles"]
    V --> ST["validateWorkflowStructure"]
    ST --> P["prepareWorkflow: validate every node config"]
    P --> SN["Immutable snapshot + SHA-256 hash"]
    SN --> E["Execution record PENDING"]
    E --> T["Trigger node"]
    T --> C{"Condition?"}
    C -->|"true"| B1["True branch node"]
    C -->|"false"| B2["False branch node"]
    B1 --> N["Next node until end"]
    B2 --> N
    N --> END["End node -> execution COMPLETED"]
```

### Diagram 5: Task scheduling and dependency resolution

```mermaid
flowchart TD
    A["Engine builds nodeById and outgoingBySource maps"] --> B["currentNodeId = trigger.id"]
    B --> C{"currentNodeId null?"}
    C -->|"yes"| Z["Finish execution"]
    C -->|"no"| D{"Already executed or missing?"}
    D -->|"yes"| X["Throw INVALID_EXECUTION_PATH or MISSING_DEPENDENCY"]
    D -->|"no"| E["Prepare node, mark RUNNING, trace NODE_STARTED"]
    E --> F["Execute handler, respecting deadline"]
    F --> G{"Success?"}
    G -->|"no"| R["Retry or DLQ and failure path"]
    G -->|"yes"| H{"Node type condition?"}
    H -->|"yes"| I["Evaluate expression; pick true/false edge"]
    H -->|"no"| J["Require exactly one outgoing edge"]
    I --> K["nextNodeId = edge.target"]
    J --> K
    K --> L["Mark COMPLETED, trace, add to executed set"]
    L --> C
```

**Key point.** There is no worker pool and no priority queue for nodes. The "scheduler" is the sequential while loop.

### Diagram 6: Saga orchestration

Refer to Chapter 3.5. The sequence is: create Saga with execution; begin forward step before each task; complete forward step on success; on final failure, skip pending and start compensation for completed compensatable steps.

### Diagram 7: Saga compensation

```mermaid
sequenceDiagram
    participant E as Engine
    participant S as SagaService
    participant C as CompensationRegistry
    participant X as External service
    participant DB as sagas collection

    E->>S: beginCompensation(executionId, failure)
    S->>DB: Saga status COMPENSATING
    E->>S: compensate(executionId, prepared)
    S->>DB: find COMPLETED + compensatable steps with PENDING/FAILED comp
    loop Reverse order
        S->>DB: compensation.status = RUNNING
        S->>C: execute(config, context)
        alt success
            C->>X: HTTP compensation with Idempotency-Key executionId:nodeId:compensate
            X-->>C: 2xx
            C-->>S: success
            S->>DB: attempt SUCCEEDED; compensation COMPLETED
        else failure
            C-->>S: NodeExecutionError
            S->>DB: attempt FAILED; compensation FAILED or RUNNING for retry
            S->>S: optional backoff, retry up to maxRetries
        end
    end
    S-->>E: summary completed, failed, uncertain
    E->>DB: Saga COMPENSATED or PARTIALLY_COMPENSATED; execution COMPENSATED or FAILED
```

### Diagram 8: Workflow state machine

Refer to Chapter 4.6 for the execution state diagram. Saga state transitions: `RUNNING -> COMPLETED | FAILED | COMPENSATING | CANCELLED`; `COMPENSATING -> COMPENSATED | PARTIALLY_COMPENSATED | FAILED | CANCELLED`.

### Diagram 9: Distributed task execution

```mermaid
flowchart TB
    subgraph APIP["API process"]
        H["POST /executions handler"]
        EN["Sequential engine"]
        TL["In-process trace publisher"]
        WS["WebSocket gateway"]
    end
    subgraph WP["Optional worker process"]
        RS["Retry scheduler"]
        EN2["Engine resumeRetry"]
    end
    subgraph DB["MongoDB"]
        EXEC["workflowexecutions"]
        RET["retrytasks"]
        DLQ["deadletterrecords"]
    end
    H --> EN -->|"HTTP task"| EXT["External service"]
    EN --> TL --> WS
    EN --> Q["Persist retry WAITING"] --> RET
    RS -->|"atomic claimDue"| RET
    RS --> EN2 --> EXEC
    EN2 -->|"expired claim -> uncertain"| DLQ
    EN --> DLQ
```

**Explanation.** Only the retry scheduler is multi-process. New runs are not dispatched to workers.

### Diagram 10: Retry and failure recovery

```mermaid
flowchart TD
    A["Task attempt fails"] --> B["classifyFailure"]
    B --> C{"Retryable category and attempts left and budget allows?"}
    C -->|"yes"| D["Create/update RetryTask; node RETRY_SCHEDULED; execution WAITING"]
    D --> E{"Inline auto-drive?"}
    E -->|"yes"| F["Sleep delay; claimById; RUNNING; retry"]
    E -->|"no"| G["Scheduler poll"]
    G --> H["claimDue atomic PENDING -> CLAIMED"]
    H --> I["resumeRetry"]
    I --> J["Attempt succeeds?"]
    J -->|"yes"| K["Retry COMPLETED; continue"]
    J -->|"no"| C
    C -->|"no"| L["Retry EXHAUSTED; DLQ OPEN; node FAILED; Saga step FAILED"]
    L --> M["handleFailure -> compensation or FAILED"]
    H --> N{"Claim expired before completion?"}
    N -->|"yes"| O["Retry UNCERTAIN; DLQ OPEN; no automatic repeat"]
    O --> M
```

### Diagram 11: Database persistence

```mermaid
flowchart LR
    A["Tenant + ApiKey"] --> DB
    B["Workflow draft"] --> DB
    C["Start execution"] --> D["WorkflowExecution PENDING"]
    D --> E["NodeExecution per node PENDING"]
    D --> F["Saga RUNNING"]
    E --> G["Engine updates per node"]
    F --> G
    G --> H["ExecutionEvent per transition"]
    G --> I["RetryTask when retrying"]
    G --> J["DeadLetterRecord on terminal failure"]
    DB[("MongoDB workflow_engine")]
    DB --- A
```

### Diagram 12: API communication

```mermaid
flowchart LR
    B["Browser"] -->|"HTTPS JSON /api/v1"| API["Express API"]
    API -->|"Mongoose"| M[("MongoDB")]
    B -->|"WSS ticket subprotocol"| WS["Trace gateway"]
    WS -->|"in-process subscribe"| PUB["Trace publisher"]
    API -->|"HTTP task + compensation"| X["External service"]
    W["Retry worker"] -->|"MongoDB claims"| M
```

### Diagram 13: Frontend rendering

```mermaid
flowchart TD
    A["main.jsx"] --> B["App.jsx routes"]
    B --> C["HomePage"]
    B --> D["WorkflowEditorPage"]
    B --> E["AdminDashboardPage"]
    D --> F["EditorToolbar + NodePalette"]
    D --> G["WorkflowCanvas + ValidationPanel"]
    D --> H["ConfigPanel + ExecutionTracePanel + DeadLetterPanel"]
    H --> I["workflowStore / traceStore"]
    I --> J["apiClient + executionApi + workflowApi"]
    E --> K["dashboardState + adminApi"]
    J --> L["/api/v1 REST"]
    H --> M["traceSocket -> WebSocket"]
```

### Diagram 14: Error handling

```mermaid
flowchart TD
    A["Error thrown in route/service/repository"] --> B{"Typed AppError?"}
    B -->|"yes"| C["Use error.status, code, message, details"]
    B -->|"no"| D["Map StatusCode, JSON parse, payload size, or 500"]
    C --> E["Log 5xx with request ID + safe redacted message"]
    D --> E
    E --> F["Response JSON error object"]
    F --> G["Axios getApiErrorMessage shows message in UI"]
```

## 16.3 How to present the diagrams in a viva

1. Start with the **master diagram** at high level, then zoom into one part.
2. Use the **architecture diagram** to show the single-process boundary and the optional worker.
3. Use the **tenant identification sequence** to prove that client headers cannot select a tenant.
4. Use the **task scheduling diagram** to show that execution is sequential and explain this is not parallel distributed execution.
5. Use the **Saga diagrams** to show forward tracking, reverse compensation, and uncertain handling.
6. Use the **state machine** to show terminal states and forbidden transitions.
7. Use the **retry diagram** to show persisted waits and expired claims.

---

# 17. The Project Explained to a School Student

This chapter teaches every important concept at four levels. Level 1 is for a school student. Level 2 adds basic technical words. Level 3 is intermediate. Level 4 is advanced and connects to the code.

## 17.1 Distributed system

- **Level 1:** A distributed system is a team of computers that work together. Each computer does part of the job, and they talk over a network. If one computer has a problem, the others may still work.
- **Level 2 (beginner technical):** It is several independent programs or machines that cooperate to give one service. Communication happens through messages over HTTP, WebSocket, or a database connection. One part can fail while another part still runs. This is called partial failure.
- **Level 3 (intermediate):** Coordination is hard because messages can be delayed or lost, clocks are not identical, and a sender cannot always know whether the receiver completed an action. Designs choose between strong consistency and availability during network partitions (CAP theorem).
- **Level 4 (advanced, our project):** The browser, the Express API, MongoDB, and an optional retry worker are separate processes. New workflow executions, however, run inside one API process. The worker process is only for retry scheduling. External HTTP calls are network calls whose outcomes can be unknown. The system therefore uses safe states and operator confirmation instead of claiming exactly-once execution.

## 17.2 Workflow, task, step, and instance

- **Level 1:** A workflow is a recipe with steps. A task is one step, like "boil water". A workflow instance is one time you cook the recipe.
- **Level 2:** A workflow is a graph of nodes and connections. A node is a trigger, task, condition, or end. A task does one action. An instance is one execution with its own ID and state.
- **Level 3:** The definition is stored as a draft JSON graph. At execution start it is validated and copied into an immutable snapshot. One `WorkflowExecution` and one `NodeExecution` per node are created. Conditions choose a branch.
- **Level 4 (our project):** `workflow.model.js` stores `draft.nodes` and `draft.edges`. `execution.service.js` hashes the normalized snapshot with SHA-256 and stores it in `workflowexecutions`. `execution.engine.js` walks the graph from the trigger node. Each task node becomes a Saga step.

## 17.3 Workflow orchestration and orchestration engine

- **Level 1:** An orchestrator is like a manager who tells each worker what to do next and checks the result.
- **Level 2:** Orchestration is a central component that controls the order of steps, records progress, and handles failures. The engine is the program that does this.
- **Level 3:** Orchestration is easier to debug than choreography because the whole flow is in one place. The trade-off is that the orchestrator is a central dependency.
- **Level 4 (our project):** `createExecutionEngine` is the orchestrator. `runExecution` selects the next node, calls handlers, and persists state. `execution.service.js` prepares the snapshot, creates records, and handles idempotency. There is no event-based choreography.

## 17.4 Multi-tenancy and tenants

- **Level 1:** Imagine an apartment building with one front door and many private flats. The building is the application. Each flat is a tenant. Everyone shares the building, but each family has its own locked flat.
- **Level 2:** A tenant is one customer. Multi-tenancy means one application serves many customers. A tenant-aware application identifies the customer on each request and only shows that customer's data.
- **Level 3:** Common isolation models are separate databases, separate schemas, or shared tables with a tenant column. Shared tables are cheapest but depend on correct filtering.
- **Level 4 (our project):** One MongoDB database and shared collections. Every owned document has an immutable `tenantId`. Tenant identity comes from an API key, never from `X-Tenant-Id`, body, or query. `createVerifiedTenantContext` stores a frozen object in a WeakSet; `requireTenantContext` rejects plain objects. Repositories always filter by the verified tenant. Indexes lead with `tenantId`.

## 17.5 Saga pattern and compensating transactions

- **Level 1:** Suppose you book a hotel, then book a flight, then pay. If payment fails, you must cancel the hotel and flight. A Saga is a plan where every action has a "cancel this" action. A compensating transaction is the cancel action.
- **Level 2:** A Saga is a sequence of local actions with compensating actions. If a later step fails, earlier completed steps are compensated in reverse order. Compensation is business logic, not a database rollback.
- **Level 3:** A Saga gives eventual consistency. It cannot guarantee ACID atomicity across independent services. Compensation itself can fail, so systems must record attempts and partial states.
- **Level 4 (our project):** `saga.service.js` creates one Saga per execution. `beginForwardStep` stores the step before the side effect. `getRequiredCompensationSteps` selects completed, compensatable steps whose compensation is `PENDING` or `FAILED`. `compensate` reverses the list and calls `compensationRegistry.execute`. Handlers are `http_request` and `noop`. If all succeed, Saga is `COMPENSATED`; otherwise `PARTIALLY_COMPENSATED` and the execution is `FAILED`.

## 17.6 Distributed transactions and two-phase commit

- **Level 1:** A distributed transaction is a promise that either all parts of a job happen or none happen, even when many different systems are involved. It is hard because each system keeps its own records.
- **Level 2:** Two-phase commit asks every participant to prepare, then asks everyone to commit or abort. It needs special support in each participant.
- **Level 3:** Two-phase commit can block if the coordinator or a participant fails. External HTTP APIs usually cannot join it. Sagas replace atomic rollback with a sequence of compensations.
- **Level 4 (our project):** No 2PC, no XA, no multi-document MongoDB transactions. Single-document atomic updates protect state and claims. Cross-service consistency is best-effort Saga compensation.

## 17.7 Orchestration versus choreography

- **Level 1:** Orchestration is a conductor telling musicians when to play. Choreography is dancers who each know their moves and react to each other without a conductor.
- **Level 2:** In orchestration, a central service calls steps. In choreography, services emit and listen to events, and the flow emerges from those reactions.
- **Level 3:** Orchestration gives clear visibility and simpler compensation ordering. Choreography reduces central coupling but makes global debugging harder.
- **Level 4 (our project):** Central orchestration only. The engine and Saga service call handlers directly. Trace events are for observation, not for triggering other services.

## 17.8 Workflow state, state machine, and transitions

- **Level 1:** A state is "where the job is now", like waiting, running, or done. A transition is a legal move from one state to another.
- **Level 2:** A state machine is a list of states and allowed moves. Illegal moves are rejected.
- **Level 3:** Persisting every transition gives an audit trail. Concurrency needs protection so two writers cannot both move the state.
- **Level 4 (our project):** `EXECUTION_TRANSITIONS` defines allowed moves. `executionRepository.transition` validates, then updates with `status: current.status` in the filter. If the filter misses, the state changed concurrently and the transition fails. Every transition writes an `executionevents` record.

## 17.9 Retry, backoff, jitter, timeout

- **Level 1:** If a call fails because the other side is busy, wait a little and try again. If it keeps failing, stop and ask for help.
- **Level 2:** Retry means trying again. A retry policy limits attempts and decides the wait time. Backoff means waiting longer each time. Jitter adds randomness. A timeout stops a call that takes too long.
- **Level 3:** Only temporary failures should be retried: timeouts, network errors, 429, and selected 5xx. Permanent errors such as 400 or 401 should not be retried. Retry state must be durable to survive a crash.
- **Level 4 (our project):** `classifyFailure` assigns a category. `computeRetryDelay` computes `min(maxDelay, initial * multiplier^(attempt-1))`, applies multiplicative jitter `(1 - jitter + jitter * random)`, respects `Retry-After`, and checks the total budget. `RetryTask` is persisted before waiting. The scheduler claims due tasks atomically.

## 17.10 Idempotency and duplicate execution

- **Level 1:** If you press a lift button twice, the lift still comes once. That is idempotency: doing it again does not create a second result.
- **Level 2:** An idempotency key is a label a client sends so the server can recognise a repeated request. If the same key and same request arrive again, the server returns the first result instead of doing the work twice.
- **Level 3:** Network timeouts create uncertainty: the client did not get a reply, but the server may have completed the work. Retrying without keys can duplicate effects. Receivers must deduplicate for exactly-once effect.
- **Level 4 (our project):** Execution-level keys with SHA-256 request hashes and a unique tenant index. HTTP tasks send `Idempotency-Key`. Retry and recovery use claim IDs. The project explicitly does not promise exactly-once external effects.

## 17.11 Event, event-driven architecture, message broker

- **Level 1:** An event is a note saying "this happened". A message broker is a post office that stores and delivers such notes.
- **Level 2:** Event-driven architecture uses events to communicate between parts. A broker decouples sender and receiver and can store messages.
- **Level 3:** Brokers introduce ordering and duplicate-delivery concerns. Consumers need idempotency and offset handling.
- **Level 4 (our project):** No broker. Durable events are rows in `executionevents`. Live events go through an in-memory publisher to WebSocket subscribers. This is event-based observation, not event-driven execution.

## 17.12 Concurrency, parallelism, asynchronous execution

- **Level 1:** Concurrency is doing several things in overlapping time, like a cook switching between pots. Parallelism is doing them at the exact same moment with extra hands.
- **Level 2:** Node.js handles many requests concurrently on one event loop. Parallel execution runs multiple tasks at the same instant. Asynchronous execution means the caller does not wait for the final result.
- **Level 3:** Concurrency needs protection against race conditions. Locks or atomic operations coordinate writers.
- **Level 4 (our project):** Many requests and many tenants can be in progress concurrently. One workflow's nodes run strictly one after another. Retry workers can run in parallel across tenants (bounded concurrency), but each tenant's retries are sequential. `POST /executions` is synchronous unless retries switch to durable waiting.

## 17.13 Fault tolerance and failure recovery

- **Level 1:** Fault tolerance means the system can handle problems without losing track. Failure recovery means checking what happened and putting things back to a safe state.
- **Level 2:** Retries handle temporary failures. A dead-letter queue stores tasks that need a person. Recovery runs at startup and resolves interrupted work.
- **Level 3:** Recovery must avoid unsafe repetition. If an external call may have succeeded, repeating it could duplicate an effect. Safe designs mark the outcome uncertain.
- **Level 4 (our project):** On startup, active executions are claimed. Forward runs interrupted mid-flight become `FAILED` with `EXECUTION_INTERRUPTED`. Safe compensations resume; running compensations become `UNCERTAIN`. Expired retry claims become `UNCERTAIN` and go to DLQ.

## 17.14 Sandbox

- **Level 1:** A sandbox is a safe play area where a small script can run without touching important things.
- **Level 2:** Our sandbox runs transformation scripts in a Node.js Worker Thread inside a restricted `vm` context with no `process`, file system, network, or `require`. It limits time, memory, input/output size, and worker count.
- **Level 3:** Node's `vm` is not a strong security boundary against hostile code. Worker Threads share the process. It provides resource limits and isolation from normal globals, not OS-level security.
- **Level 4 (our project):** `sandbox.manager.js` starts a Worker with `env: {}` and memory limits, enforces startup and execution timers, and rejects when `SANDBOX_MAX_CONCURRENT_WORKERS` is reached. Overload becomes a `SANDBOX_FAILURE` DLQ record.

## 17.15 Database persistence and consistency

- **Level 1:** Persistence means writing things down so they are still there after a restart. Consistency means records agree with each other.
- **Level 2:** MongoDB stores JSON-like documents. One document update is atomic. Multiple documents are not automatically one transaction.
- **Level 3:** Use atomic compare-and-set and unique indexes to protect key rules. Accept that multi-step processes need reconciliation or compensation.
- **Level 4 (our project):** Nine collections. Atomic single-document CAS for status transitions and claims. Unique partial indexes for active execution and idempotency. No multi-document transactions. Recovery reconciles some mixed states from persisted records.

## 17.16 API key and authorization

- **Level 1:** An API key is like a door pass. The server checks the pass before opening the door.
- **Level 2:** The key is sent in `Authorization: Bearer`. The server stores only a keyed hash, never the raw key. Scopes limit what the key may do.
- **Level 3:** Hashing with a server-side pepper stops a stolen database from yielding usable keys. Constant-time comparison reduces timing leaks.
- **Level 4 (our project):** `wfk_<keyId>_<secret>`. `secretHash = HMAC-SHA256(pepper, secret)`. `timingSafeEqual` compares. Roles `tenant_user`, `tenant_admin`, `platform_admin` add analytics permissions. Raw key is shown once.

---

# 18. Viva and Interview Question Bank

Part A has 120 questions organised by topic. Part B adds 30 harder and rapid-fire questions. Answers are short and based only on the verified implementation. Use the chapter references to study details.

## Part A: 120 core questions

### A1. Fundamentals (Q1-Q15)

**Q1. What is the project?**
A multi-tenant workflow orchestration engine. Users draw workflows on a graph canvas, save them, and execute them through a REST API. Tasks can call external HTTP services. Failures trigger retries, dead-letter records, and Saga compensation.

**Q2. What problem does it solve?**
Long-running business processes that call several services need safe ordering, retry, failure handling, compensation, and tenant separation. The project provides these in one low-cost application.

**Q3. What is a workflow?**
A graph of nodes and edges: one trigger, task nodes, condition nodes, and end nodes. It is stored as a draft and snapshotted for each execution.

**Q4. What is a workflow instance or execution?**
One run of a workflow with a unique ID, status, input, immutable snapshot, node records, a Saga, and events.

**Q5. What is a distributed system?**
Several independent processes or machines that cooperate over a network. Partial failure, latency, and lack of a shared clock make it hard.

**Q6. What is partial failure?**
One component fails while others keep working. Example: an external HTTP service times out while the API is healthy.

**Q7. What is workflow orchestration?**
A central engine controlling step order and tracking state. In this project it is a sequential graph walk in one process.

**Q8. What is orchestration versus choreography?**
Orchestration has a central controller that calls steps. Choreography lets services react to events without a central controller. This project uses orchestration only.

**Q9. What is a Saga?**
A pattern for long-running business transactions. Each step is local, and completed steps have compensating actions. If a later step fails, compensations run in reverse order.

**Q10. What is a compensating transaction?**
An action that logically undoes a previous completed action. It is business compensation, not a database rollback.

**Q11. Is Saga the same as ACID?**
No. ACID gives atomic all-or-nothing changes inside one database transaction. A Saga gives eventual consistency and best-effort compensation across services.

**Q12. What is a tenant?**
A customer or organization whose data is separated from other customers in the same application.

**Q13. What is multi-tenancy?**
Serving many tenants from shared software. This project also shares one database and collections, separated by `tenantId`.

**Q14. What is an idempotency key?**
A client-supplied key that lets the server recognise a repeated request. Same key and same input returns the existing result; same key with different input returns a conflict.

**Q15. What is a dead-letter record (DLQ)?**
A stored record for a failure that needs attention or replay. It keeps the error, attempt history, and status so work is not silently lost.

### A2. Architecture and stack (Q16-Q30)

**Q16. What is the high-level architecture?**
React browser client, Express 5 API, MongoDB database, optional worker process, and optional external services called by tasks. Live trace uses WebSocket through the API.

**Q17. What is the backend stack?**
Node.js 22 or later, Express 5, Mongoose 9, Zod 4, Pino 10, Helmet, CORS, express-rate-limit, ws, dotenv, built-in test runner, and mongodb-memory-server for tests.

**Q18. What is the frontend stack?**
React 19, Vite 8, React Router 7, @xyflow/react 13, Zustand 5, Axios 1.

**Q19. Which database is used?**
MongoDB through Mongoose. It stores JSON-like documents with tenant-leading indexes.

**Q20. Why MongoDB?**
Free tier, flexible graph JSON, atomic single-document updates, and simple deployment. The trade-off is weak multi-document atomicity.

**Q21. List the nine collections.**
tenants, apikeys, workflows, workflowexecutions, nodeexecutions, executionevents, sagas, retrytasks, deadletterrecords.

**Q22. What is an entry point in this project?**
Where startup begins: `backend/src/server.js`, `frontend/src/main.jsx`, plus scripts like `provision-tenant.js`.

**Q23. What does `server.js` do?**
Loads validated environment config, connects to MongoDB, initializes models and indexes, creates the Express app or worker health server, runs startup recovery, starts the retry scheduler when configured, and listens for shutdown signals.

**Q24. What is the difference between API role and worker role?**
`PROCESS_ROLE` can be `all`, `api`, or `worker`. `all` runs API and scheduler. `api` hides scheduler. `worker` runs a small health server and only the durable retry scheduler, with no workflow routes.

**Q25. Why a separate worker role?**
So due retries can be processed by another process if the API is busy or restarted. It is optional and is not distributed execution of new runs.

**Q26. How does the frontend talk to the backend?**
Axios over HTTPS to `/api/v1` with an `Authorization: Bearer` header. Live traces use WebSocket `/api/v1/ws/executions`.

**Q27. How does the API talk to the database?**
Through Mongoose models and repositories. The connection pool default is 10.

**Q28. What are the main frontend routes?**
`/` (Home), `/workflows/editor`, `/workflows/:workflowId/edit`, `/admin` (access control), `/admin/dashboard`.

**Q29. What files start the backend app?**
`app.js` builds middleware and routes; `server.js` handles process startup; module `routes.js` files register endpoint groups.

**Q30. What is a repository in this project?**
A module that owns database queries for a collection and enforces tenant scoping. Services do not write raw queries everywhere.

### A3. Multi-tenancy, auth, and security (Q31-Q48)

**Q31. How is a tenant identified on a request?**
From the validated API key. The key record points to the tenant. The client cannot choose a tenant through `X-Tenant-Id`, body, or query; mismatches are rejected.

**Q32. What is the API key format?**
`wfk_<keyId>_<secret>`: keyId is 12 random bytes as hex, and the secret is 43 base64url characters from 32 random bytes.

**Q33. How are keys stored?**
Only a keyed hash is stored: HMAC-SHA256 of the secret using `API_KEY_PEPPER`. The raw key is shown once at creation.

**Q34. Why HMAC instead of plain SHA-256?**
A server-side pepper makes offline guessing useless without the server secret if the database leaks.

**Q35. How is the key compared?**
With `crypto.timingSafeEqual` to reduce timing side channels.

**Q36. What happens if the pepper changes?**
Existing key hashes no longer verify. `pepperVersion` exists on the key record, but there is no built-in multi-pepper migration tool.

**Q37. What is a verified tenant context?**
A frozen object created after authentication and stored in a WeakSet. Repositories pass it to `requireTenantContext`, which rejects plain objects and forged contexts.

**Q38. Why use a WeakSet for context?**
It proves the context came from the trusted factory in this process. Client JSON cannot fake membership.

**Q39. What is the tenant isolation layer?**
Three layers: middleware checks, verified context plus tenant-scoped repositories, and tenant-leading indexes plus tests. There is no database-enforced row security.

**Q40. What does a cross-tenant read return?**
A 404 not-found response, so the API does not reveal that another tenant's record exists. Some admin routes return 403 for missing platform permission.

**Q41. What is the difference between a 401 and a 403 here?**
401 means the key is missing, malformed, unknown, revoked, expired, or has a bad secret. 403 means authentication passed but scope, permission, or tenant consistency failed.

**Q42. What are the API key scopes?**
`workflows:read`, `workflows:write`, `executions:read`, `executions:write`, `dlq:read`, `dlq:write`, `admin:read`, `admin:write`. Provisioning defaults to all eight for the initial admin key. A key created through the public API has `tenant_user` role and default scopes `workflows:read` and `workflows:write`.

**Q43. What are the roles?**
`tenant_user` (tenant work), `tenant_admin` (adds tenant analytics), and `platform_admin` (adds cross-tenant platform analytics). Roles are normalized and checked by permission helpers.

**Q44. Can someone create a tenant through the API?**
No. Tenants and initial keys are created only with `backend/scripts/provision-tenant.js` using database access.

**Q45. Is there a username and password login?**
No. Authentication is API key only. The key is kept in browser memory and is lost on refresh.

**Q46. What security middleware is used?**
Helmet headers, CORS allowlist, request IDs, structured redacted logs, JSON body size limit, IP rate limit, tenant rate limit, and a global typed error handler.

**Q47. What is SSRF and how is it handled?**
Server-side request forgery is when a task URL makes the server call internal resources. The HTTP task validates the URL protocol, blocks credentials in URLs, resolves DNS, rejects private, loopback, link-local, metadata, and IPv4-mapped IPv6 addresses, and re-checks redirects. Redirects are not followed. A private-network opt-in exists for controlled tests.

**Q48. What is the remaining SSRF risk?**
A DNS rebinding time-of-check-to-time-of-use window between the DNS check and the fetch. The code does not pin the checked IP to the connection.

### A4. Workflow model, validation, and editor (Q49-Q62)

**Q49. What node types exist?**
Trigger, task, condition, and end. Tasks support HTTP request, transformation via sandbox, simulated email, delay, and no-op depending on the prepared configuration and handler registry.

**Q50. What is the difference between draft and execution?**
A draft is editable JSON with revision. Execution uses an immutable copy with a `draft:<revision>` snapshot hash, so later edits do not change a running execution.

**Q51. What does the workflow validator check?**
Node and edge shape, allowed node types, range and size limits, duplicate IDs, unknown edges, branch label rules, expression syntax, and cycles. Structural readiness adds: exactly one trigger, at least one end, valid reachability, complete branches, and an acyclic graph.

**Q52. Why separate draft validity from structure readiness?**
So users can save incomplete work in progress but cannot execute it until it is structurally ready.

**Q53. How is a cycle detected?**
Depth-first search with three node states: unvisited, visiting, visited. An edge to a currently visiting node is a back edge and starts a cycle. Time is O(V+E).

**Q54. What happens if a condition has only one edge?**
The graph validator rejects incomplete branch handles. A condition needs a true edge and a false edge.

**Q55. What are the basic graph limits?**
Default 100 nodes and 250 edges, with environment-configurable caps. Expressions have a length cap, and edge handles must be valid.

**Q56. What condition language is supported?**
A custom grammar `path operator literal`, for example `input.amount > 100`. Operators include comparison and equality forms. It is parsed safely with no JavaScript `eval`.

**Q57. Can conditions use AND or OR?**
Not directly. There is no boolean combinator or function call. Complex checks need separate condition nodes or pre-computed input.

**Q58. How does auto-layout work?**
The frontend computes layered positions from the graph and applies them to nodes, then stores positions. It is a visual helper and does not change edges.

**Q59. What is in the editor UI?**
Node palette, React Flow canvas, toolbar with save and validate, validation panel, task configuration text panel, execution trace panel, and DLQ panel.

**Q60. What is a real UI limitation of task configuration?**
The config panel is a plain text field for task data, not structured forms for HTTP method, URL, retry, and compensation. Complex tasks are easier through import or API.

**Q61. How is editing conflict handled?**
Each draft save sends the expected `draftRevision`. If it does not match, the server returns 409. The editor then offers to reload the latest version.

**Q62. Can a workflow start from a webhook or schedule?**
No. Trigger types exist in the schema and UI, but only manual start through `POST /api/v1/executions` is wired. Publishing and versions are also not implemented.

### A5. Execution engine and state (Q63-Q78)

**Q63. Describe execution from start to finish.**
Validate the request, check tenant and workflow, validate snapshot, create idempotent execution and lock, mark RUNNING, walk nodes sequentially from trigger, execute each node with state and trace updates, mark COMPLETED or fail, run compensation if needed, write final events and response.

**Q64. Is execution parallel?**
No. One path is followed node by node. Different executions and tenants run concurrently in the event loop and can overlap at external calls.

**Q65. How does the engine choose the next node?**
After a condition it uses the evaluated true or false edge. After any other non-end node it requires exactly one outgoing edge. With no next node, it finishes.

**Q66. What happens if the engine reaches a node already executed in this run?**
It throws an invalid-path error. Because cycles are blocked, this indicates corrupted state or a bug.

**Q67. List the execution statuses.**
PENDING, RUNNING, WAITING, COMPLETED, FAILED, COMPENSATING, COMPENSATED, CANCELLED.

**Q68. List the node statuses.**
PENDING, RUNNING, RETRY_SCHEDULED, COMPLETED, FAILED, SKIPPED, UNCERTAIN.

**Q69. List the Saga statuses.**
RUNNING, COMPLETED, FAILED, COMPENSATING, COMPENSATED, PARTIALLY_COMPENSATED, CANCELLED.

**Q70. List the retry record statuses.**
PENDING, CLAIMED, EXHAUSTED, COMPLETED, CANCELLED, UNCERTAIN.

**Q71. List the DLQ statuses.**
OPEN, REPLAYING, RESOLVED.

**Q72. What does WAITING mean?**
The execution is paused because a retry is durably scheduled. With inline auto-drive, it waits briefly in-process. With the worker or scheduler mode, the process returns and the scheduler later resumes it.

**Q73. What does COMPENSATING mean?**
A forward step failed and the engine is now calling compensation handlers for earlier completed steps.

**Q74. What is the difference between FAILED and COMPENSATED?**
FAILED means the run failed without a successful full compensation (for example no compensation needed, or partial compensation). COMPENSATED means the forward failure occurred and every required compensation succeeded.

**Q75. What is the difference between COMPENSATED and PARTIALLY_COMPENSATED at the Saga level?**
Saga COMPENSATED means all required compensations succeeded. PARTIALLY_COMPENSATED means at least one required compensation failed or is uncertain. The execution status in a partial case is FAILED.

**Q76. How is state changed safely under concurrency?**
`executionRepository.transition` uses compare-and-set: the update filter includes the expected current status. A concurrent writer makes the match fail. Other records use similar conditional updates.

**Q77. What is the active execution lock?**
A unique partial index on `(tenantId, workflowId)` for executions in PENDING, RUNNING, WAITING, or COMPENSATING. It prevents a second active run of the same workflow for the same tenant. The lock is released by moving to a terminal state.

**Q78. How can a run be cancelled?**
The cancel endpoint is limited to PENDING or WAITING executions. It moves the execution to CANCELLED and cleans pending retry tasks. A RUNNING execution cannot be cancelled through the API because it cannot be interrupted safely.

### A6. Saga and compensation (Q79-Q92)

**Q79. When is a Saga created?**
At execution start, in the same record-creation step as the execution and node records. One Saga per execution.

**Q80. Which nodes become Saga steps?**
Task nodes. Control nodes (trigger, condition, end) are not compensatable steps.

**Q81. Which handlers are supported for compensation?**
`http_request` and `noop`. A task can configure an HTTP compensation call with URL, method, headers, body, timeout, and retry settings, or no compensation.

**Q82. In what order does compensation run?**
Reverse order of forward completion among compensatable completed steps.

**Q83. Why reverse order?**
Later actions usually depend on earlier ones. Undoing in reverse respects that dependency chain.

**Q84. What is a forward step record?**
A Saga step entry storing node ID, status, attempts, timestamps, and whether the node is compensatable. It is persisted before the external side effect, so recovery knows what may have run.

**Q85. When is a compensation step selected for execution?**
When the forward step is COMPLETED, the step is compensatable, and compensation status is PENDING or FAILED.

**Q86. What happens if one compensation fails?**
The Saga continues with the remaining compensations. A failed compensation is retried up to its configured small maximum. At the end the Saga is PARTIALLY_COMPENSATED if any required compensation failed or is uncertain, and the execution is FAILED.

**Q87. What is an UNCERTAIN compensation?**
A compensation that was running when a crash occurred, or whose outcome could not be confirmed. It is not repeated automatically because it may already have taken effect externally.

**Q88. What SQL or HTTP call does a compensation make?**
For HTTP compensation it sends the configured request, with an `Idempotency-Key` of the form `executionId:nodeId:compensate`, so a supporting receiver can deduplicate.

**Q89. Does compensation retry use the same policy as forward retry?**
It uses a simpler compensation retry configuration with bounded attempts (at most 2) and no full forward retry scheduler. Failures are stored in attempt history.

**Q90. Can a compensation for a local node like delay be automatic?**
No. Local control actions have no automatic undo. The author configures a compensation action if one is meaningful, or uses `noop`.

**Q91. What if no earlier step needs compensation?**
The Saga is marked FAILED and the execution FAILED, with compensation not required. The failed node is skipped or failed as appropriate and remaining pending nodes become SKIPPED.

**Q92. Is it possible to guarantee all compensations succeed?**
No. External systems can be down or reject calls. The project stores partial states and DLQ records for operators; it does not claim guaranteed rollback.

### A7. Retry, DLQ, and recovery (Q93-Q106)

**Q93. Which task types are retried?**
Only HTTP request tasks have the retry policy. Sandbox, condition, and local actions do not use the durable forward retry scheduler.

**Q94. What retry settings exist?**
Enabled flag, maxAttempts (1 to 10, default 1), initial delay (default 50 ms), max delay (default at least 5,000 ms), multiplier (1 to 4, default 2), jitter ratio (0 to 1, default 0.2), total retry duration (default 30 seconds), retryable status codes (default 408, 425, 429, 500, 502, 503, 504), and non-retryable categories.

**Q95. Which failure categories are retryable by default?**
TRANSIENT_NETWORK, CONNECTION_TIMEOUT, RATE_LIMITED, and RETRYABLE_HTTP_STATUS. PERMANENT_CLIENT_ERROR, INVALID_TASK_CONFIG, AUTH_FAILURE, SANDBOX_FAILURE, COMPENSATION_FAILURE, and UNKNOWN are not.

**Q96. Why is 400 not retried but 429 is?**
400 is a client request error that repeating will not fix. 429 means rate limited, so waiting can succeed.

**Q97. How does `Retry-After` work?**
If the response has `Retry-After` as seconds or an HTTP date, the delay is at least that value, still capped by `maxDelay` and the total budget.

**Q98. What does the jitter do?**
It multiplies the exponential delay by a factor between `1 - jitter` and 1, spreading retries to avoid synchronized load spikes.

**Q99. When does a retry become DLQ?**
On exhaustion, non-retryable failure, explicit uncertain outcome, sandbox failure, or a terminal failure that needs operator review. A DLQ record is created with status OPEN.

**Q100. What is the replay operation?**
An operator calls `POST /api/v1/dlq/:dlqId/replay`. The API marks the record REPLAYING, starts a new execution with the stored input and an idempotency key, and resolves the DLQ record if the new run finishes. It does not rerun the old execution in place.

**Q101. What is the confirm operation?**
For an uncertain or exhausted record, an operator can confirm resolution (`POST /dlq/:dlqId/resolve`) with a resolution note. The record becomes RESOLVED. This is an acknowledgement, not proof that an external side effect happened once.

**Q102. How does the scheduler claim due retries?**
Atomically find and update one PENDING task with `nextAttemptAt` due, setting status CLAIMED, claim ID, and expiry. Different workers cannot claim the same task.

**Q103. What happens when a retry claim expires?**
The scheduler finds expired claims, marks the retry UNCERTAIN, creates a DLQ record, and runs failure handling. It does not automatically repeat the external call.

**Q104. What happens on process restart?**
Startup recovery claims active executions. Interrupted forward runs become FAILED with `EXECUTION_INTERRUPTED`; a node that was running an external step becomes UNCERTAIN. Safe compensations resume, running compensations become UNCERTAIN, and waiting retries are left to the scheduler.

**Q105. Why not just resume interrupted forward runs from the beginning?**
That could repeat external side effects. Failing safely and asking an operator is safer when the outcome is unknown.

**Q106. Does the scheduler guarantee a retry runs exactly at the delay?**
No. It polls periodically, and processing is sequential per tenant, so there is scheduling lag. The measured p95 lag for 100 due retries was about 3.8 seconds.

### A8. Data, API, and WebSocket (Q107-Q114)

**Q107. How does idempotency work at execution start?**
The client sends `Idempotency-Key`. The service computes SHA-256 of canonical JSON of the workflow ID and input. If an existing execution has the same tenant and key with the same hash, it returns that execution. If the hash differs, it returns 409.

**Q108. How is duplicate input normalised?**
Canonical JSON sorts object keys recursively before hashing, so `{a:1,b:2}` and `{b:2,a:1}` hash the same. Array order is preserved.

**Q109. Which endpoint gives execution history?**
`GET /api/v1/executions/:id/history` returns execution events; `/nodes` returns node records; `/saga` returns the Saga with steps; `/trace-ticket` returns a one-time WebSocket ticket.

**Q110. How does WebSocket authentication work?**
A REST call issues a short-lived, one-time ticket bound to tenant, user, execution, and expiry. The browser opens WebSocket with the ticket subprotocol. The server consumes the ticket once, subscribes to the tenant and execution, and emits a snapshot followed by events.

**Q111. Why use a ticket instead of the API key in WebSocket?**
Browsers cannot set arbitrary Authorization headers on WebSocket handshakes, and putting a long-lived API key in a URL or subprotocol risks leakage. A one-time ticket limits exposure.

**Q112. How does replay or reconnect work in the trace panel?**
On reconnect the client gets a fresh ticket, receives an initial snapshot, and reconciles with REST data so missed events are recovered from persisted state.

**Q113. What are the admin endpoints?**
`GET /admin/me`, `/admin/dashboard/overview`, `/admin/dashboard/failures`, `/admin/platform/overview`, `/admin/platform/tenants`. Tenant analytics require tenant admin; platform endpoints require platform admin.

**Q114. What do admin analytics compute?**
Execution, node, retry, Saga, and DLQ counts; status and failure breakdowns; failure heatmap by time; latency average, median, and p95 using exact percentile interpolation; live trace metrics; quotas compared with usage.

### A9. Retry records, persistence, and cloud deployment (Q115-Q120)

**Q115. Why are indexes created by `model.init()`?**
There are no migration files. On startup, Mongoose builds declared indexes, including unique partial indexes for active lock and idempotency.

**Q116. What is a tenant-leading index?**
An index whose first field is `tenantId`, often followed by a filter or sort field, so tenant-scoped queries are efficient and cannot accidentally scan other tenants in their prefix.

**Q117. Why does the project avoid Redis?**
The zero-cost target. In-memory rate limits, trace pub/sub, and tickets work with one API process. The trade-off is that the API cannot be safely replicated without changes.

**Q118. What is prepared for deployment but not verified live?**
A multi-stage Dockerfile, Docker Compose for mongo/API/worker, Render Blueprint, Kubernetes manifests with HPA and network policy, and CI. Docker, Compose, Kubernetes, Atlas, and Render were not run in the final environment.

**Q119. What is the estimated free-tier capacity and its uncertainty?**
The target architecture assumes Render Free web service and MongoDB Atlas M0. Real capacity on these services was not measured; local results are not a prediction of free-tier performance.

**Q120. What does a target architecture diagram prove?**
Only the intended design. It is not evidence of a live deployment. For this project, the live target deployment is not verified.

## Part B: 30 additional hard and rapid-fire questions

**Q121. You claim multi-tenancy. Prove isolation in one sentence with code evidence.**
Tenant identity comes only from an API-key lookup, a frozen WeakSet-verified context is passed to repositories, every query filters by `tenantId`, and integration tests confirm cross-tenant reads return 404 and forged contexts are rejected.

**Q122. Could tenant A read tenant B's data through admin endpoints?**
No. Tenant admins get only their own tenant's overview and failures. Platform endpoints require the platform admin permission. Tests check both.

**Q123. Where is the WeakSet limitation?**
It only works within one Node process. If you put an execution queue in another process, context must be reconstructed from that process's own authenticated data. Objects cannot carry WeakSet membership across processes.

**Q124. Why is there no database row-level security?**
MongoDB does not provide row-level security like some SQL databases. The application enforces filtering. A database administrator or a query bug can bypass it, so tests and shared repositories are the control.

**Q125. Is the workflow a DAG if it has conditions?**
Yes. Conditions are branching nodes, not cycles. One branch executes for a run. A path is linear at run time.

**Q126. How would you add parallel branches without breaking compensation order?**
Add topological scheduling for forward nodes, join nodes, per-branch completion, and compensation ordered by a reverse topological order of actually completed nodes, not just insertion order.

**Q127. Why is the execution snapshot hashed?**
To identify exactly which normalized draft produced the run and to detect tampering or accidental mismatch in audit.

**Q128. What if the draft is invalid but saved?**
A draft may be incomplete by design. Execution refuses it with 422 because the snapshot fails structural or node-config validation.

**Q129. Why is a condition expression parsed instead of evaluated?**
`eval` or `new Function` would let workflow authors run arbitrary JavaScript in the API. A small parser supports only allowed paths, operators, and literals.

**Q130. Which path syntax is allowed?**
A dotted path resolved only inside the execution `input` object, with an optional leading `input.` prefix. The operators are `==`, `!=`, `>`, `>=`, `<`, `<=`; the right side is a quoted string, number, true, false, or null. Ordering comparisons need numbers, and a missing path gives false. There are no functions, globals, or JavaScript evaluation.

**Q131. Contrast forward retry idempotency and compensation idempotency.**
Forward HTTP attempts send the same `Idempotency-Key` for a node across attempts; compensation sends an execution-node-compensate key. Both rely on the receiver honouring the key.

**Q132. What happens when the HTTP attempt times out after the server received it?**
The client sees a timeout, classified as connection timeout and retried if policy allows. The external service may have completed the action, so duplicate effect is possible unless it deduplicates.

**Q133. Why mark such a case UNCERTAIN on crash rather than retrying?**
Because automatic repetition could duplicate a real effect. UNCERTAIN routes the case to DLQ and operator review.

**Q134. Is the active-lock partial index enough to stop duplicate runs when two servers start?**
For distinct idempotency keys or no key, the unique partial index prevents two active executions of that workflow, but it does not make the whole operation atomic; one insert fails and is mapped to a 409. With the same key, the unique idempotency index hashes prevent duplicates. However, running multiple API servers is not fully supported due to in-memory state elsewhere.

**Q135. What fails if you run two API replicas today?**
In-memory rate-limit counters differ per replica, trace events only reach subscribers on the same process, trace tickets live in one process, startup recovery may race (claims reduce it), and WebSocket connections are local. So one API replica is by design.

**Q136. Why can the worker process run safely next to the API?**
Retry claiming uses atomic MongoDB updates and leases, so two schedulers cannot claim the same due retry, and per-tenant execution claims are checked. The scheduler is designed for multi-process safety.

**Q137. Does the worker execute new workflows?**
No. It only processes due RetryTasks and resumes WAITING executions through the engine's retry path. New runs only start inside the API.

**Q138. Why does trace lag remain low in the load test but not include worker retries?**
Trace events are published in-process; the API subscribers receive API-process events fast. Worker-process events are not forwarded to the API, so a run resumed by the worker lacks live events for retries in the API trace panel.

**Q139. Compare CAS and pessimistic locking for this project.**
CAS is filter-based compare-and-set, cheap, and lock-free but requires retry logic and careful state validation. Pessimistic locks need timeouts and risk stuck locks. The project uses CAS and time-limited claims.

**Q140. Why is no deadlock possible in the retry scheduler?**
It does not hold locks while waiting for other locks. It performs short atomic claims. Deadlock is mostly a risk of lock-based designs.

**Q141. What is the difference between a lease and a lock here?**
A lease is a claim with an expiry. If the owner dies, the claim expires and is marked uncertain or reclaimed according to policy. A permanent lock would block forever.

**Q142. Why not reclaim expired retry claims and just try again?**
Because the previous owner may have sent the external call. Reclaiming for a fresh attempt could duplicate the effect. The safer default is UNCERTAIN and operator resolution.

**Q143. What is the throughput bottleneck shown by the load tests?**
The single API process's CPU and synchronous execution. Throughput stayed around 19 to 39 executions per second, while p95 HTTP latency rose sharply with concurrency. MongoDB command latency stayed low and the pool had no checkout failures.

**Q144. Why did throughput not rise much from 100 to 1,000 VUs?**
Because 1,000 concurrent requests mostly queued inside one CPU-bound Node process and event loop; latency absorbed the extra load, from about 4 s p95 at p100 to about 27.5 s p95 at p1000.

**Q145. What was p1000's execution latency compared to HTTP?**
HTTP p95 was about 27.5 seconds and execution p95 about 22.1 seconds. The gap is request waiting, validation, pre-execution work, and response handling under heavy queueing.

**Q146. Do the load tests prove production readiness?**
No. They ran locally with ephemeral MongoDB, a local mock service, raised rate limits, and a shared VM. They show behavior and limits, not Atlas, Render, or production reliability.

**Q147. Why did the failure-heavy profile create so many DLQ records?**
Failures ended in either completed, failed, compensated, or dead-lettered outcomes. 829 submitted produced 485 DLQ records, showing that retries exhausted or failures required operator attention.

**Q148. What does the recovery scenario show?**
An interrupted forward run was safely failed, a durable waiting retry completed about 1.6 seconds after restart, and the API was ready in about 0.5 seconds. It does not show that interrupted forward tasks resume.

**Q149. Which project claims must you avoid making in a viva?**
Do not claim exactly-once execution, ACID distributed rollback, real parallel or distributed workflow execution, enforced quotas, production multi-region availability, verified live deployment, complete hostile-code sandboxing, or production isolation audits.

**Q150. What would be the first improvement if you had one month?**
Move new executions to a durable queue with leased workers, then enforce quotas and add structured task forms. That addresses the biggest measured limitation: throughput and availability of the single synchronous API process.

---

# 19. Presentations

Every presentation below is built from verified project facts. Do not add claims beyond the status labels. Practice each outline aloud and keep the timings.

## 19.1 30-second pitch

"This is a multi-tenant workflow and Saga orchestration engine. Users draw a DAG workflow, save it, and run it through a secure tenant API. Each run is snapshotted, executed step by step, and persisted. Failures are retried with exponential backoff, dead-lettered for operators, and compensated by Saga steps in reverse order. The system is built with React, Express, MongoDB, and WebSockets, and all 157 backend and 17 frontend tests pass. It is designed for a zero-cost deployment; it does not claim exactly-once execution."

## 19.2 2-minute presentation

| Time | Content | Visual or demo |
| --- | --- | --- |
| 0:00-0:15 | Problem: a business process calls several services and fails halfway | One-line example: pay fails after stock reserved |
| 0:15-0:35 | Solution: multi-tenant visual workflow engine with orchestration and Saga | Architecture diagram |
| 0:35-1:00 | Demo or screenshot: build trigger, HTTP task, task, end; run and see trace | Editor |
| 1:00-1:25 | Reliability: retry, backoff, DLQ, compensation reverse order, uncertain states | Retry/Saga diagram |
| 1:25-1:45 | Evidence: 157+17 tests and local load result up to 1,000 concurrent pipelines | p1000 headline table |
| 1:45-2:00 | Honest limits: single API process, best-effort compensation, no exactly-once, live deployment not verified | Status table |

## 19.3 5-minute presentation

| Time | Section | Points to say | Visual |
| --- | --- | --- | --- |
| 0:00-0:30 | Hook | A failed step in a multi-service process leaves data inconsistent | Example |
| 0:30-1:15 | Problem and goals | Multi-tenant safety, ordered execution, failure recovery, zero cost | Problem statement |
| 1:15-2:00 | Architecture | React, Express, MongoDB, optional worker; sync engine; worker only for retries | Architecture diagram |
| 2:00-2:45 | Security and tenancy | API keys, HMAC, verified context, tenant filters, 404 cross-tenant | Tenant sequence |
| 2:45-3:30 | Execution and Saga | Sequential graph walk, snapshot, Saga steps, reverse compensation, partial states | Saga diagram |
| 3:30-4:15 | Reliability | Retry policy, durable tasks, atomic claims, DLQ replay, recovery rules | Retry diagram |
| 4:15-4:45 | Results | Tests pass; load results and limits | p1000 results |
| 4:45-5:00 | Limitations and next step | One API process; plan durable queue and enforced quotas | Status table |

## 19.4 10-minute presentation

| Time | Section | Content | Visual |
| --- | --- | --- | --- |
| 0:00-0:45 | Motivation | Real failure scenario and cost of manual repair | Story slide |
| 0:45-1:45 | Problem and requirements | Functional and non-functional requirements; zero-cost constraint | Requirements table |
| 1:45-3:00 | Architecture and data | Components, nine collections, tenant isolation design | Architecture and ER diagrams |
| 3:00-4:15 | Workflow model and engine | Nodes, DAG validation, snapshot, sequential execution and states | Execution flow |
| 4:15-5:45 | Saga | Forward tracking, compensation, partial and uncertain handling, non-goals | Saga sequence |
| 5:45-7:00 | Retry, DLQ, recovery | Policy, backoff formula, claims, DLQ operations, startup recovery | Retry diagram, formula |
| 7:00-7:45 | Live trace and admin | Ticket auth, events, analytics, roles, quotas display-only | WebSocket flow |
| 7:45-9:00 | Evaluation | Tests, 14 load profiles, p1000 table, interpretation | Results table |
| 9:00-9:35 | Limits and roadmap | Single process, shared DB, sandbox, API-key only; next steps | Limitations and roadmap |
| 9:35-10:00 | Conclusion | What is implemented, what is not, one-line takeaway | Status labels |

## 19.5 10-minute presenter script outline

Use one to three sentences under each heading. Do not read tables aloud; point to them.

1. **Opening.** "When a business process calls several services, a failure in the middle leaves some work done and some not. This project explores how to handle that in a multi-tenant workflow engine."
2. **Architecture.** "The system has a React client, one Express API with the orchestration engine, MongoDB, and an optional worker for retries. New runs execute inside one API process, one step at a time."
3. **Tenancy.** "Tenants are identified only from API keys. A verified tenant context forces tenant filters into every query. Cross-tenant requests return not found."
4. **Workflow.** "Drafts are validated as acyclic graphs and snapshotted per run. Conditions use a safe custom expression grammar."
5. **Saga.** "Each task is tracked before the call. On failure, completed compensatable steps are undone in reverse order. This is best-effort compensation, not ACID rollback."
6. **Retry.** "HTTP tasks can retry with exponential backoff and jitter. Retry state is persisted; workers claim due tasks atomically. Unknown outcomes go to a dead-letter queue instead of being repeated blindly."
7. **Recovery.** "After a crash, interrupted forward runs are failed safely and waiting retries continue. We measured the waiting retry completing about 1.6 seconds after restart."
8. **Trace and admin.** "The browser receives one-time trace tickets for WebSocket updates. Admins see tenant or platform analytics, based on role."
9. **Evidence.** "157 backend tests and 17 frontend tests pass. In local load tests, 1,000 concurrent pipelines completed, 1,312 executions at about 33 per second, with 0 DLQ. Latency grew sharply because one process is the bottleneck."
10. **Limits.** "The project does not have parallel execution, exactly-once effects, enforced quotas, human login, or a verified live deployment. The next step is a durable execution queue with worker leases."

## 19.6 Presentation question handling

- If asked about a claim you did not verify, say: "I did not measure or verify that; the code only shows the intended design."
- If asked about distributed execution, say: "New runs execute sequentially in one API process. The worker role only processes durable retries."
- If asked about exactly-once, say: "No. At-least-once retries with idempotency keys and uncertain outcomes handled conservatively."
- If asked about ROI or research novelty, say: "It is an engineering integration with local evidence, not a novel algorithm or production audit."

---

# 20. Learning Roadmap and Knowledge Checklist

## 20.1 How to use this roadmap

The plan assumes about 10 to 12 hours per week for six weeks. If you have less time, keep the order and stretch the weeks. Do not skip the code-reading weeks. A viva examiner can ask about any line of your own project.

| Week | Theme | Goal | Main book chapters |
| --- | --- | --- | --- |
| 1 | Web and JavaScript foundation | Understand the request-response cycle and the Node event loop well enough to trace one API request | 6, 7 |
| 2 | Backend, MongoDB, and tenancy | Explain and demonstrate tenant isolation and authentication | 8, 9, 10 |
| 3 | Workflow engine and state | Trace an execution by hand from trigger to end, including a condition branch | 3, 4, 10 |
| 4 | Saga, retries, DLQ, and recovery | Explain every failure path and what is not guaranteed | 4, 10, 13 |
| 5 | Frontend, analytics, and performance | Describe the UI flow, analytics formulas, and load-test results | 5, 11, 12 |
| 6 | Revision and defence | Answer all 150 questions and deliver all presentations without notes | 2, 13-22 |

## 20.2 Week 1: Web, JavaScript, and Node.js

**Day 1-2. JavaScript essentials.**
- Variables, functions, objects, arrays, promises, async/await, and error handling.
- Practice: write a small async function that calls two fake services and catches errors.
- Check: can you explain why `await` does not block other requests in Node? (The event loop runs other work while the awaited operation is pending.)

**Day 3-4. HTTP and REST.**
- Methods, status codes (200, 201, 400, 401, 403, 404, 409, 422, 429, 500, 503), headers, JSON bodies, and idempotency.
- Practice: call your API with `curl` or the browser after starting it locally. Try missing key, bad key, and valid key.
- Check: difference between 401, 403, 404, and 409.

**Day 5-7. Node.js and Express.**
- Event loop, `process`, environment variables, middleware order, routing, error middleware.
- Read `backend/src/server.js`, `backend/src/app.js`, and `backend/src/middleware/error.middleware.js`.
- Check: what happens when `MONGODB_URI` is missing at startup? (Startup fails with a safe log and exit code 1.)

## 20.3 Week 2: Database, multi-tenancy, and security

**Day 1-2. MongoDB basics.**
- Documents, collections, indexes, `findOneAndUpdate`, unique indexes, projection, aggregation.
- Practice: run the backend tests once and read the test names. Use `mongodb-memory-server` behavior to understand isolated test databases.

**Day 3-4. Models and indexes.**
- Read the nine models: tenants, apikeys, workflows, workflowexecutions, nodeexecutions, executionevents, sagas, retrytasks, deadletterrecords.
- List every index and its purpose. Pay attention to unique partial indexes for active lock and idempotency, and tenant-leading indexes.
- Check: which index prevents two active executions of the same workflow for one tenant?

**Day 5-6. Tenant isolation.**
- Read `tenant-context.js`, `tenant-scoped-repository.js`, auth middleware, and `tenant-isolation.test.js`.
- Draw the tenant identification sequence from memory.
- Check: why can a client not set `X-Tenant-Id` to another tenant? Why is a WeakSet used? What does it not protect against?

**Day 7. API keys and hardening.**
- Read api-key crypto, authentication, scope/permission checks, SSRF helper, rate limits.
- Check: explain key format, HMAC, pepper, timing-safe comparison, and the DNS rebinding limitation.

## 20.4 Week 3: Workflow engine

**Day 1-2. Graph model and validation.**
- Read `workflow.model.js`, `graph-validation.js`, and `workflow.service.js`.
- Practice: draw a four-node graph with one condition and a cycle. Explain why the cycle is rejected and how DFS finds it.
- Check: difference between draft validity and structural readiness. Why is `draftRevision` checked?

**Day 3-4. Engine path selection.**
- Read `execution.engine.js` and trace a run with a true branch and a run with a false branch.
- Write the sequence of documents and status changes for one simple run.
- Check: how is the next node chosen? Where is the condition evaluated? What if two outgoing edges exist on a non-condition node?

**Day 5. Snapshot and idempotency.**
- Read how workflow snapshots are built, hashed, and stored; how canonical JSON and idempotency keys work.
- Check: same key + same input, same key + different input, no key but another active run. What happens in each case?

**Day 6-7. State machine.**
- Read the transition tables and repository transition logic.
- Practice: write all allowed execution transitions on paper. Try an illegal transition in a test or in your head.
- Check: what does compare-and-set mean in the update filter? How does it prevent concurrent illegal moves?

## 20.5 Week 4: Saga, retries, DLQ, and recovery

**Day 1-2. Saga forward tracking and compensation.**
- Read `saga.service.js`, `saga.repository.js`, and `compensation.registry.js`.
- Practice: three completed task steps, fourth fails. Which steps compensate, in what order, and what is each final status?
- Check: why reverse order? What happens when a compensation fails or is uncertain?

**Day 3-4. Retry policy.**
- Read `retry.policy.js` and `retry.scheduler.js`.
- Practice: compute delays for `initial=100 ms, multiplier=2, max=2000 ms, jitter=0.2` and explain the range at each attempt.
- Check: which failures are retryable? Why is 400 not retried? How does `Retry-After` interact with the cap and total budget?

**Day 5. Durable retry claims.**
- Read the claim update, claim expiry handling, and the concurrency test.
- Check: how do two workers avoid claiming the same retry? What happens when a claim expires and why is it not retried?

**Day 6. DLQ.**
- Read DLQ creation, listing, replay, resolve, attempts, and tests.
- Check: does replay rerun the old execution or start a new one? What does "resolve" prove and not prove?

**Day 7. Recovery.**
- Read the recovery code and `execution-recovery.test.js`.
- Check: what happens to a RUNNING forward execution, a RUNNING compensation, a pending retry, and an expired claim after restart?

## 20.6 Week 5: Frontend, analytics, and performance

**Day 1-2. React and editor.**
- Read `App.jsx`, the editor page, canvas, config panel, workflow store, and validation panel.
- Check: list the editor routes. How do undo/redo and revision conflict work? What are the real UI limits?

**Day 3. Trace and WebSocket.**
- Read trace ticket issuance, WebSocket gateway, publisher, client socket helper, and trace store.
- Check: why use a ticket? What happens on reconnect? Why do worker-process retry events not appear live in the API trace panel?

**Day 4. Admin analytics.**
- Read admin routes, permissions, analytics repository, and dashboard reducer.
- Check: what is the exact percentile formula? What is the difference between tenant dashboard and platform view? Are quotas enforced?

**Day 5. Performance evidence.**
- Read `docs/performance-report.md` and the profile summaries.
- Memorise the p1000 headline: 1,000 VUs, 1,312 completed, 32.91 exec/s, HTTP p95 about 27.5 s, execution p95 about 22.1 s, RSS max 626 MB, 0 DLQ.
- Check: what is the bottleneck, and what do these results not prove?

**Day 6. Testing.**
- Read the test file list and what each suite proves. Be ready to name at least six suites and the scenario each covers.
- Check: 157 backend and 17 frontend tests pass; no browser E2E; no live Atlas tests.

**Day 7. Revision of limitations.**
- Read Chapters 13 and 14. For each limitation, say one sentence on cause, effect, and fix.

## 20.7 Week 6: Defence and revision

- Answer 25 questions per day from Chapter 18 without looking. Mark weak answers for review.
- Give the 30-second, 2-minute, 5-minute, and 10-minute presentations aloud, timed.
- Rehearse the master flow diagram with a blank sheet: draw it from memory, then compare.
- Hold a mock viva with a friend who challenges claims such as "distributed", "exactly-once", and "tenant isolated".
- Prepare three concrete improvement proposals (durable execution queue, quota enforcement, structured task forms) with how and why.
- Rest the day before. Review only the status table, headline results, and limitations.

## 20.8 Prerequisites checklist

| Topic | Must be able to do | Book chapter |
| --- | --- | --- |
| JavaScript | Write and read async functions, objects, and error handling | 6 |
| HTTP | Explain methods, status codes, headers, and JSON | 9 |
| Node.js | Explain event loop, modules, and process startup | 6, 7 |
| Express | Explain middleware order and error handling | 7, 9 |
| MongoDB | Explain documents, indexes, filters, and atomic updates | 8 |
| Data structures | Explain graphs, DFS, and complexity O(V+E) | 10 |
| Databases | Explain ACID, transactions, and eventual consistency | 10, 21 |
| Security | Explain authentication, authorization, hashing, HMAC, SSRF, rate limits | 9, 21 |
| Testing | Explain unit versus integration tests and what they do not prove | 12 |
| WebSocket | Explain handshake, subscribe protocol, and reconnect sync | 9 |

## 20.9 Knowledge checklist

Mark each item only when you can explain it without notes and point to the file that implements it.

**Architecture**
- [ ] Difference between browser, API, MongoDB, external service, and optional worker.
- [ ] New runs execute in one API process; worker only processes durable retries.
- [ ] Why there is no Redis and what that costs.
- [ ] Prepared deployment files versus verified deployment.

**Tenancy and security**
- [ ] Key format, HMAC pepper, timing-safe compare, one-time raw key.
- [ ] Tenant ID comes from key only; spoof headers/body/query rejected.
- [ ] Verified context WeakSet and tenant-scoped repositories.
- [ ] Cross-tenant response is 404; shared DB has no row-level security.
- [ ] Roles and scopes; provision script is the only tenant creation path.
- [ ] SSRF rules and the DNS rebinding caveat.

**Workflows**
- [ ] Node types and one-trigger/at-least-one-end rule.
- [ ] Draft validity versus structural readiness; revision conflict.
- [ ] DFS cycle detection and O(V+E).
- [ ] Custom condition grammar, no `eval`, no boolean operators.
- [ ] Snapshot is immutable and labelled `draft:<revision>`.
- [ ] No publishing, versions, webhook, or schedule execution.

**Execution and Saga**
- [ ] Execution statuses, node statuses, terminal states.
- [ ] Sequential path selection; one branch only; no parallel steps.
- [ ] Trigger types and conditions are non-compensatable task steps? (Task nodes are Saga steps; control nodes are not.)
- [ ] Forward step persisted before the effect.
- [ ] Reverse compensation order; only completed, compensatable steps with PENDING or FAILED compensation.
- [ ] Compensation handlers `http_request` and `noop`.
- [ ] Partial and uncertain compensation; best effort, not ACID.

**Retry, DLQ, recovery**
- [ ] Retryable categories and default retryable status codes.
- [ ] Backoff formula with cap, jitter, Retry-After floor, and total budget.
- [ ] Durable RetryTask, atomic claims, claim expiry -> UNCERTAIN.
- [ ] DLQ replay creates a new run; resolve is an acknowledgement.
- [ ] Startup recovery rules for forward, compensation, pending retry, and running compensation.
- [ ] Inline auto-drive versus scheduler mode.

**Evidence**
- [ ] Test counts and names of key suites.
- [ ] p1000 headline numbers and environment.
- [ ] Bottleneck interpretation and what local tests do not prove.
- [ ] At least ten limitations and three realistic improvements.

---

# 21. Additional Investigation: Multi-Tenancy, Workflow Engine, Saga and Distribution Truth

This chapter is a deeper, evidence-based investigation of four questions:

1. What does multi-tenancy really guarantee here?
2. What does the workflow engine really do, compared with common engine categories?
3. What does Saga really guarantee here, and what does it not?
4. What is genuinely distributed in this project, and what is a local process claim?

The method is: read the implementation and tests, compare with published research and established system designs, and label every claim with its evidence and boundary. No claim here depends on a live deployment, because none was verified.

## 21.1 Investigation questions and evidence sources

| Question | Primary evidence |
| --- | --- |
| How is tenant identity established and enforced? | `backend/src/middleware/auth.middleware.js`, `tenant-context.js`, `tenant-scoped-repository.js`, `tenant-isolation.test.js` |
| Where is isolation weak? | Model design, shared collections, admin repository, absence of DB row security |
| How does the engine schedule work? | `execution.engine.js`, `execution.service.js`, `retry.scheduler.js` |
| How does Saga behave on failure and crash? | `saga.service.js`, `saga.repository.js`, `compensation.registry.js`, `execution-saga.test.js`, `execution-recovery.test.js` |
| What is distributed? | `server.js`, `app.js`, `retry.scheduler.js`, `trace.gateway.js`, `trace.publisher.js`, deployment files |
| How reliable is the evidence? | 157 + 17 tests, 14 local load profiles, `docs/FINAL_PROJECT_REPORT.md`, `docs/performance-report.md` |

## 21.2 Multi-tenancy truth

### Models and where this project sits

| Isolation model | How it works | Cost | Isolation strength | This project |
| --- | --- | --- | --- | --- |
| Database per tenant (silo) | Separate database per customer | Highest | Strongest; separate credentials and backups possible | No |
| Schema per tenant | Shared database, separate schema | Medium | Good on SQL engines; not used here | No |
| Shared database, shared tables (pool) | Same tables, `tenantId` on rows | Lowest | Depends entirely on application filtering | **Yes** |
| Hybrid | Pool small tenants, silo large tenants | Varies | Tiered | No |

**Truth 1: tenancy is pooled with application-enforced isolation.** All tenants share one MongoDB database and nine collections. Some records are platform-owned (tenants, platform-admin keys); most records carry a required immutable `tenantId`.

**Truth 2: the tenant boundary is the API key.** Tenant identity is taken from the key record, never from request input. A second check rejects conflicting `X-Tenant-Id`, body `tenantId`, or query `tenantId`. The authenticated key's tenant is loaded and checked active and not expired.

**Truth 3: in-process context prevents forged tenant objects.** `createVerifiedTenantContext` freezes a context object and registers it in a module private WeakSet. `requireTenantContext` accepts only objects in that WeakSet. A request handler cannot fabricate `{ tenantId: 'victim' }` and pass it to a repository.

**Truth 4: repositories enforce tenant filters, indexes reinforce them.** Tenant-owned repository methods call `requireTenantContext`, then inject `tenantId` into filters, updates, and documents. Indexes lead with `tenantId`. Unique indexes are scoped by tenant, so one tenant cannot block another through uniqueness.

**Truth 5: cross-tenant reads hide existence.** A lookup by ID for another tenant returns 404. Tests cover workflows, executions, nodes, Sagas, DLQ, and admin endpoints.

**Truth 6: isolation is not confidentiality from the platform or database operator.** There is no field-level encryption per tenant and no database row-level security. A bug in a query, a malicious platform admin, or anyone with MongoDB credentials could read across tenants. The design relies on a small, reviewed repository layer and tests.

**Truth 7: noisy neighbours are only partly controlled.** API rate limits are per IP and per tenant, and sandbox concurrency is bounded. Quotas exist on tenant records and appear in analytics, but they are not enforced before create or execute. One tenant can still consume most of the single API process, the database pool, or the retry scheduler's batch capacity.

**Truth 8: tenant lifecycle is minimal.** Tenants are created or suspended only through `provision-tenant.js` with direct database access. Tenants have status, quota fields, optional sandbox restrictions, and optional allowed private-network flags. There is no self-service onboarding, billing, deletion workflow, or per-tenant encryption key.

**Truth 9: admin access is a deliberate controlled crossing.** Tenant admins see only their own tenant dashboard and failures. Platform admins see bounded cross-tenant aggregates through the platform endpoints. Both are permission-checked, and tests confirm tenant admins cannot reach platform routes.

**Truth 10: the WeakSet context is process-local.** If an execution queue moves work to another process, the receiving process must build its own context from authenticated or persisted data. The current architecture avoids this because new executions run in the API process only.

**Verdict for multi-tenancy:** Application-level tenant isolation is **implemented and tested for API paths**. Physical, cryptographic, and side-channel isolation are **not implemented**. Say "tenant-scoped by verified context and tested cross-tenant denial", not "tenants are completely isolated".

## 21.3 Workflow engine truth

### Engine categories in the industry

| Category | Typical examples | Main emphasis | How our project differs |
| --- | --- | --- | --- |
| Durable execution engines | Temporal, Cadence, AWS Step Functions | Workflows as code or state machine definitions; event history; timers; long waits; retries; scalable workers | Our engine is synchronous and linear, with no event-sourced replay, timers, or long-running waits beyond retry wait |
| BPMN process engines | Camunda and similar | Visual business processes, human tasks, gateways, BPMN standard | Our editor is a simple custom DAG; no BPMN, no human tasks, no parallel gateways |
| Data pipeline orchestrators | Apache Airflow and similar | Scheduled batch DAGs, operators, backfills | Ours is request-driven, not a batch scheduler; no cron execution |
| Queue-centric workflow services | Netflix Conductor and similar | JSON workflow definitions, worker polling over queues, many task types | Ours is one process with direct handler calls; no queues or independent task workers |
| Lightweight application libraries | Saga/state-machine libraries in application code | Embed workflow logic in one service | Ours is a standalone service with UI, API, persistence, tracing, and analytics |

These examples illustrate categories. Specific features of each product were not tested in this project; the comparison is conceptual.

### What the engine does implement

1. **Graph definition with validation.** One trigger, at least one end, task and condition nodes, branch handles, no cycles, bounded size. Custom expression grammar with allowlisted paths and literal comparisons.
2. **Draft editing with optimistic concurrency.** `draftRevision` conflict detection; frontend undo/redo; server and client validation.
3. **Immutable run snapshot.** Each execution stores the validated normalized snapshot and a SHA-256 hash; the label is `draft:<revision>`.
4. **Persistent state machine.** Execution, node, Saga, retry, and DLQ states with validated transitions and atomic compare-and-set updates.
5. **Sequential orchestration.** One active path per run; conditions select one branch; each node is persisted before and after the handler call.
6. **Task handlers.** External HTTP request with SSRF checks, timeout, retry policy, and idempotency header; Worker Thread sandbox transformation; simulated email; no-op; HTTP compensation. (Confirmed handlers by the project's task and compensation registries.)
7. **Durable retry wait.** HTTP task retries persist a `RetryTask` and either wait inline or let the scheduler resume the execution.
8. **Saga compensation on final failure.** Reverse order over completed compensatable steps; HTTP and no-op handlers.
9. **Operator tooling.** DLQ listing, attempts, replay as a new run, and resolve with note.
10. **Observation.** Live WebSocket trace using one-time tickets, REST history, and admin analytics.

### What the engine does not implement

| Capability common in mature engines | Present here? | Consequence |
| --- | --- | --- |
| Parallel branches and joins | No | One path only; slow sequential HTTP chains |
| Fan-out over a collection | No | No map/forEach pattern |
| Loops with counters | No (cycles rejected) | Limited iterative business logic |
| Publishing and immutable versions | No | Runs use the saved draft snapshot |
| Webhook, schedule, or event triggers | Trigger types exist, but not wired | Manual start only |
| Change Streams listener | No | Cannot start workflows on database changes |
| Signal or human task waiting | No | A WAITING state exists only for retry scheduling |
| Long timers (hours or days) | No | Execution deadline caps runs; retry budget default is short |
| Durable event-sourced replay | No | Crashed forward runs fail safely rather than replay from history |
| Typed data mapping between nodes | No | All nodes share the execution input; HTTP output is not passed downstream |
| Structured connector library | No | Raw HTTP config required |
| Multi-worker execution pool | No | One API process executes all new runs |
| Task queues or brokers | No | No decoupled task workers; worker role handles retries only |
| BPMN standard compliance | No | Custom node model |
| Full audit UI and version diff | No | Events and history APIs exist; UI shows execution trace |

### Scheduling truth

The word "scheduler" appears in two places, and they are different:

1. **Forward node order.** This is a sequential walk inside the engine. There is no queue, no parallel dispatch, and no per-node claim. Any description of "distributed task scheduling" would be false.
2. **Durable retry scheduler.** This is a real polling loop in the API or worker process. It claims due `RetryTask` records atomically, bounded per tenant and in concurrency, and resumes waiting executions. This is the only multi-process scheduler.

### Engine verdict

It is a **real, working, tested, single-process, sequential workflow engine with persistent state, retry waits, and Saga compensation**, suitable for learning, demonstrations, and low-volume internal workflows. It is **not** a general-purpose durable execution platform, BPMN engine, or parallel DAG orchestrator. Workflow outputs are audit data, not data passed to later nodes.

## 21.4 Saga truth

### Theory versus this implementation

Garcia-Molina and Salem (1987) described Sagas as sequences of subtransactions with compensating transactions, with recovery either by backward compensation or forward completion depending on the Saga type. The original context is database transactions. Modern microservice Sagas apply the idea to independent services with no shared transaction manager (Richardson, 2018; Laigner et al., 2021).

| Dimension | Original Saga concept | This project |
| --- | --- | --- |
| Scope | Subtransactions in a long-lived transaction | Task nodes within one execution |
| Atomicity | All-or-nothing logical result via compensation | Best-effort logical compensation; partial state possible |
| Isolation | Intermediate states may be visible; original paper discusses anomalies and variants | Intermediate external effects are visible; no isolation controls |
| Compensation ordering | Reverse order for backward recovery | Reverse order of completed compensatable steps |
| Recovery | Log-based recovery of subtransactions | Persisted forward and compensation step records; startup recovery |
| Failure during compensation | Compensations must be retryable/idempotent | Compensations retried a bounded number of times; uncertain cases not repeated |
| Pivot / retryable steps | Some Saga variants distinguish retryable, pivot, and compensatable subtransactions | Not modelled explicitly; author chooses compensation per task |
| Forward recovery | Complete remaining steps | Not implemented; failed runs do not resume forward |

### Guarantees that hold

- If a run fails at a task, every earlier task node that completed and has a compensatable step is selected for compensation in reverse order.
- A compensation step is recorded as running before the external compensation request. A persisted completed compensation is never repeated.
- Compensations after failure run safely after restart only for never-attempted or recorded-failed steps; running and uncertain steps are not auto-repeated.
- A failed or uncertain compensation does not stop later compensations; the final Saga state records partial completion.
- DLQ and attempt records preserve evidence for an operator.

### Guarantees that do not hold

- **No atomicity across services.** A crash or permanent compensation failure can leave some effects undone and others not.
- **No isolation.** Other observers can see intermediate external effects while the Saga runs or remains partial.
- **No exactly-once effect.** HTTP attempts and compensations rely on external idempotency. If the receiver ignores the key and the response is lost, a duplicate effect is possible.
- **No automatic resolution of uncertainty.** `UNCERTAIN` steps wait for an operator.
- **No guaranteed business reversal.** A compensation can be semantically wrong for the business, and local actions may have no undo.
- **No Saga-wide durability of live trace.** Trace is in memory; persisted Saga and node records are the source of truth.
- **No distributed transaction protocol.** No 2PC, no XA, no multi-document MongoDB transactions.

### Failure scenarios and what the project does

| Scenario | Forward effect | Compensation effect | Final state | What an operator must know |
| --- | --- | --- | --- | --- |
| Task 1 succeeds, task 2 fails permanently with no retry, task 1 has compensation | Task 1 effect happened, task 2 did not | Task 1 compensation succeeds | Saga COMPENSATED; execution COMPENSATED | Business effect was reversed by an external call |
| Same, but task 1 compensation fails after retries | Task 1 effect happened | Compensation failed | Saga PARTIALLY_COMPENSATED; execution FAILED; DLQ | Manual repair may be needed |
| Crash while a forward HTTP task is RUNNING | Unknown whether external effect happened | Earlier safe compensations may resume; running step is UNCERTAIN | Forward run FAILED (`EXECUTION_INTERRUPTED`); Saga compensates required steps | Do not blindly repeat the uncertain forward call |
| Crash while a compensation HTTP call is RUNNING | Forward step had completed | That compensation is UNCERTAIN and not repeated | Saga PARTIALLY_COMPENSATED; execution FAILED | Check external service or retry manually via a separate process |
| Retry claim expires while a retry may have called the external service | Unknown | Failure handling runs; DLQ OPEN; no automatic repeat | Waiting execution fails with compensation as needed | Confirm outcome before replay |
| Retry succeeds on a later attempt | Task effect happened once or more depending on receiver idempotency | Not needed unless a later step fails | Execution continues or COMPLETED | Receiver idempotency determines duplicate risk |

### Why "compensable" is not always true

Business actions differ. Cancelling a reservation or refunding a payment is a natural compensation. Sending a non-retractable email, charging a card with a non-idempotent provider, or shipping a physical parcel may not be fully reversible. The engine cannot know this. It only sees a handler configuration. Therefore compensation correctness is a **business design responsibility**, not an engine guarantee.

### Saga verdict

It is an **orchestrated, persisted, best-effort Saga** over a linear task sequence, with reverse-order compensation, bounded compensation attempts, and conservative uncertain handling. It is a faithful engineering adaptation of the Saga idea, not an ACID distributed transaction and not a complete implementation of every Saga variant.

## 21.5 Distribution truth

### Element-by-element: what is distributed?

| Element | Separate process or machine? | Distributed behavior | Evidence |
| --- | --- | --- | --- |
| Browser client | Yes, user device | Calls API over HTTP/WebSocket | `frontend/` |
| Express API | One process | All new workflow runs execute here | `server.js`, `execution.service.js` |
| MongoDB | Separate service, possibly a replica set on Atlas | Shared durable store; replication managed by MongoDB | Mongoose connection, models |
| Optional retry worker | Separate process | Claims due retries in MongoDB, resumes waiting executions | `PROCESS_ROLE=worker`, `retry.scheduler.js` |
| External HTTP service | External process | Network call with unknown outcome on timeout | `http-task.js` |
| WebSocket trace | In API process | In-memory pub/sub to local subscribers | `trace.publisher.js`, `trace.gateway.js` |
| Sandbox Worker Threads | Same OS process | Concurrency isolation and resource caps, not process or host isolation | `sandbox.manager.js` |
| Deployment manifests | Separate containers/pods designed | Not run or verified in this project | `Dockerfile`, `deploy/k8s/` |

### What is genuinely distributed

1. **Client-to-server communication.** HTTP and WebSocket over a network boundary.
2. **Server-to-database.** Network protocol to MongoDB, with a connection pool.
3. **Server-to-external-service.** HTTP task calls and compensation calls cross network boundaries, with partial failure.
4. **Multi-process retry coordination.** Two or more processes (API and worker, or multiple workers) can safely coordinate retry claims through atomic MongoDB updates.
5. **Crash and restart recovery.** Durable state outlives one process, as demonstrated by the recovery scenario.

### What is not distributed

1. **New workflow execution.** Synchronous, sequential, one process. No worker dispatch for new runs.
2. **Parallel node execution.** Not implemented.
3. **Consensus.** No Raft, Paxos, or custom leader election. MongoDB handles primary election. Some recovery runs at process startup with an atomic claim; it is not a consensus protocol.
4. **Message bus or broker.** None.
5. **Cross-process live tracing.** No bridge from worker process to API trace subscribers.
6. **Multi-replica API safety.** Not supported because rate limits, trace tickets, trace pub/sub, and recovery are process-local.
7. **True sandbox isolation.** Worker Threads are not a hostile-code boundary.
8. **Independence of the database.** MongoDB is a single logical dependency for all writes. If it is unavailable, the API cannot function.

### Consistency matrix

| Operation | Mechanism | Consistency | Failure behavior |
| --- | --- | --- | --- |
| Mark node RUNNING / retry | Single-document compare-and-set | Atomic for that document | Conditional update fails if state changed |
| Create execution with active lock / idempotency | Unique indexes plus re-read | Prevent duplicates under racing requests | 409 conflict or existing execution returned |
| Claim due retry | Single-document findOneAndUpdate | Only one owner | Another worker gets no task or a different one |
| Record forward step before call | Single-document insert/update | Durable before external effect | If crash after step record but before call, compensation may run unnecessarily (a business risk, not a duplicate) |
| External HTTP effect vs local record | External call then status update | Not atomic | Crash leaves running/uncertain state; recovery marks uncertain |
| Compensation effect vs local record | External call then compensation status | Not atomic | Uncertain compensation not repeated |
| Saga final state vs external reality | Multiple records written separately | Eventually recorded; may not reflect reality if a compensation failed silently | Partial/uncertain states, DLQ, operator review |
| Execution status across records | Multiple documents updated in sequence | No snapshot isolation across documents | Recovery and state checks handle some partial cases; not full transactional consistency |
| Admin analytics read | Aggregation queries over current records | Read-committed style view; not a consistent cross-collection snapshot | Counts may shift between queries |
| Retry scheduler resume | Claim then transition execution | Guarded per-document; not global transaction | Claim expiry yields uncertain DLQ |

### CAP and practical meaning

The CAP theorem concerns a partitioned distributed data store. In practice, MongoDB is a replicated store managed by a primary. The application does not let users choose between consistency and availability; it uses MongoDB's behavior and treats writes as dependent on the primary. The project's consistency of business processes is **eventual and best effort**, not a CAP-tradeoff claim. External services are separate systems with their own availability and consistency.

### Exactly-once analysis

| Layer | What the project can prevent | What remains possible |
| --- | --- | --- |
| HTTP request to API | Duplicate active execution by lock; duplicate request with same idempotency key returns the same run | Two different executions can perform equivalent business actions if keys are not reused |
| Retry claiming | Two workers cannot claim the same retry record at the same instant | A crash after the external call and claim expiry causes no auto-repeat; duplicate is avoided by stopping, not by confirmation |
| External HTTP task | Duplicate attempts within a node send the same `Idempotency-Key` | Receiver may ignore the key, so effects can duplicate |
| Compensation | A completed compensation is not repeated; uncertain ones are not auto-repeated | Manual reconciliation or replay can still duplicate if done incorrectly |
| DLQ replay | Starts a new execution with an idempotency key | It is a new run; the old effects may still exist |

**Conclusion:** The system moves duplicate risk to the receiver and to explicit operator decisions. It does not provide exactly-once delivery or exactly-once effects.

### Distributed guarantees: the honest one-sentence answer

"New runs execute sequentially in one API process; only retry scheduling and recovery coordination are multi-process, using atomic MongoDB claims; HTTP calls add real network partial failure, which the system handles with retries, idempotency keys, conservative uncertain states, DLQ, and best-effort Saga compensation."

## 21.6 Validity and maturity of the evaluation

| Validity type | Threat | How the project reduces it | Remaining gap |
| --- | --- | --- | --- |
| Construct validity | Metrics may not mean what the words imply | Clear definitions for throughput, latency, active pipelines, execution overlap | "Executing pipelines" means persisted overlap, not strict instant-by-instant proof |
| Internal validity | Shared VM, single runs, mocks, rate limits raised | Fixed profile scripts, committed JSON reports, isolated database per run, same harness | No repeated trials with confidence intervals; VM noise; local mock instead of real network |
| External validity | Results may not generalise | Local results labelled local; environment documented | Not tested on Atlas, Render, Docker, Kubernetes, or real third-party latency |
| Reliability of tests | Passing tests may hide gaps | 157 backend and 17 frontend tests; concurrency and failure-path tests | No browser E2E, no replica-set tests, no chaos tests, no coverage target |
| Honesty | Claims may exceed evidence | Status labels, explicit limitations chapter | Presentation depends on the presenter repeating the boundaries |

**Maturity statement.** This is a working prototype with unusually strong failure-path tests for a student project. It is not production-ready for an SLA-bound or regulated multi-tenant workload. The main reasons are single-process execution and API state, application-only isolation, best-effort compensation, limited sandbox, and no live deployment verification.

## 21.7 Final implementation comparison table

This is the final comparison requested between the intended requirements, common industry approaches, and what actually exists in this project. Status values are limited to: **Implemented and verified**, **Partial**, **Prepared, not verified**, and **Not implemented**.

| # | Requirement or capability | Common industry approach | This project (actual) | Status | Evidence and boundary |
| ---: | --- | --- | --- | --- | --- |
| 1 | Multi-tenant data separation | Shared schema with tenant column, or schema/database per tenant | Shared MongoDB collections with immutable `tenantId`, verified context, tenant-scoped repositories, tenant-leading indexes | Implemented and verified | `tenant-context.js`, `tenant-scoped-repository.js`, `tenant-isolation.test.js`; no DB row-level security |
| 2 | Tenant authentication | OIDC, sessions, API keys | HMAC-hashed API keys with pepper, scopes, roles; raw key shown once | Implemented and verified | `api-key-auth.test.js`; key kept in browser memory, no human login |
| 3 | Tenant lifecycle | Self-service onboarding and billing | CLI provisioning script only, with suspend support | Partial | `provision-tenant.js`; no public tenant creation or billing |
| 4 | Quota and noisy-neighbour control | Per-tenant quotas, rate limits, isolation tiers | IP and tenant rate limits, sandbox worker cap, quotas displayed only | Partial | Rate-limit tests and analytics; quotas not enforced |
| 5 | Visual workflow definition | BPMN or JSON/YAML DSL with visual editor | React Flow canvas, four node types, custom expression conditions, draft JSON | Implemented and verified (state and build tests only) | `frontend/tests/workflow-editor.test.js`; UI not visually reviewed in the final phase; config panel is plain text |
| 6 | Workflow validation | Schema and model-specific validation | Server and client validation, DFS cycle detection, structure readiness, safe condition parser | Implemented and verified | `workflow-graph-validation.test.js`, `workflow-draft.test.js`; no boolean combinators |
| 7 | Workflow versioning and publishing | Immutable versions and deployments | Draft snapshot labelled `draft:<revision>`; no publish flow | Partial | Snapshot protects running executions; no versions |
| 8 | Workflow triggers | Manual, webhook, schedule, event | Manual execution endpoint only; other trigger types exist in schema/UI but not wired | Partial | Manual start verified; webhook, schedule, Change Streams **not implemented** |
| 9 | Workflow execution model | Parallel DAG, durable task workers, event-sourced replay | Sequential single-process graph walk along one path | Implemented and verified, with limits | `execution-saga.test.js`; parallel branches **not implemented** |
| 10 | Durable execution state | Durable event history and resume from failure point | Persisted executions, nodes, events, Sagas; interrupted forward runs fail safely, not resume | Partial | `execution-recovery.test.js`; safe by design, less convenient |
| 11 | State transition safety | Transactions or optimistic locking | Compare-and-set single-document transitions with validated state tables | Implemented and verified | `execution-state-machine.test.js`, `execution.repository.js`; no multi-document transactions |
| 12 | Idempotent start | Idempotency keys and deduplication | Canonical SHA-256 request hash plus unique partial indexes; active-execution lock | Implemented and verified | `execution-saga.test.js`; request-level only, business semantics depend on key use |
| 13 | Saga orchestration | Central orchestrator or event choreography | One central orchestrator, one Saga per execution, forward steps persisted before side effects | Implemented and verified | `saga.service.js`, `execution-saga.test.js`; orchestration only |
| 14 | Saga compensation | Reverse compensation, sometimes forward recovery and pivot steps | Reverse order over completed compensatable steps; HTTP and no-op handlers; bounded retries; no forward recovery | Implemented and verified, with limits | `execution-saga.test.js`; best effort, partial and uncertain outcomes possible |
| 15 | Exactly-once effects | Receiver deduplication, transactional outbox/inbox | `Idempotency-Key` on HTTP calls; uncertain outcomes not auto-repeated | **Not guaranteed** (receiver-dependent) | Documented in `docs/FINAL_PROJECT_REPORT.md`; no exactly-once claim |
| 16 | Automatic retries | Broker delayed retries or engine timers | HTTP-only policy, exponential backoff with jitter, Retry-After, total budget; persisted `RetryTask` | Implemented and verified | `retry-policy.test.js`, `execution-retry-dlq.test.js`; only HTTP tasks; polling scheduler |
| 17 | Durable work distribution | Broker and worker pool | Atomic MongoDB claims; separate worker role; bounded per-tenant scheduling and concurrency | Implemented and verified | `retry-scheduler-concurrency.test.js`, `worker-role.test.js`; retries only, not new executions |
| 18 | Failure recovery after crash | Event-sourced replay or lease recovery | Startup claim; interrupted forward runs failed; safe compensation resumed; expired claims become uncertain | Implemented and verified | `execution-recovery.test.js`; no forward auto-resume |
| 19 | Dead-letter handling | Dead-letter queue with redrive | DLQ records, listing, attempts, replay as new run, resolve with note | Implemented and verified | `execution-retry-dlq.test.js`; no automatic redrive policy |
| 20 | Live execution tracing | Distributed tracing, log aggregation, event streams | One-time ticket WebSocket subscriptions, in-process pub/sub, REST reconciliation | Implemented and verified, with limits | `execution-trace.test.js`; in-memory, not durable; worker events not bridged |
| 21 | Code sandbox | Containers, gVisor, or isolated VMs | Worker Thread plus restricted `vm`, time, memory, size, and concurrency caps | Implemented and verified, with security limit | `execution-sandbox.test.js`, `sandbox.test.js`; not a hostile-code boundary |
| 22 | Analytics and admin | Monitoring stack and dashboards | Tenant and platform analytics, exact interpolated percentiles, failure heatmap, quotas | Implemented and verified | `admin-dashboard.test.js`; display only for quotas; no Prometheus or OpenTelemetry |
| 23 | Message broker | Kafka, RabbitMQ, SQS, Redis | None; direct calls, polling, MongoDB, in-process WebSocket | Not implemented (by design) | Zero-cost constraint |
| 24 | Parallel or distributed execution of new runs | Durable execution workers with leases | None; single API process | Not implemented | Throughput limited; API cannot be safely replicated |
| 25 | Database transaction management | ACID transactions or 2PC | Single-document atomic updates and unique indexes only | Not implemented (deliberate) | No multi-document transactions; compensation instead |
| 26 | Public API documentation | OpenAPI and docs portal | `/api/v1/openapi.json` and `/docs`; docs disabled in production unless enabled | Implemented and verified | Public routes; production flag documented |
| 27 | Automated tests | Unit, integration, E2E | 157 backend and 17 frontend tests pass | Implemented and verified, with gaps | No browser E2E, no Atlas or replica-set test, no coverage threshold |
| 28 | Load and performance evidence | Benchmarks on target infrastructure | 14 local profiles, up to 1,000 VUs, 1,312 completed executions at 32.91/s, p95 HTTP about 27.5 s, 0 DLQ | Implemented and verified locally | Local ephemeral MongoDB, mock service, shared VM; not production evidence |
| 29 | Container and orchestration manifests | Docker Compose, Kubernetes, CI/CD | Multi-stage Dockerfile, Compose, worker role, Kubernetes manifests, Render Blueprint, CI | Prepared, not verified | Docker, Compose, Kubernetes, Render not run here |
| 30 | Live deployment and operations | Managed production deployment with backups and monitoring | No live URL, no verified Atlas connection, no automated backups, no on-call | Not implemented or not verified | Free-tier target only; `mongodump` documented manually |

## 21.8 Investigation conclusions

1. **Multi-tenancy is real at the API layer, not absolute.** The implementation shows careful tenant scoping with verified context and strong negative tests. It is still a shared-database design and must be described that way.
2. **The engine is a genuine sequential workflow engine with durable state and failure tooling, not a modern distributed orchestrator.** Its value is transparency, testability, and low cost. Its limits are single-process execution, no parallel branches, no versions or non-manual triggers, and no data mapping between nodes.
3. **The Saga is an honest best-effort adaptation.** Forward tracking before side effects, reverse compensation, bounded compensation attempts, and no automatic repetition of uncertain outcomes are sound safety choices. Partial states and dependence on receiver idempotency are unavoidable boundaries.
4. **Distribution is partial and specific.** Client, database, external HTTP services, and optionally retry workers are across process or network boundaries. Execution of new runs is not distributed. Both facts should be stated together.
5. **The evidence fits a prototype.** Automated tests are broad on failure paths; load tests are local and well documented. Production readiness, live deployment, hostile-code sandbox security, and formal research novelty are not established.

---

# 22. References

The literature below is cited in Chapter 2, where each work is analysed in detail. Bibliographic details follow the entries in that chapter. No reference was invented for this book.

## 22.1 Research papers and standards

1. Garcia-Molina, H., and Salem, K. (1987). Sagas. ACM SIGMOD Record, 16(3), 249-259. DOI: 10.1145/38713.38742.
2. Lamport, L. (1978). Time, Clocks, and the Ordering of Events in a Distributed System. Communications of the ACM, 21(7), 558-565. DOI: 10.1145/359545.359563.
3. Fischer, M. J., Lynch, N. A., and Paterson, M. S. (1985). Impossibility of Distributed Consensus with One Faulty Process. Journal of the ACM, 32(2), 374-382. DOI: 10.1145/3149.214121.
4. Gray, J., and Lamport, L. (2006). Consensus on Transaction Commit. ACM Transactions on Database Systems, 31(1), 133-160. DOI: 10.1145/1132863.1132867.
5. Helland, P. (2012). Idempotence Is Not a Medical Condition. ACM Queue, 10(4). DOI: 10.1145/2181796.2181798.
6. Kreps, J., Narkhede, N., and Rao, J. (2011). Kafka: a Distributed Messaging System for Log Processing. NetDB Workshop (ACM SIGMOD Workshop on Networking Meets Databases). No DOI assigned.
7. Lewis, J., and Fowler, M. (2014). Microservices. martinfowler.com article. https://martinfowler.com/articles/microservices.html
8. Dragoni, N., Giallorenzo, S., Lluch Lafuente, A., Mazzara, M., Montesi, F., Mustafin, R., and Safina, L. (2017). Microservices: Yesterday, Today, and Tomorrow. In Present and Ulterior Software Engineering, Springer. DOI: 10.1007/978-3-319-67425-4_12.
9. Bezemer, C.-P., and Zaidman, A. (2010). Multi-tenant SaaS applications: maintenance dream or nightmare? Joint ERCIM Workshop on Software Evolution and International Workshop on Principles of Software Evolution (IWPSE-EVOL). DOI: 10.1145/1862372.1862393.
10. Laigner, R., Zhou, Y., Vaz Salles, M. A., et al. (2021). Data Management in Microservices: State of the Practice, Challenges, and Research Directions. Proceedings of the VLDB Endowment, 14(13).
11. Mell, P., and Grance, T. (2011). The NIST Definition of Cloud Computing. NIST Special Publication 800-145. DOI: 10.6028/NIST.SP.800-145.

## 22.2 Books

12. Richardson, C. (2018). Microservices Patterns: With Examples in Java. Manning Publications. ISBN 9781617294549.
13. Hohpe, G., and Woolf, B. (2003). Enterprise Integration Patterns. Addison-Wesley.
14. Kleppmann, M. (2017). Designing Data-Intensive Applications. O'Reilly.
15. Bernstein, P. A., Hadzilacos, V., and Goodman, N. (1987). Concurrency Control and Recovery in Database Systems. Addison-Wesley.

## 22.3 Project artifacts used as evidence

- `README.md`, `docs/FINAL_PROJECT_REPORT.md`, `docs/performance-report.md`, `docs/openapi.json`.
- Backend source under `backend/src/` and tests under `backend/tests/`.
- Frontend source under `frontend/src/` and tests under `frontend/tests/`.
- Load-test scripts and 14 committed local JSON reports under `load-tests/`.
- Deployment files: `Dockerfile`, `docker-compose.yml`, `render.yaml`, `deploy/k8s/`, `.github/workflows/ci.yml`.

## 22.4 Evidence boundary

Literature explains concepts and alternatives. It is not evidence that this project implements the cited ideas fully. For implementation status, rely only on the repository code, tests, and committed reports, as summarised in Chapter 21.7.

---

*End of the textbook.*

