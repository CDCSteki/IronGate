import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PayDto } from './dto/subscription.dto';
import { PAYMENT_PROVIDER } from './payment-provider';
import type { PaymentProvider } from './payment-provider';

@Injectable()
export class SubscriptionsService {
  constructor(
    private prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private provider: PaymentProvider,
  ) {}

  listMine(userId: number) {
    return this.prisma.subscription.findMany({
      where: { userId },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  listMyPayments(userId: number) {
    return this.prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Creează abonamentul în PENDING_PAYMENT + o plată PENDING (snapshot al prețului)
  async purchase(userId: number, planId: number) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (!plan.active) throw new BadRequestException('This plan is no longer available');

    const existing = await this.prisma.subscription.findFirst({
      where: { userId, planId, status: SubscriptionStatus.PENDING_PAYMENT },
      include: { payments: { where: { status: PaymentStatus.PENDING } } },
    });
    if (existing) {
      throw new ConflictException('You already have a pending payment for this plan');
    }

    return this.prisma.subscription.create({
      data: {
        userId,
        planId,
        status: SubscriptionStatus.PENDING_PAYMENT,
        payments: {
          create: {
            userId,
            amountCents: plan.priceCents,
            currency: plan.currency,
            provider: this.provider.name,
          },
        },
      },
      include: { plan: true, payments: true },
    });
  }

  // Procesează plata PENDING a unui abonament. Idempotent: o plată deja procesată
  // nu mai este încărcată a doua oară. Activarea abonamentului este în SCRUM-14.
  async pay(userId: number, subscriptionId: number, dto: PayDto) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not your subscription');

    const pending = sub.payments.find((p) => p.status === PaymentStatus.PENDING);
    if (!pending) {
      const last = sub.payments[0];
      if (last?.status === PaymentStatus.SUCCEEDED) return last; // deja plătit
      throw new BadRequestException('No pending payment for this subscription');
    }

    // Rezervă plata atomic, ca două cereri simultane să nu o proceseze de două ori
    const claimed = await this.prisma.payment.updateMany({
      where: { id: pending.id, status: PaymentStatus.PENDING, processedAt: null },
      data: { processedAt: new Date() },
    });
    if (claimed.count === 0) throw new ConflictException('Payment is already being processed');

    let result;
    try {
      result = await this.provider.charge({
        amountCents: pending.amountCents,
        currency: pending.currency,
        reference: `payment-${pending.id}`,
        simulateFailure: dto.simulateFailure,
      });
    } catch (e) {
      // Eroare tehnică a providerului: eliberează plata pentru o nouă încercare
      await this.prisma.payment.update({ where: { id: pending.id }, data: { processedAt: null } });
      throw e;
    }

    if (result.success) {
      return this.prisma.payment.update({
        where: { id: pending.id },
        data: { status: PaymentStatus.SUCCEEDED, providerRef: result.providerRef },
      });
    }

    // Eșec: plata e FAILED; utilizatorul poate încerca din nou cu o plată nouă
    await this.prisma.payment.update({
      where: { id: pending.id },
      data: { status: PaymentStatus.FAILED, failureReason: result.failureReason },
    });
    await this.prisma.payment.create({
      data: {
        subscriptionId: sub.id,
        userId,
        amountCents: pending.amountCents,
        currency: pending.currency,
        provider: this.provider.name,
      },
    });
    throw new BadRequestException(result.failureReason ?? 'Payment failed');
  }
}
