import supertest from 'supertest';

// ─── Mock Dependencies ──────────────────────────────────────────

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  task: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
};
jest.mock('../../src/config/database', () => ({
  prisma: mockPrisma,
  disconnectDatabase: jest.fn(),
}));

const mockRedis = {
  get: jest.fn().mockResolvedValue(null),
  set: jest.fn().mockResolvedValue('OK'),
  del: jest.fn().mockResolvedValue(1),
  sadd: jest.fn().mockResolvedValue(1),
  smembers: jest.fn().mockResolvedValue([]),
  quit: jest.fn().mockResolvedValue('OK'),
  on: jest.fn(),
};
jest.mock('../../src/config/redis', () => ({
  redis: mockRedis,
  redisConfig: { host: 'localhost', port: 6379, maxRetriesPerRequest: null },
}));

jest.mock('../../src/config/env', () => ({
  env: {
    PORT: 8000,
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test-access-secret',
    JWT_REFRESH_SECRET: 'test-refresh-secret',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
    SMTP_HOST: '',
    SMTP_PORT: 2525,
    SMTP_USER: '',
    SMTP_PASS: '',
    EMAIL_FROM: 'test@test.com',
    REDIS_HOST: 'localhost',
    REDIS_PORT: 6379,
  },
}));

// Mock BullMQ
jest.mock('bullmq', () => ({
  Queue: jest.fn().mockImplementation(() => ({
    add: jest.fn().mockResolvedValue({}),
  })),
  Worker: jest.fn().mockImplementation(() => ({
    on: jest.fn(),
  })),
}));

// Mock pino to suppress logs in tests
jest.mock('pino', () => {
  const mockLogger = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    child: jest.fn().mockReturnThis(),
  };
  return jest.fn(() => mockLogger);
});

jest.mock('pino-http', () => {
  return jest.fn(() => (_req: any, _res: any, next: any) => next());
});

import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import express from 'express';
import authRoutes from '../../src/auth/auth.routes';
import taskRoutes from '../../src/tasks/task.routes';
import { globalErrorHandler } from '../../src/middleware/error.middleware';

// ─── Test App Setup ─────────────────────────────────────────────

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/auth', authRoutes);
  app.use('/tasks', taskRoutes);
  app.use(globalErrorHandler);
  return app;
}

// ─── Auth Integration Tests ─────────────────────────────────────

describe('Auth API Integration', () => {
  const app = createTestApp();
  const request = supertest(app);

  beforeEach(() => {
    jest.clearAllMocks();
    mockRedis.get.mockResolvedValue(null);
    mockRedis.set.mockResolvedValue('OK');
  });

  describe('POST /auth/register', () => {
    it('should register a new user and return 201 with tokens', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({
        id: 'user-123',
        email: 'new@example.com',
        name: 'New User',
        role: 'USER',
        passwordHash: 'hashed',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await request
        .post('/auth/register')
        .send({ email: 'new@example.com', password: 'password123', name: 'New User' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('accessToken');
      expect(res.body.data).toHaveProperty('refreshToken');
      expect(res.body.data.user.email).toBe('new@example.com');
    });

    it('should return 400 for invalid email', async () => {
      const res = await request
        .post('/auth/register')
        .send({ email: 'not-an-email', password: 'password123' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for short password', async () => {
      const res = await request
        .post('/auth/register')
        .send({ email: 'test@example.com', password: '123' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /auth/login', () => {
    it('should return 200 with tokens for valid credentials', async () => {
      const hashedPassword = await bcrypt.hash('password123', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test',
        role: 'USER',
        passwordHash: hashedPassword,
      });

      const res = await request
        .post('/auth/login')
        .send({ email: 'test@example.com', password: 'password123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('accessToken');
      expect(res.body.data).toHaveProperty('refreshToken');
    });

    it('should return 401 for wrong password', async () => {
      const hashedPassword = await bcrypt.hash('correct', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        passwordHash: hashedPassword,
      });

      const res = await request
        .post('/auth/login')
        .send({ email: 'test@example.com', password: 'wrong' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /auth/refresh', () => {
    it('should rotate tokens with valid refresh token', async () => {
      const refreshToken = jwt.sign(
        { userId: 'user-123', jti: 'old-jti' },
        'test-refresh-secret',
        { expiresIn: '7d' }
      );

      mockRedis.get.mockResolvedValue('valid');
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        role: 'USER',
      });

      const res = await request
        .post('/auth/refresh')
        .send({ refreshToken });

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('accessToken');
      expect(res.body.data).toHaveProperty('refreshToken');
    });
  });
});

// ─── Task Integration Tests ─────────────────────────────────────

describe('Task API Integration', () => {
  const app = createTestApp();
  const request = supertest(app);
  let accessToken: string;

  beforeAll(() => {
    accessToken = jwt.sign(
      { userId: 'user-123', role: 'USER', jti: 'test-jti' },
      'test-access-secret',
      { expiresIn: '15m' }
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockRedis.get.mockResolvedValue(null);
    mockRedis.set.mockResolvedValue('OK');
    mockRedis.smembers.mockResolvedValue([]);
  });

  describe('POST /tasks', () => {
    it('should create a task and return 201', async () => {
      mockPrisma.task.create.mockResolvedValue({
        id: 'task-1',
        title: 'Test Task',
        status: 'TODO',
        priority: 1,
        userId: 'user-123',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await request
        .post('/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: 'Test Task' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('Test Task');
    });

    it('should return 401 without auth token', async () => {
      const res = await request
        .post('/tasks')
        .send({ title: 'Test Task' });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /tasks', () => {
    it('should return paginated task list', async () => {
      const tasks = [
        { id: 'task-1', title: 'Task 1', userId: 'user-123', status: 'TODO' },
        { id: 'task-2', title: 'Task 2', userId: 'user-123', status: 'DOING' },
      ];
      mockPrisma.task.findMany.mockResolvedValue(tasks);
      mockPrisma.task.count.mockResolvedValue(2);

      const res = await request
        .get('/tasks')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta).toHaveProperty('page');
      expect(res.body.meta).toHaveProperty('totalCount');
    });
  });

  describe('DELETE /tasks/:id', () => {
    it('should return 403 when deleting another user\'s task', async () => {
      mockPrisma.task.findUnique.mockResolvedValue({
        id: 'task-1',
        userId: 'other-user-456', // Different user
      });

      const res = await request
        .delete('/tasks/550e8400-e29b-41d4-a716-446655440000')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });
});
