import { Body, Controller, Get, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { Auth } from '../auth/roles.decorator';
import { PayDto, PurchaseSubscriptionDto } from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private subscriptions: SubscriptionsService) {}

  @Auth()
  @Post()
  purchase(@Req() req: any, @Body() dto: PurchaseSubscriptionDto) {
    return this.subscriptions.purchase(req.user.userId, dto.planId);
  }

  // Rute statice ('me', 'me/payments') înainte de ':id'
  @Auth()
  @Get('me')
  listMine(@Req() req: any) {
    return this.subscriptions.listMine(req.user.userId);
  }

  @Auth()
  @Get('me/payments')
  listMyPayments(@Req() req: any) {
    return this.subscriptions.listMyPayments(req.user.userId);
  }

  @Auth()
  @Post(':id/pay')
  pay(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() dto: PayDto) {
    return this.subscriptions.pay(req.user.userId, id, dto);
  }

  @Auth()
  @Post(':id/cancel')
  cancel(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.subscriptions.cancel(req.user.userId, id);
  }

  @Auth()
  @Post(':id/renew')
  renew(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.subscriptions.renew(req.user.userId, id);
  }
}
