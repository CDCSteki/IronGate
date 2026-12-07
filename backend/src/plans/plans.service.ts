import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePlanDto, UpdatePlanDto } from './dto/plan.dto';

@Injectable()
export class PlansService {
  constructor(private prisma: PrismaService) {}

  listActive() {
    return this.prisma.subscriptionPlan.findMany({
      where: { active: true },
      orderBy: { priceCents: 'asc' },
    });
  }

  listAll() {
    return this.prisma.subscriptionPlan.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findOne(id: number) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Plan not found');
    return plan;
  }

  async create(dto: CreatePlanDto) {
    try {
      return await this.prisma.subscriptionPlan.create({ data: dto });
    } catch (e) {
      this.rethrow(e);
    }
  }

  async update(id: number, dto: UpdatePlanDto) {
    await this.findOne(id);
    try {
      return await this.prisma.subscriptionPlan.update({ where: { id }, data: dto });
    } catch (e) {
      this.rethrow(e);
    }
  }

  private rethrow(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('A plan with this name already exists');
    }
    throw e;
  }
}