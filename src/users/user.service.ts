import bcrypt from 'bcrypt';
import { prisma } from '../config/database';
import { UpdateUserInput } from './dto/user.dto';

const SALT_ROUNDS = 10;

/**
 * Get current user profile (excludes passwordHash).
 */
export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    const error = new Error('Người dùng không tồn tại') as Error & { statusCode: number };
    error.statusCode = 404;
    throw error;
  }

  return user;
}

/**
 * Update current user's profile (name and/or password).
 */
export async function updateMe(userId: string, input: UpdateUserInput) {
  const updateData: { name?: string; passwordHash?: string } = {};

  if (input.name !== undefined) {
    updateData.name = input.name;
  }

  if (input.password) {
    updateData.passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: updateData,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return user;
}

/**
 * Delete a user by ID (Admin only).
 * Cascade deletes all associated tasks via Prisma relation.
 */
export async function deleteUser(targetUserId: string) {
  await prisma.user.delete({
    where: { id: targetUserId },
  });
}
