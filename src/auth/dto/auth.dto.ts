import { z } from 'zod';

/**
 * Schema for POST /auth/register
 */
export const RegisterSchema = z.object({
  email: z.string().email('Email không hợp lệ'),
  password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự'),
  name: z.string().max(100, 'Tên tối đa 100 ký tự').optional(),
});

export type RegisterInput = z.infer<typeof RegisterSchema>;

/**
 * Schema for POST /auth/login
 */
export const LoginSchema = z.object({
  email: z.string().email('Email không hợp lệ'),
  password: z.string().min(1, 'Mật khẩu không được để trống'),
});

export type LoginInput = z.infer<typeof LoginSchema>;

/**
 * Schema for POST /auth/refresh
 */
export const RefreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export type RefreshInput = z.infer<typeof RefreshSchema>;
