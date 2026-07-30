// ─── Mock Dependencies ──────────────────────────────────────────

const mockPrisma = {
  task: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  $transaction: jest.fn((promises) => Promise.all(promises)),
};

jest.mock('../../src/config/database', () => ({
  prisma: mockPrisma,
}));

const mockRedis = {
  get: jest.fn(),
  set: jest.fn().mockResolvedValue('OK'),
  del: jest.fn().mockResolvedValue(1),
  sadd: jest.fn().mockResolvedValue(1),
  smembers: jest.fn().mockResolvedValue([]),
};
jest.mock('../../src/config/redis', () => ({
  redis: mockRedis,
  redisConfig: { host: 'localhost', port: 6379, maxRetriesPerRequest: null },
}));

jest.mock('../../src/config/env', () => ({
  env: {
    JWT_ACCESS_SECRET: 'test-access-secret',
    JWT_REFRESH_SECRET: 'test-refresh-secret',
  },
}));

import * as taskService from '../../src/tasks/task.service';

// ─── Tests ──────────────────────────────────────────────────────

describe('TaskService', () => {
  const userId = 'user-123';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getTasks', () => {
    it('should return cached data on Cache Hit', async () => {
      const cachedResult = {
        tasks: [{ id: 'task-1', title: 'Cached Task' }],
        meta: { page: 1, limit: 10, totalCount: 1, totalPages: 1 },
      };
      mockRedis.get.mockResolvedValue(JSON.stringify(cachedResult));

      const result = await taskService.getTasks(userId, { page: 1, limit: 10 });

      expect(result).toEqual(cachedResult);
      expect(mockPrisma.task.findMany).not.toHaveBeenCalled(); // DB not queried
    });

    it('should query DB and cache result on Cache Miss', async () => {
      mockRedis.get.mockResolvedValue(null); // Cache Miss
      const dbTasks = [{ id: 'task-1', title: 'DB Task', userId, status: 'TODO' }];
      mockPrisma.task.findMany.mockResolvedValue(dbTasks);
      mockPrisma.task.count.mockResolvedValue(1);

      const result = await taskService.getTasks(userId, { page: 1, limit: 10 });

      expect(result.tasks).toEqual(dbTasks);
      expect(result.meta.totalCount).toBe(1);
      expect(mockRedis.set).toHaveBeenCalled(); // Result cached
      expect(mockRedis.sadd).toHaveBeenCalled(); // Key tracked
    });
  });

  describe('getTaskById', () => {
    it('should return task if owned by user', async () => {
      const task = { id: 'task-1', title: 'My Task', userId };
      mockPrisma.task.findUnique.mockResolvedValue(task);

      const result = await taskService.getTaskById('task-1', userId);
      expect(result).toEqual(task);
    });

    it('should throw 404 if task not found', async () => {
      mockPrisma.task.findUnique.mockResolvedValue(null);

      await expect(taskService.getTaskById('nonexistent', userId))
        .rejects.toMatchObject({ statusCode: 404 });
    });

    it('should throw 403 if task belongs to another user', async () => {
      mockPrisma.task.findUnique.mockResolvedValue({ id: 'task-1', userId: 'other-user' });

      await expect(taskService.getTaskById('task-1', userId))
        .rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('createTask', () => {
    it('should create task and invalidate cache', async () => {
      const newTask = { id: 'task-new', title: 'New Task', userId, status: 'TODO', priority: 1 };
      mockPrisma.task.create.mockResolvedValue(newTask);
      mockRedis.smembers.mockResolvedValue([]); // No cache keys to invalidate

      const result = await taskService.createTask(userId, {
        title: 'New Task',
        status: 'TODO',
        priority: 1,
      });

      expect(result).toEqual(newTask);
      expect(mockPrisma.task.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('bulkCreateTasks', () => {
    it('should create multiple tasks in transaction and invalidate cache', async () => {
      const task1 = { id: 'task-1', title: 'Task 1', userId, status: 'TODO', priority: 1 };
      const task2 = { id: 'task-2', title: 'Task 2', userId, status: 'TODO', priority: 2 };
      mockPrisma.task.create.mockResolvedValueOnce(task1).mockResolvedValueOnce(task2);
      mockRedis.smembers.mockResolvedValue([]);

      const result = await taskService.bulkCreateTasks(userId, [
        { title: 'Task 1', status: 'TODO', priority: 1 },
        { title: 'Task 2', status: 'TODO', priority: 2 },
      ]);

      expect(result.count).toBe(2);
      expect(result.tasks).toEqual([task1, task2]);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });


  describe('updateTask', () => {
    it('should update task with ownership check', async () => {
      mockPrisma.task.findUnique.mockResolvedValue({ id: 'task-1', userId });
      mockPrisma.task.update.mockResolvedValue({ id: 'task-1', title: 'Updated', userId });
      mockRedis.smembers.mockResolvedValue([]);

      const result = await taskService.updateTask('task-1', userId, { title: 'Updated' });

      expect(result.title).toBe('Updated');
    });

    it('should throw 403 if user does not own task', async () => {
      mockPrisma.task.findUnique.mockResolvedValue({ id: 'task-1', userId: 'other-user' });

      await expect(taskService.updateTask('task-1', userId, { title: 'Hacked' }))
        .rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('deleteTask', () => {
    it('should delete task with ownership check', async () => {
      mockPrisma.task.findUnique.mockResolvedValue({ id: 'task-1', userId });
      mockPrisma.task.delete.mockResolvedValue({});
      mockRedis.smembers.mockResolvedValue([]);

      await taskService.deleteTask('task-1', userId);

      expect(mockPrisma.task.delete).toHaveBeenCalledWith({ where: { id: 'task-1' } });
    });

    it('should throw 403 if user does not own task', async () => {
      mockPrisma.task.findUnique.mockResolvedValue({ id: 'task-1', userId: 'other-user' });

      await expect(taskService.deleteTask('task-1', userId))
        .rejects.toMatchObject({ statusCode: 403 });
    });
  });
});
