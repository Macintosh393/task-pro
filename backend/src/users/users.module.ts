import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity.js';
import { AvatarStorageService } from './avatar-storage.service.js';
import { UsersController } from './users.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  providers: [UsersService, AvatarStorageService],
  exports: [UsersService],
  controllers: [UsersController],
})
export class UsersModule {}
