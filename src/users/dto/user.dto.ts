import { z } from 'zod';

/**
 * Schema for PUT /users/me
 */
export const UpdateUserSchema = z.object({
  name: z.string().max(100, 'Tên tối đa 100 ký tự').optional(),
  password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự').optional(),
});

export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

/**
 * Schema for DELETE /users/:id (params validation)
 */
export const UserIdParamSchema = z.object({
  id: z.string().uuid('ID không hợp lệ'),
});
