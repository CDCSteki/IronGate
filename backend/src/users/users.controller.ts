import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Req,
} from '@nestjs/common';
import { IsEnum } from 'class-validator';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import { UsersService } from './users.service';

class SetRoleDto {
  @IsEnum(Role) role: Role;
}

@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  @Auth(Role.ADMIN)
  @Patch(':id/role')
  setRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetRoleDto,
    @Req() req: any,
  ) {
    if (req.user?.userId === id) {
      throw new BadRequestException('You cannot change your own role');
    }
    return this.users.setRole(id, dto.role);
  }
}