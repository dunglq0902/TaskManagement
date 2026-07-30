import { TaskStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { redis } from '../config/redis';
import { invalidateUserTaskCache } from '../cache/cache.helper';
import { CreateTaskInput, UpdateTaskInput, QueryTaskInput } from './dto/task.dto';

const CACHE_TTL = 60; // 60 seconds

/**
 * Get paginated task list with Cache-Aside pattern.
 * Per Section 5.1 of the design document.
 */
export async function getTasks(userId: string, query: QueryTaskInput) {
  const { page, limit, status, priority } = query;

  // Build standardized cache key
  const cacheKey = `tasks:user:${userId}:page:${page}:limit:${limit}:status:${status || 'ALL'}:priority:${priority || 'ALL'}`;

  // 1. Check Redis cache
  const cachedData = await redis.get(cacheKey);
  if (cachedData) {
    return JSON.parse(cachedData); // Cache Hit
  }

  // 2. Cache Miss: query from database via Prisma
  const skip = (page - 1) * limit;
  const whereClause: {
    userId: string;
    status?: TaskStatus;
    priority?: number;
  } = {
    userId,
    ...(status && { status: status as TaskStatus }),
    ...(priority && { priority }),
  };

  const [tasks, totalCount] = await Promise.all([
    prisma.task.findMany({
      where: whereClause,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.task.count({ where: whereClause }),
  ]);

  const result = {
    tasks,
    meta: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  };

  // 3. Store in Redis cache + track key in user's Set
  await redis.set(cacheKey, JSON.stringify(result), 'EX', CACHE_TTL);
  await redis.sadd(`user_cache_keys:${userId}`, cacheKey);

  return result;
}

/**
 * Get a single task by ID with ownership check.
 */
export async function getTaskById(taskId: string, userId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
  });

  if (!task) {
    const error = new Error('Không tìm thấy công việc') as Error & { statusCode: number };
    error.statusCode = 404;
    throw error;
  }

  if (task.userId !== userId) {
    const error = new Error('Bạn không có quyền truy cập công việc này') as Error & { statusCode: number };
    error.statusCode = 403;
    throw error;
  }

  return task;
}

/**
 * Create a new task and invalidate cache.
 */
export async function createTask(userId: string, input: CreateTaskInput) {
  const task = await prisma.task.create({
    data: {
      title: input.title,
      description: input.description,
      status: input.status as TaskStatus,
      priority: input.priority,
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
      userId,
    },
  });

  // Invalidate cached task lists for this user
  await invalidateUserTaskCache(userId);

  return task;
}

/**
 * Bulk create tasks and invalidate cache.
 */
export async function bulkCreateTasks(userId: string, tasksInput: CreateTaskInput[]) {
  const data = tasksInput.map((input) => ({
    title: input.title,
    description: input.description,
    status: (input.status || 'TODO') as TaskStatus,
    priority: input.priority || 1,
    dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
    userId,
  }));

  const createdTasks = await prisma.$transaction(
    data.map((taskData) => prisma.task.create({ data: taskData }))
  );

  // Invalidate cached task lists for this user
  await invalidateUserTaskCache(userId);

  return {
    count: createdTasks.length,
    tasks: createdTasks,
  };
}


/**
 * Update a task with ownership check and cache invalidation.
 */
export async function updateTask(taskId: string, userId: string, input: UpdateTaskInput) {
  // Ownership check
  const existingTask = await prisma.task.findUnique({ where: { id: taskId } });

  if (!existingTask) {
    const error = new Error('Không tìm thấy công việc') as Error & { statusCode: number };
    error.statusCode = 404;
    throw error;
  }

  if (existingTask.userId !== userId) {
    const error = new Error('Bạn không có quyền cập nhật công việc này') as Error & { statusCode: number };
    error.statusCode = 403;
    throw error;
  }

  const task = await prisma.task.update({
    where: { id: taskId },
    data: {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.status !== undefined && { status: input.status as TaskStatus }),
      ...(input.priority !== undefined && { priority: input.priority }),
      ...(input.dueDate !== undefined && { dueDate: new Date(input.dueDate) }),
    },
  });

  // Invalidate cached task lists
  await invalidateUserTaskCache(userId);

  return task;
}

/**
 * Delete a task with ownership check and cache invalidation.
 */
export async function deleteTask(taskId: string, userId: string) {
  // Ownership check
  const existingTask = await prisma.task.findUnique({ where: { id: taskId } });

  if (!existingTask) {
    const error = new Error('Không tìm thấy công việc') as Error & { statusCode: number };
    error.statusCode = 404;
    throw error;
  }

  if (existingTask.userId !== userId) {
    const error = new Error('Bạn không có quyền xóa công việc này') as Error & { statusCode: number };
    error.statusCode = 403;
    throw error;
  }

  await prisma.task.delete({ where: { id: taskId } });

  // Invalidate cached task lists
  await invalidateUserTaskCache(userId);
}
