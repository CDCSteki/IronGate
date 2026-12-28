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
import { Prisma, PaymentStatus, SubscriptionStatus } from '@prisma/client';
import type { SubscriptionPlan } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PayDto } from './dto/subscription.dto';
import { PAYMENT_PROVIDER } from './payment-provider';
import type { PaymentProvider } from './payment-provider';

const DAY_MS = 86_400_000;

// Price of the billing cycle with the given index (0 = first purchase).
// Fixed plans always cost `priceCents`. Recurring plans drop by `recurringStepCents`
// per completed cycle, never below `recurringFloorCents`.
export function priceForCycle(plan: SubscriptionPlan, cycle: number): number {
  if (!plan.recurring) return plan.priceCents;
  const floor = plan.recurringFloorCents ?? plan.priceCents;
  const step = plan.recurringStepCents ?? 0;
  return Math.max(floor, plan.priceCents - step * cycle);
}

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private provider: PaymentProvider,
  ) {}

  async listMine(userId: number) {
    const subs = await this.prisma.subscription.findMany({
      where: { userId },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    // nextPriceCents: what the next automatic renewal will cost
    return subs.map((s) => ({ ...s, nextPriceCents: priceForCycle(s.plan, s.cycles) }));
  }

  listMyPayments(userId: number) {
    return this.prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Creates a PENDING_PAYMENT subscription + a PENDING payment (price snapshot).
  // A user can only have one active or pending subscription at a time.
  async purchase(userId: number, planId: number) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (!plan.active) throw new BadRequestException('This plan is no longer available');

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const open = await tx.subscription.findFirst({
            where: {
              userId,
              OR: [
                { status: SubscriptionStatus.PENDING_PAYMENT },
                { status: SubscriptionStatus.ACTIVE, endsAt: { gt: new Date() } },
              ],
            },
          });
          if (open) {
            throw new ConflictException(
              open.status === SubscriptionStatus.PENDING_PAYMENT
                ? 'You have a subscription awaiting payment. Pay or cancel it first'
                : 'You already have an active subscription',
            );
          }

          return tx.subscription.create({
            data: {
              userId,
              planId,
              status: SubscriptionStatus.PENDING_PAYMENT,
              autoRenew: plan.recurring,
              payments: {
                create: {
                  userId,
                  amountCents: priceForCycle(plan, 0),
                  currency: plan.currency,
                  provider: this.provider.name,
                  description: plan.recurring ? 'First payment (recurring plan)' : 'Subscription purchase',
                },
              },
            },
            include: { plan: true, payments: true },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') {
        throw new ConflictException('Please try again');
      }
      throw e;
    }
  }

  // Processes the PENDING payment of a subscription. Idempotent. On success the
  // subscription is activated.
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
        await this.activate(sub.id); // idempotent repair
        return last;
      }
      throw new BadRequestException('No pending payment for this subscription');
    }
    if (sub.status !== SubscriptionStatus.PENDING_PAYMENT) {
      throw new BadRequestException('This subscription is not awaiting payment');
    }

    // Claim the payment atomically so two requests cannot charge it twice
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
      await this.prisma.payment.update({ where: { id: pending.id }, data: { processedAt: null } });
      throw e;
    }

    if (result.success) {
      const payment = await this.prisma.payment.update({
        where: { id: pending.id },
        data: { status: PaymentStatus.SUCCEEDED, providerRef: result.providerRef },
      });
      await this.activate(sub.id);
      return payment;
    }

    // Failure: mark FAILED and open a fresh PENDING payment for the retry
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
        description: pending.description,
      },
    });
    throw new BadRequestException(result.failureReason ?? 'Payment failed');
  }

  // Activates a paid subscription. Idempotent. Starts now (only one subscription can
  // be open at a time, so there is nothing to queue behind).
  async activate(subscriptionId: number) {
    return this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: { plan: true },
      });
      if (!sub) throw new NotFoundException('Subscription not found');
      if (sub.status !== SubscriptionStatus.PENDING_PAYMENT) return sub;

      const startsAt = new Date();
      const endsAt = new Date(startsAt.getTime() + sub.plan.durationDays * DAY_MS);
      const res = await tx.subscription.updateMany({
        where: { id: sub.id, status: SubscriptionStatus.PENDING_PAYMENT },
        data: {
          status: SubscriptionStatus.ACTIVE,
          startsAt,
          endsAt,
          cycles: 1,
          autoRenew: sub.plan.recurring,
        },
      });
      if (res.count === 0) return sub;
      return tx.subscription.findUniqueOrThrow({
        where: { id: sub.id },
        include: { plan: true },
      });
    });
  }

  // Cancels a subscription.
  // - awaiting payment: canceled right away, pending payments canceled too
  // - active recurring: automatic renewal stops, access lasts until the end date
  // - active fixed: canceled right away (no refund)
  async cancel(userId: number, subscriptionId: number) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not your subscription');

    const now = new Date();

    if (sub.status === SubscriptionStatus.PENDING_PAYMENT) {
      return this.prisma.$transaction(async (tx) => {
        await tx.payment.updateMany({
          where: { subscriptionId: sub.id, status: PaymentStatus.PENDING },
          data: { status: PaymentStatus.CANCELED, processedAt: now },
        });
        return tx.subscription.update({
          where: { id: sub.id },
          data: { status: SubscriptionStatus.CANCELED, canceledAt: now },
          include: { plan: true },
        });
      });
    }

    if (sub.status === SubscriptionStatus.ACTIVE) {
      if (sub.canceledAt) throw new BadRequestException('This subscription is already canceled');
      if (sub.plan.recurring) {
        return this.prisma.subscription.update({
          where: { id: sub.id },
          data: { autoRenew: false, canceledAt: now },
          include: { plan: true },
        });
      }
      return this.prisma.subscription.update({
        where: { id: sub.id },
        data: { status: SubscriptionStatus.CANCELED, canceledAt: now, autoRenew: false, endsAt: now },
        include: { plan: true },
      });
    }

    throw new BadRequestException('Only active or unpaid subscriptions can be canceled');
  }

  // Renewal of a finished subscription: only allowed once it has expired.
  // Creates a new PENDING_PAYMENT subscription for the same plan.
  async renew(userId: number, subscriptionId: number) {
    const sub = await this.prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not your subscription');
    if (sub.status !== SubscriptionStatus.EXPIRED) {
      throw new BadRequestException('You can only renew a subscription after it has expired');
    }
    return this.purchase(userId, sub.planId);
  }

  // Charges recurring subscriptions that reached their end date. On success the
  // period is extended and the cycle count grows (so the price drops). On failure
  // the subscription expires and auto-renewal stops.
  async processAutoRenewals(now = new Date()) {
    const due = await this.prisma.subscription.findMany({
      where: {
        status: SubscriptionStatus.ACTIVE,
        autoRenew: true,
        canceledAt: null,
        endsAt: { lte: now },
      },
      include: { plan: true },
    });

    let renewed = 0;
    for (const sub of due) {
      if (!sub.endsAt) continue;
      const oldEnd = sub.endsAt;

      if (!sub.plan.active) {
        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: { status: SubscriptionStatus.EXPIRED, autoRenew: false },
        });
        continue;
      }

      // Claim this renewal (optimistic lock on endsAt) so it is never charged twice
      const newEnd = new Date(oldEnd.getTime() + sub.plan.durationDays * DAY_MS);
      const claim = await this.prisma.subscription.updateMany({
        where: { id: sub.id, status: SubscriptionStatus.ACTIVE, endsAt: oldEnd, canceledAt: null },
        data: { endsAt: newEnd },
      });
      if (claim.count === 0) continue;

      const amountCents = priceForCycle(sub.plan, sub.cycles);
      const payment = await this.prisma.payment.create({
        data: {
          subscriptionId: sub.id,
          userId: sub.userId,
          amountCents,
          currency: sub.plan.currency,
          provider: this.provider.name,
          description: `Automatic renewal #${sub.cycles}`,
          processedAt: now,
        },
      });

      let result;
      try {
        result = await this.provider.charge({
          amountCents,
          currency: sub.plan.currency,
          reference: `payment-${payment.id}`,
        });
      } catch (e) {
        result = { success: false, failureReason: e instanceof Error ? e.message : 'Payment error' };
      }

      if (result.success) {
        await this.prisma.$transaction([
          this.prisma.payment.update({
            where: { id: payment.id },
            data: { status: PaymentStatus.SUCCEEDED, providerRef: result.providerRef },
          }),
          this.prisma.subscription.update({
            where: { id: sub.id },
            data: { cycles: { increment: 1 } },
          }),
        ]);
        renewed++;
      } else {
        await this.prisma.$transaction([
          this.prisma.payment.update({
            where: { id: payment.id },
            data: { status: PaymentStatus.FAILED, failureReason: result.failureReason },
          }),
          this.prisma.subscription.update({
            where: { id: sub.id },
            data: { status: SubscriptionStatus.EXPIRED, autoRenew: false, endsAt: oldEnd },
          }),
        ]);
      }
    }
    return renewed;
  }

  // Marks ACTIVE subscriptions whose end date has passed as EXPIRED
  async expireDue(now = new Date()) {
    const res = await this.prisma.subscription.updateMany({
      where: { status: SubscriptionStatus.ACTIVE, endsAt: { lte: now } },
      data: { status: SubscriptionStatus.EXPIRED, autoRenew: false },
    });
    return res.count;
  }

  @Cron(CronExpression.EVERY_HOUR)
  async handleExpiration() {
    const renewed = await this.processAutoRenewals();
    if (renewed > 0) this.logger.log(`Renewed ${renewed} subscription(s)`);
    const count = await this.expireDue();
    if (count > 0) this.logger.log(`Expired ${count} subscription(s)`);
  }

  // Used by check-in, lockers and classes
  async hasActiveSubscription(userId: number): Promise<boolean> {
    return (await this.getActiveSubscription(userId)) !== null;
  }

  async getActiveSubscription(userId: number, db: Prisma.TransactionClient = this.prisma) {
    const now = new Date();
    return db.subscription.findFirst({
      where: {
        userId,
        status: SubscriptionStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      include: { plan: true },
    });
  }
}
