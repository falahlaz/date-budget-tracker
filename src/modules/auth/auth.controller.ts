import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CookieOptions, Request, Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '@/common/decorators/current-user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { Env } from '@/config/env.schema';
import { AuthService, LoginResult, PublicUser } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import {
  LOGIN_THROTTLER,
  LOGIN_THROTTLE_LIMIT,
  LOGIN_THROTTLE_TTL_MS,
  LoginThrottlerGuard,
} from './guards/login-throttler.guard';
import { PasswordResetService } from './password-reset.service';

export const REFRESH_COOKIE = 'refresh_token';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Public()
  @UseGuards(LoginThrottlerGuard)
  @Throttle({ [LOGIN_THROTTLER]: { limit: LOGIN_THROTTLE_LIMIT, ttl: LOGIN_THROTTLE_TTL_MS } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange credentials for an access token and refresh cookie' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(dto.email, dto.password, request.get('user-agent'));
    return this.respondWithSession(result, response);
  }

  /** What the sign-in screen needs to know before anyone is signed in. */
  @Public()
  @Get('config')
  @ApiOperation({ summary: 'Public auth settings (whether sign-up is open)' })
  publicConfig(): {
    registrationEnabled: boolean;
    passwordResetEnabled: boolean;
    premiumContactUrl: string | null;
  } {
    return {
      registrationEnabled: this.auth.registrationEnabled,
      passwordResetEnabled: this.passwordReset.enabled,
      premiumContactUrl: this.auth.premiumContactUrl,
    };
  }

  /**
   * Always the same 200, whether or not the email has an account (PRD fondasi B.2 rule 4).
   * The work runs after the response so its duration cannot tell the two apart either.
   */
  @Public()
  @UseGuards(LoginThrottlerGuard)
  @Throttle({ [LOGIN_THROTTLER]: { limit: LOGIN_THROTTLE_LIMIT, ttl: LOGIN_THROTTLE_TTL_MS } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Email a password reset link, if the address has an account' })
  forgotPassword(@Body() dto: ForgotPasswordDto): { message: string } {
    this.passwordReset.assertEnabled();

    void this.passwordReset
      .requestReset(dto.email)
      .catch((error: Error) => this.logger.error(`password reset email failed: ${error.message}`));

    return { message: 'Kalau email itu terdaftar, link reset sudah kami kirim.' };
  }

  @Public()
  @UseGuards(LoginThrottlerGuard)
  @Throttle({ [LOGIN_THROTTLER]: { limit: LOGIN_THROTTLE_LIMIT, ttl: LOGIN_THROTTLE_TTL_MS } })
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Set a new password from a reset link; signs out every device' })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    this.passwordReset.assertEnabled();
    await this.passwordReset.resetPassword(dto.token, dto.newPassword);
  }

  /** Shares the login throttle: both are unauthenticated writes worth rate-limiting. */
  @Public()
  @UseGuards(LoginThrottlerGuard)
  @Throttle({ [LOGIN_THROTTLER]: { limit: LOGIN_THROTTLE_LIMIT, ttl: LOGIN_THROTTLE_TTL_MS } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an account and sign in (when ALLOW_REGISTRATION=true)' })
  async register(
    @Body() dto: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.register(dto, request.get('user-agent'));
    return this.respondWithSession(result, response);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh cookie and issue a fresh access token' })
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.refresh(
      request.cookies?.[REFRESH_COOKIE] as string | undefined,
      request.get('user-agent'),
    );

    const { user: _user, ...session } = this.respondWithSession(result, response);
    // Refresh only renews the session; it does not re-send the profile (PRD 8.2).
    return session;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the refresh token and clear the cookie' })
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.cookies?.[REFRESH_COOKIE] as string | undefined);
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in user, with their plan' })
  me(@CurrentUser() user: AuthenticatedUser): PublicUser {
    return this.auth.toPublicUser(user);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change the password and sign out every other session' })
  async changePassword(
    @CurrentUser('id') userId: number,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.changePassword(userId, dto.currentPassword, dto.newPassword);
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  private respondWithSession(result: LoginResult, response: Response) {
    response.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...this.cookieOptions(),
      maxAge: this.auth.refreshTtlDays * 86_400_000,
    });

    return {
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      user: result.user,
    };
  }

  /**
   * The refresh token is httpOnly so no script can read it, and scoped to /api/auth so it
   * is only ever sent to the two endpoints that consume it.
   *
   * Secure defaults to on in production but stays overridable, because it is a property of
   * how the app is *served*, not of NODE_ENV: a production build reached over plain HTTP
   * (a LAN deploy with no TLS terminator) would have this cookie silently dropped by the
   * browser, and the only visible symptom is that every reload lands back on /login.
   */
  private cookieOptions(): CookieOptions {
    const explicitSecure = this.config.get('COOKIE_SECURE', { infer: true });

    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: explicitSecure ?? this.config.get('NODE_ENV', { infer: true }) === 'production',
      path: '/api/auth',
    };
  }
}
