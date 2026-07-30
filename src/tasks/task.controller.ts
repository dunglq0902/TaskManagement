import { Response, NextFunction } from 'express';
import * as taskService from './task.service';
import { AuthenticatedRequest } from '../middleware/auth.middleware';

/**
 * GET /tasks
 */
export async function getTasksController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await taskService.getTasks(req.user!.userId, req.query as any);
    res.status(200).json({
      success: true,
      data: result.tasks,
      meta: result.meta,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /tasks/:id
 */
export async function getTaskByIdController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const task = await taskService.getTaskById(req.params.id as string, req.user!.userId);
    res.status(200).json({
      success: true,
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /tasks
 */
export async function createTaskController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const task = await taskService.createTask(req.user!.userId, req.body);
    res.status(201).json({
      success: true,
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /tasks/bulk
 */
export async function bulkCreateTasksController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await taskService.bulkCreateTasks(req.user!.userId, req.body.tasks);
    res.status(201).json({
      success: true,
      data: result.tasks,
      meta: { count: result.count },
    });
  } catch (err) {
    next(err);
  }
}


/**
 * PUT /tasks/:id
 */
export async function updateTaskController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const task = await taskService.updateTask(req.params.id as string, req.user!.userId, req.body);
    res.status(200).json({
      success: true,
      data: task,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /tasks/:id
 */
export async function deleteTaskController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await taskService.deleteTask(req.params.id as string, req.user!.userId);
    res.status(200).json({
      success: true,
      data: { message: 'Đã xóa công việc thành công' },
    });
  } catch (err) {
    next(err);
  }
}
