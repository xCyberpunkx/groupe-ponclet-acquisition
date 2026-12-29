import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DemoUser } from '../entities/demo-user.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DemoUser,
    ]),
  ],

  exports: [
    TypeOrmModule,
  ],
})
export class AuthModule {}