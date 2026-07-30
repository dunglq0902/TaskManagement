import { Router } from 'express';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { RegisterSchema, LoginSchema, RefreshSchema } from './dto/auth.dto';
import {
  registerController,
  loginController,
  refreshController,
  logoutController,
} from './auth.controller';

const router = Router();

// Public routes
router.post('/register', validate({ body: RegisterSchema }), registerController);
router.post('/login', validate({ body: LoginSchema }), loginController);
router.post('/refresh', validate({ body: RefreshSchema }), refreshController);

// Authenticated routes
router.post('/logout', authenticate, logoutController);

export default router;
