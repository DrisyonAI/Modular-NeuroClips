# Production-Grade Readiness Backlog

This backlog is derived from the production-grade readiness audit and technical roadmap for the Modular-NeuroClips engine.

## Priority 1: Security & Stability (Immediate)
*Critical for enterprise readiness and preventing unauthorized resource consumption.*

| Item | Impact | Effort | Description |
| :--- | :--- | :--- | :--- |
| **API Authentication** | High | Medium | Implement JWT bearer authentication and tenant-aware scoping for all API endpoints. |
| **Rate Limiting & Guardrails** | Medium | Low | Add request throttling (token-bucket) and strict file-size limits on media uploads. |
| **Database Layer (SQL)** | High | High | Migrate from in-memory dictionaries to PostgreSQL (via Supabase/SQLAlchemy) for ACID-compliant job and telemetry storage. |

## Priority 2: Scalability & Infrastructure (Near-Term)
*Focuses on moving from a single-process local pilot to a distributed production system.*

| Item | Impact | Effort | Description |
| :--- | :--- | :--- | :--- |
| **Worker Decoupling** | High | High | Migrate from `BackgroundTasks` to a distributed task queue (Celery + Redis) to separate API, Voice, and Rendering workers. |
| **Object Storage Integration** | High | Medium | Replace local filesystem storage with S3/Cloudflare R2 for media persistence and CDN distribution. |
| **Containerization & CI/CD** | Medium | Medium | Implement multi-stage Dockerfiles and automated deployment pipelines for GPU-enabled workers. |

## Priority 3: Enterprise Features & Analytics (Scale)
*Enhances integration with LMS platforms and internal observability.*

| Item | Impact | Effort | Description |
| :--- | :--- | :--- | :--- |
| **xAPI & LTI 1.3 Support** | Medium | High | Extend SCORM 1.2 compliance to include xAPI (Tin Can) and LTI 1.3 for integration with Canvas and Blackboard. |
| **Auto-Testing & CI** | Medium | Medium | Integrate `test_quality_workflows.py` into a full-regression CI suite. |
| **Observability & Dashboards** | Low | Medium | Expose Prometheus metrics for GPU utilization, job latency, and error rates via Grafana. |

---
**Note:** Items in the "High Impact, Low Effort" quadrant should be prioritized in the very next sprint to maximize velocity.
