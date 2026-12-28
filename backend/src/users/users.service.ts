import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/user.dto';

const AVATAR_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const PROFILE_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  avatarUrl: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findProfileById(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  create(data: { email: string; fullName: string; passwordHash: string }) {
    return this.prisma.user.create({ data });
  }

  async updateProfile(id: number, dto: UpdateProfileDto) {
    const data: Prisma.UserUpdateInput = {};

    if (dto.fullName !== undefined) {
      const trimmed = dto.fullName.trim();
      if (trimmed.length < 2) {
        throw new BadRequestException('Full name must be at least 2 characters');
      }
      data.fullName = trimmed;
    }

    if (dto.avatarUrl !== undefined) {
      if (dto.avatarUrl === null || dto.avatarUrl === '') {
        data.avatarUrl = null;
      } else {
        if (!AVATAR_DATA_URL_RE.test(dto.avatarUrl)) {
          throw new BadRequestException(
            'Profile photo must be a valid JPEG, PNG, or WebP image',
          );
        }
        data.avatarUrl = dto.avatarUrl;
      }
    }

    if (Object.keys(data).length === 0) {
      return this.findProfileById(id);
    }

    try {
      return await this.prisma.user.update({
        where: { id },
        data,
        select: PROFILE_SELECT,
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }
      throw e;
    }
  }

  async changePassword(id: number, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, passwordHash: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new BadRequestException('Current password is incorrect');
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'New password must be different from your current password',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash },
    });

    return { updated: true };
  }

  async setRole(id: number, role: Role) {
    try {
      return await this.prisma.user.update({
        where: { id },
        data: { role },
        select: { id: true, email: true, fullName: true, role: true },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }
      throw e;
    }
  }
}