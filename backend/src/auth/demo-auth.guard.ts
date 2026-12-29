import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';

import type { Repository } from 'typeorm';

import { DemoUser } from '../entities/demo-user.entity.js';

import type { AuthenticatedRequest } from './authenticated-request.js';

@Injectable()
export class DemoAuthGuard implements CanActivate {
  constructor(
    @InjectRepository(DemoUser)
    private readonly demoUsersRepository: Repository<DemoUser>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 1. Obtain the current HTTP request.
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();

    // 2. Read the x-demo-user header.
    const usernameHeader = request.headers['x-demo-user'];

    // 3. Reject missing or malformed headers.
    if (
      typeof usernameHeader !== 'string' ||
      usernameHeader.trim().length === 0
    ) {
      throw new UnauthorizedException(
        'A valid x-demo-user header is required.',
      );
    }

    // 4. Normalize the username.
    const username = usernameHeader.trim().toLowerCase();

    // 5. Find the demo user and load its associated entity.
    const demoUser = await this.demoUsersRepository.findOne({
      where: {
        username,
      },
      relations: {
        entity: true,
      },
    });

    // 6. Reject identities that do not exist.
    if (!demoUser) {
      throw new UnauthorizedException('Unknown demo user.');
    }

    // 7. Attach the authenticated user to the HTTP request.
    request.demoUser = demoUser;

    // 8. Allow the request to continue.
    return true;
  }
}