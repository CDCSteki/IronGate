import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentStatus, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PayDto } from './dto/subscription.dto';
import { PAYMENT_PROVIDER } from './payment-provider';
import type { PaymentProvider } from './payment-provider';

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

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
  // nu mai este încărcată a doua oară. La succes, abonamentul este activat.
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
      if (last?.status === PaymentStatus.SUCCEEDED) {
        await this.activate(sub.id); // idempotent; repară abonamente plătite înainte de SCRUM-14
        return last; // deja plătit
      }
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

  // Activează un abonament cu plată reușită. Idempotent. Dacă utilizatorul are deja un
  // abonament activ, noul abonament începe la data de sfârșit a celui anterior (reînnoire).
  async activate(subscriptionId: number) {
    return this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: { plan: true },
      });
      if (!sub) throw new NotFoundException('Subscription not found');
      if (sub.status !== SubscriptionStatus.PENDING_PAYMENT) return sub;

      const now = new Date();
      const latest = await tx.subscription.aggregate({
        where: {
          userId: sub.userId,
          status: SubscriptionStatus.ACTIVE,
          endsAt: { gt: now },
        },
        _max: { endsAt: true },
      });
      const startsAt = latest._max.endsAt ?? now;
      const endsAt = new Date(startsAt.getTime() + sub.plan.durationDays * 86_400_000);

      const res = await tx.subscription.updateMany({
        where: { id: sub.id, status: SubscriptionStatus.PENDING_PAYMENT },
        data: { status: SubscriptionStatus.ACTIVE, startsAt, endsAt },
      });
      if (res.count === 0) return sub;
      return tx.subscription.findUniqueOrThrow({
        where: { id: sub.id },
        include: { plan: true },
      });
    });
  }

  // Reînnoire: creează un nou abonament PENDING_PAYMENT pentru același plan.
  // La plată, începe de la data de sfârșit a abonamentului curent.
  async renew(userId: number, subscriptionId: number) {
    const sub = await this.prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not your subscription');
    if (
      sub.status !== SubscriptionStatus.ACTIVE &&
      sub.status !== SubscriptionStatus.EXPIRED
    ) {
      throw new BadRequestException('Only active or expired subscriptions can be renewed');
    }
    return this.purchase(userId, sub.planId);
  }

  // Marchează ca EXPIRED abonamentele ACTIVE al căror endsAt a trecut
  async expireDue(now = new Date()) {
    const res = await this.prisma.subscription.updateMany({
      where: { status: SubscriptionStatus.ACTIVE, endsAt: { lte: now } },
      data: { status: SubscriptionStatus.EXPIRED },
    });
    return res.count;
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleExpiration() {
    const count = await this.expireDue();
    if (count > 0) this.logger.log(`Expired ${count} subscription(s)`);
  }

  // Folosit de check-in, lockere și clase
  async hasActiveSubscription(userId: number): Promise<boolean> {
    const now = new Date();
    const count = await this.prisma.subscription.count({
      where: {
        userId,
        status: SubscriptionStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
    });
    return count > 0;
  }}
