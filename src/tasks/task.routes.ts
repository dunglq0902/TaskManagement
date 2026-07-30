import { Router } from 'express';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { CreateTaskSchema, BulkCreateTaskSchema, UpdateTaskSchema, QueryTaskSchema, TaskIdParamSchema } from './dto/task.dto';
import {
  getTasksController,
  getTaskByIdController,
  createTaskController,
  bulkCreateTasksController,
  updateTaskController,
  deleteTaskController,
} from './task.controller';

const router = Router();

// All task routes require authentication
router.use(authenticate);

router.get('/', validate({ query: QueryTaskSchema }), getTasksController);
router.post('/bulk', validate({ body: BulkCreateTaskSchema }), bulkCreateTasksController);
router.get('/:id', validate({ params: TaskIdParamSchema }), getTaskByIdController);
router.post('/', validate({ body: CreateTaskSchema }), createTaskController);
router.put('/:id', validate({ params: TaskIdParamSchema, body: UpdateTaskSchema }), updateTaskController);
router.delete('/:id', validate({ params: TaskIdParamSchema }), deleteTaskController);

export default router;

