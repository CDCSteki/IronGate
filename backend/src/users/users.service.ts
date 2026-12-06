import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  create(data: { email: string; fullName: string; passwordHash: string }) {
    return this.prisma.user.create({ data });
  }

  setRole(id: number, role: Role) {
  return this.prisma.user.update({
    where: { id },
    data: { role },
    select: { id: true, email: true, role: true },
  });
}
}