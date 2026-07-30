import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// ─── Mock Dependencies ──────────────────────────────────────────

// Mock Prisma
const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
};
jest.mock('../../src/config/database', () => ({
  prisma: mockPrisma,
}));

// Mock Redis
const mockRedis = {
  set: jest.fn().mockResolvedValue('OK'),
  get: jest.fn(),
  del: jest.fn(),
};
jest.mock('../../src/config/redis', () => ({
  redis: mockRedis,
  redisConfig: { host: 'localhost', port: 6379, maxRetriesPerRequest: null },
}));

// Mock email queue
const mockEmailQueue = {
  add: jest.fn().mockResolvedValue({}),
};
jest.mock('../../src/jobs/queues', () => ({
  emailQueue: mockEmailQueue,
}));

// Mock env
jest.mock('../../src/config/env', () => ({
  env: {
    JWT_ACCESS_SECRET: 'test-access-secret',
    JWT_REFRESH_SECRET: 'test-refresh-secret',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
  },
}));

import * as authService from '../../src/auth/auth.service';

// ─── Tests ──────────────────────────────────────────────────────

describe('AuthService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('register', () => {
    it('should create a new user and return tokens', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null); // no existing user
      mockPrisma.user.create.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test User',
        role: 'USER',
        passwordHash: 'hashed',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await authService.register({
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User',
      });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user.email).toBe('test@example.com');
      expect(mockPrisma.user.create).toHaveBeenCalledTimes(1);
      expect(mockRedis.set).toHaveBeenCalled();
      expect(mockEmailQueue.add).toHaveBeenCalledWith('send-welcome-email', expect.any(Object));
    });

    it('should throw 409 if email already exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        authService.register({
          email: 'existing@example.com',
          password: 'password123',
        })
      ).rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('login', () => {
    it('should return tokens for valid credentials', async () => {
      const hashedPassword = await bcrypt.hash('password123', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        name: 'Test',
        role: 'USER',
        passwordHash: hashedPassword,
      });

      const result = await authService.login({
        email: 'test@example.com',
        password: 'password123',
      });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user.email).toBe('test@example.com');
    });

    it('should throw 401 for wrong password', async () => {
      const hashedPassword = await bcrypt.hash('correct-password', 10);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        passwordHash: hashedPassword,
      });

      await expect(
        authService.login({
          email: 'test@example.com',
          password: 'wrong-password',
        })
      ).rejects.toMatchObject({ statusCode: 401 });
    });

    it('should throw 401 for non-existent email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.login({
          email: 'nonexistent@example.com',
          password: 'password123',
        })
      ).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('refresh', () => {
    it('should rotate tokens successfully', async () => {
      const token = jwt.sign(
        { userId: 'user-123', jti: 'old-jti' },
        'test-refresh-secret',
        { expiresIn: '7d' }
      );

      mockRedis.get.mockResolvedValue('valid');
      mockRedis.del.mockResolvedValue(1);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        role: 'USER',
      });

      const result = await authService.refresh(token);

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(mockRedis.del).toHaveBeenCalledWith('refresh_token:user-123:old-jti');
    });

    it('should throw 401 for revoked refresh token', async () => {
      const token = jwt.sign(
        { userId: 'user-123', jti: 'revoked-jti' },
        'test-refresh-secret',
        { expiresIn: '7d' }
      );

      mockRedis.get.mockResolvedValue(null); // token not in Redis

      await expect(authService.refresh(token)).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('logout', () => {
    it('should delete the refresh token from Redis', async () => {
      mockRedis.del.mockResolvedValue(1);

      await authService.logout('user-123', 'session-jti');

      expect(mockRedis.del).toHaveBeenCalledWith('refresh_token:user-123:session-jti');
    });
  });
});
