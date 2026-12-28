import { Controller, Get, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import { DashboardsService } from './dashboards.service';
import {
  InstructorDashboardQueryDto,
  ManagerDashboardQueryDto,
  SearchMembersQueryDto,
} from './dto/dashboard.dto';

@Controller('dashboards')
export class DashboardsController {
  constructor(private dashboards: DashboardsService) {}

  @Auth(Role.MEMBER)
  @Get('member')
  memberDashboard(@Req() req: any) {
    return this.dashboards.getMemberDashboard(req.user.userId);
  }

  @Auth(Role.INSTRUCTOR)
  @Get('instructor')
  instructorDashboard(
    @Req() req: any,
    @Query() query: InstructorDashboardQueryDto,
  ) {
    return this.dashboards.getInstructorDashboard(
      req.user.userId,
      query.days ?? 30,
    );
  }

  @Auth(Role.HELPDESK)
  @Get('helpdesk')
  helpdeskDashboard() {
    return this.dashboards.getHelpdeskDashboard();
  }

  @Auth(Role.HELPDESK)
  @Get('helpdesk/members')
  searchMembers(@Query() query: SearchMembersQueryDto) {
    return this.dashboards.searchMembers(query.q);
  }

  @Auth(Role.MANAGER)
  @Get('manager')
  managerDashboard(@Query() query: ManagerDashboardQueryDto) {
    return this.dashboards.getManagerDashboard(query.days ?? 30);
  }

  @Auth(Role.ADMIN)
  @Get('admin')
  adminDashboard() {
    return this.dashboards.getAdminDashboard();
  }
}
