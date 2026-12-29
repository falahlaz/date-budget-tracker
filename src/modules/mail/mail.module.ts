import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '@/config/env.schema';
import { DisabledMailService, LogMailService } from './log-mail.service';
import { MAIL_SERVICE } from './mail.service';
import { ResendMailService } from './resend-mail.service';

@Global()
@Module({
  providers: [
    {
      provide: MAIL_SERVICE,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        switch (config.get('MAIL_DRIVER', { infer: true })) {
          case 'resend':
            return new ResendMailService(config);
          case 'log':
            return new LogMailService();
          default:
            return new DisabledMailService();
        }
      },
    },
  ],
  exports: [MAIL_SERVICE],
})
export class MailModule {}
