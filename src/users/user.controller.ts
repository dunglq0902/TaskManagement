import { Response, NextFunction } from 'express';
import * as userService from './user.service';
import { AuthenticatedRequest } from '../middleware/auth.middleware';

/**
 * GET /users/me
 */
export async function getMeController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await userService.getMe(req.user!.userId);
    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /users/me
 */
export async function updateMeController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await userService.updateMe(req.user!.userId, req.body);
    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /users/:id (Admin only)
 */
export async function deleteUserController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await userService.deleteUser(req.params.id as string);
    res.status(200).json({
      success: true,
      data: { message: 'Đã xóa tài khoản người dùng thành công' },
    });
  } catch (err) {
    next(err);
  }
}
