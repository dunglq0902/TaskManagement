import { z } from 'zod';

/**
 * Schema for POST /tasks
 */
export const CreateTaskSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255, 'Title maximum 255 chars'),
  description: z.string().optional(),
  status: z.enum(['TODO', 'DOING', 'DONE']).default('TODO'),
  priority: z.number().int().min(1, 'Priority minimum 1').max(5, 'Priority maximum 5').default(1),
  dueDate: z.string().datetime({ message: 'dueDate phải theo định dạng ISO 8601' }).optional(),
});

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

/**
 * Schema for POST /tasks/bulk
 */
export const BulkCreateTaskSchema = z.object({
  tasks: z.array(CreateTaskSchema).min(1, 'Phải có ít nhất 1 công việc').max(100, 'Tối đa 100 công việc một lần'),
});

export type BulkCreateTaskInput = z.infer<typeof BulkCreateTaskSchema>;

/**
 * Schema for PUT /tasks/:id
 */
export const UpdateTaskSchema = CreateTaskSchema.partial();

export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

/**
 * Schema for GET /tasks query parameters
 */
export const QueryTaskSchema = z.object({
  page: z.string().optional().transform((val) => (val ? parseInt(val, 10) : 1)),
  limit: z.string().optional().transform((val) => (val ? parseInt(val, 10) : 10)),
  status: z.enum(['TODO', 'DOING', 'DONE']).optional(),
  priority: z.string().optional().transform((val) => (val ? parseInt(val, 10) : undefined)),
});

export type QueryTaskInput = z.infer<typeof QueryTaskSchema>;

/**
 * Schema for task ID parameter validation
 */
export const TaskIdParamSchema = z.object({
  id: z.string().uuid('Task ID không hợp lệ'),
});
