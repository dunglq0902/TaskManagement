# Task Management API

A production-ready RESTful API for task management, built with **Node.js (TypeScript)**, **Express.js**, **PostgreSQL**, **Redis**, and **BullMQ**.

## Features

- **JWT Authentication** with multi-device refresh token rotation
- **CRUD Tasks** with ownership isolation
- **Redis Cache-Aside** pattern for optimized read performance
- **BullMQ** asynchronous email worker + archive cron job
- **Zod** input validation on all endpoints
- **Prometheus** metrics + Grafana dashboards
- **Pino** structured JSON logging
- **Docker Compose** for full-stack orchestration
- **GitHub Actions** CI/CD pipeline
- **Jest + Supertest** unit & integration tests

## Tech Stack

| Component | Technology |
|---|---|
| Backend | Node.js + TypeScript + Express.js |
| Database | PostgreSQL + Prisma ORM |
| Cache | Redis (ioredis) |
| Queue | BullMQ |
| Auth | JWT + bcrypt |
| Validation | Zod |
| Logging | Pino |
| Metrics | Prometheus + Grafana |
| Container | Docker + Docker Compose |
| CI/CD | GitHub Actions |
| Testing | Jest + Supertest |

## Quick Start

### Prerequisites

- Node.js 20+
- Docker & Docker Compose
- PostgreSQL (or use Docker)
- Redis (or use Docker)

### 1. Clone & Install

```bash
git clone <repository-url>
cd task-api
cp .env.example .env
npm install
```

### 2. Start Infrastructure (Docker)

```bash
docker-compose up -d postgres redis
```

### 3. Run Database Migrations

```bash
npx prisma migrate dev --name init
npx prisma generate
```

### 4. Start Development Server

```bash
npm run dev
```

Server runs at `http://localhost:8000`

### 5. Full Stack (Docker)

```bash
docker-compose up -d
```

This starts: API, PostgreSQL, Redis, Prometheus, Grafana

## API Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | /health | Public | Health check |
| POST | /auth/register | Public | Register new user |
| POST | /auth/login | Public | Login, get tokens |
| POST | /auth/refresh | Public | Refresh access token |
| POST | /auth/logout | Auth | Logout (invalidate refresh token) |
| GET | /users/me | Auth | Get current user profile |
| PUT | /users/me | Auth | Update profile (name, password) |
| DELETE | /users/:id | Admin | Delete a user |
| GET | /tasks | Auth | List tasks (paginated, filterable) |
| GET | /tasks/:id | Auth | Get task detail |
| POST | /tasks | Auth | Create task |
| PUT | /tasks/:id | Auth | Update task |
| DELETE | /tasks/:id | Auth | Delete task |
| GET | /metrics | Public | Prometheus metrics |

## Testing

```bash
# All tests
npm run test

# Unit tests only
npm run test:unit

# Integration tests only
npm run test:integration
```

## Project Structure

```
├── .github/workflows/ci.yml    # CI/CD Pipeline
├── docker/prometheus/           # Prometheus config
├── prisma/schema.prisma         # Database schema
├── src/
│   ├── auth/                    # Auth module (register, login, refresh, logout)
│   ├── users/                   # User module (profile, admin delete)
│   ├── tasks/                   # Task module (CRUD + cache)
│   ├── jobs/                    # BullMQ queues, workers, cron
│   ├── cache/                   # Redis cache helpers
│   ├── middleware/              # Auth, validation, error, logging
│   ├── config/                  # Env, database, redis config
│   ├── metrics/                 # Prometheus metrics
│   ├── utils/                   # Email utility
│   └── app.ts                   # Express entry point
├── tests/
│   ├── unit/                    # Unit tests
│   └── integration/             # Integration tests
├── docker-compose.yml           # Full-stack orchestration
├── Dockerfile                   # Multi-stage build
└── package.json
```

## License

ISC
