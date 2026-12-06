import { Body, Controller, Param, ParseIntPipe, Patch } from '@nestjs/common';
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
  setRole(@Param('id', ParseIntPipe) id: number, @Body() dto: SetRoleDto) {
    return this.users.setRole(id, dto.role);
  }
}