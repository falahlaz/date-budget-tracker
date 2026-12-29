import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeviceToken } from '@prisma/client';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { DeviceTokensService } from './device-tokens.service';
import { CreateDeviceTokenDto } from './dto/create-device-token.dto';

interface DeviceTokenResponse {
  id: number;
  name: string;
  lastUsedAt: string | null;
  createdAt: string;
}

function toResponse(device: DeviceToken): DeviceTokenResponse {
  return {
    id: device.id,
    name: device.name,
    lastUsedAt: device.lastUsedAt?.toISOString() ?? null,
    createdAt: device.createdAt.toISOString(),
  };
}

@ApiTags('payment-notifications')
@Controller('device-tokens')
export class DeviceTokensController {
  constructor(private readonly devices: DeviceTokensService) {}

  @Get()
  @ApiOperation({ summary: 'Phones allowed to send notifications' })
  async list(@CurrentUser('id') userId: number): Promise<DeviceTokenResponse[]> {
    return (await this.devices.list(userId)).map(toResponse);
  }

  @Post()
  @ApiOperation({ summary: 'Issue a device token; the raw value is only ever returned here' })
  async create(
    @CurrentUser('id') userId: number,
    @Body() dto: CreateDeviceTokenDto,
  ): Promise<DeviceTokenResponse & { token: string }> {
    const { device, token } = await this.devices.create(userId, dto.name);
    return { ...toResponse(device), token };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a device token' })
  revoke(@CurrentUser('id') userId: number, @Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.devices.revoke(userId, id);
  }
}
