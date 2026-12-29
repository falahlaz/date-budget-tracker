import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { AppException } from '@/common/errors';
import { DeviceTokensService } from './device-tokens.service';

/** Lets a phone in on its device token, and puts the owner where @CurrentUser looks. */
@Injectable()
export class DeviceTokenGuard implements CanActivate {
  constructor(private readonly devices: DeviceTokensService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: { id: number } }>();
    const token = /^Bearer\s+(\S+)$/i.exec(request.get('authorization') ?? '')?.[1];
    const userId = token ? await this.devices.authenticate(token) : null;

    if (userId === null) throw AppException.unauthorized('a valid device token is required');

    request.user = { id: userId };
    return true;
  }
}
