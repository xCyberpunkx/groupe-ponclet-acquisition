import type { Request } from 'express';

import type { DemoUser } from '../entities/demo-user.entity.js';

/**
 * Express request extended with our authenticated demo user.
 */
export interface AuthenticatedRequest extends Request {
  demoUser: DemoUser;
}