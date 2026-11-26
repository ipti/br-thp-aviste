import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser, JwtPayload } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { TermsService } from './terms.service';

@ApiTags('terms')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('terms')
export class TermsController {
  constructor(private readonly terms: TermsService) {}
  @Get('classrooms/:id')
  classroom(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtPayload) {
    return this.terms.classroom(id, user);
  }
  @Post('classrooms/:id/refresh')
  @Roles(Role.ADMIN, Role.TRIADOR)
  refreshClassroom(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtPayload) {
    return this.terms.classroom(id, user, true);
  }
  @Get('students/:id')
  student(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtPayload) {
    return this.terms.student(id, user);
  }
  @Post('students/:id/refresh')
  @Roles(Role.ADMIN, Role.TRIADOR)
  refreshStudent(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: JwtPayload) {
    return this.terms.student(id, user, true);
  }
}
