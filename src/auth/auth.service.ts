import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/database';
import { redis } from '../config/redis';
import { env } from '../config/env';
import { RegisterInput, LoginInput } from './dto/auth.dto';
import { emailQueue } from '../jobs/queues';

const SALT_ROUNDS = 10;
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60; // 7 days in seconds

/**
 * Generates a JWT Access Token + Refresh Token pair.
 * Each pair is tied to a unique jti for multi-device support.
 */
function generateTokens(userId: string, role: string) {
  const jti = uuidv4();

  const accessToken = jwt.sign(
    { userId, role, jti },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN } as jwt.SignOptions
  );

  const refreshToken = jwt.sign(
    { userId, jti },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN } as jwt.SignOptions
  );

  return { accessToken, refreshToken, jti };
}

/**
 * Register a new user.
 * - Hashes password with bcrypt
 * - Creates user in DB
 * - Enqueues welcome email job
 * - Returns JWT token pair
 */
export async function register(input: RegisterInput) {
  const { email, password, name } = input;

  // Check if email already exists
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    const error = new Error('Email đã được sử dụng') as Error & { statusCode: number };
    error.statusCode = 409;
    throw error;
  }

  // Hash password
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Create user
  const user = await prisma.user.create({
    data: { email, passwordHash, name },
  });

  // Generate tokens
  const { accessToken, refreshToken, jti } = generateTokens(user.id, user.role);

  // Store refresh token in Redis (multi-device: keyed by userId:jti)
  await redis.set(`refresh_token:${user.id}:${jti}`, 'valid', 'EX', REFRESH_TOKEN_TTL);

  // Enqueue welcome email job asynchronously
  await emailQueue.add('send-welcome-email', {
    email: user.email,
    name: user.name,
    userId: user.id,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    accessToken,
    refreshToken,
  };
}

/**
 * Login with email + password.
 * - Verifies credentials
 * - Generates new JWT pair with unique jti
 * - Stores refresh token in Redis
 */
export async function login(input: LoginInput) {
  const { email, password } = input;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    const error = new Error('Email hoặc mật khẩu không chính xác') as Error & { statusCode: number };
    error.statusCode = 401;
    throw error;
  }

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    const error = new Error('Email hoặc mật khẩu không chính xác') as Error & { statusCode: number };
    error.statusCode = 401;
    throw error;
  }

  const { accessToken, refreshToken, jti } = generateTokens(user.id, user.role);

  // Store refresh token in Redis
  await redis.set(`refresh_token:${user.id}:${jti}`, 'valid', 'EX', REFRESH_TOKEN_TTL);

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    accessToken,
    refreshToken,
  };
}

/**
 * Refresh tokens using a valid refresh token.
 * Implements Refresh Token Rotation:
 * - Verifies old refresh token against Redis
 * - Deletes old jti
 * - Issues new token pair with new jti
 */
export async function refresh(refreshTokenInput: string) {
  let decoded: { userId: string; jti: string };

  try {
    decoded = jwt.verify(refreshTokenInput, env.JWT_REFRESH_SECRET) as {
      userId: string;
      jti: string;
    };
  } catch {
    const error = new Error('Refresh token không hợp lệ hoặc đã hết hạn') as Error & { statusCode: number };
    error.statusCode = 401;
    throw error;
  }

  // Verify refresh token exists in Redis
  const tokenKey = `refresh_token:${decoded.userId}:${decoded.jti}`;
  const isValid = await redis.get(tokenKey);

  if (!isValid) {
    const error = new Error('Refresh token đã bị thu hồi') as Error & { statusCode: number };
    error.statusCode = 401;
    throw error;
  }

  // Delete old refresh token (rotation)
  await redis.del(tokenKey);

  // Get user to include role in new token
  const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
  if (!user) {
    const error = new Error('Người dùng không tồn tại') as Error & { statusCode: number };
    error.statusCode = 401;
    throw error;
  }

  // Generate new token pair
  const { accessToken, refreshToken, jti } = generateTokens(user.id, user.role);
  await redis.set(`refresh_token:${user.id}:${jti}`, 'valid', 'EX', REFRESH_TOKEN_TTL);

  return { accessToken, refreshToken };
}

/**
 * Logout — invalidates the specific refresh token for this device/session.
 */
export async function logout(userId: string, jti: string) {
  await redis.del(`refresh_token:${userId}:${jti}`);
}
