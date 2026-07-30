import { Router } from 'express';
import { validate } from '../middleware/validate.middleware';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { UpdateUserSchema, UserIdParamSchema } from './dto/user.dto';
import { getMeController, updateMeController, deleteUserController } from './user.controller';

const router = Router();

// All routes require authentication
router.use(authenticate);

// User profile routes
router.get('/me', getMeController);
router.put('/me', validate({ body: UpdateUserSchema }), updateMeController);

// Admin-only routes
router.delete('/:id', authorize('ADMIN'), validate({ params: UserIdParamSchema }), deleteUserController);

export default router;
