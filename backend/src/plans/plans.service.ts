import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
      this.validateRecurring(dto);
      return await this.prisma.subscriptionPlan.create({ data: dto });
    } catch (e) {
      this.rethrow(e);
    }
  }

  async update(id: number, dto: UpdatePlanDto) {
    const existing = await this.findOne(id);
    try {
      this.validateRecurring({ ...existing, ...dto });
      return await this.prisma.subscriptionPlan.update({ where: { id }, data: dto });
    } catch (e) {
      this.rethrow(e);
    }
  }

  private validateRecurring(p: { priceCents: number; recurring?: boolean; recurringFloorCents?: number | null; recurringStepCents?: number | null }) {
    if (!p.recurring) return;
    if (p.recurringFloorCents == null || p.recurringStepCents == null) {
      throw new BadRequestException('Recurring plans need a minimum price and a price drop per renewal');
    }
    if (p.recurringFloorCents > p.priceCents) {
      throw new BadRequestException('The minimum price cannot be higher than the starting price');
    }
  }

  private rethrow(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('A plan with this name already exists');
    }
    throw e;
  }
}