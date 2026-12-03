process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'mysql://datebud:datebud@localhost:3306/datebud';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'a'.repeat(64);
process.env.SCAN_MAX_UPLOAD_MB = '1';

import { Global, INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter } from '@/common/filters/all-exceptions.filter';
import { buildValidationPipe } from '@/common/pipes/validation.pipe';
import { ClockModule } from '@/common/clock/clock.module';
import { ConfigModule } from '@/config/config.module';
import { UsageService } from '@/modules/entitlements/usage.service';
import { OcrService } from './ocr.service';
import { ScanModule } from './scan.module';

const QUOTA = { used: 1, limit: 10, resetsOn: '2027-01-01' };
const usage = {
  reserve: jest.fn(async () => ({ feature: 'receipt_scan', period: '2026-12', snapshot: QUOTA })),
  release: jest.fn(async () => undefined),
};

/** Stands in for the global EntitlementsModule, so the quota needs no database here. */
@Global()
@Module({ providers: [{ provide: UsageService, useValue: usage }], exports: [UsageService] })
class StubEntitlementsModule {}

/**
 * The HTTP layer on its own -- multipart parsing, the size limit, validation and the error
 * envelope -- with OCR stubbed out. No database is involved, because the endpoint never
 * touches one.
 */
describe('POST /api/transactions/scan', () => {
  let app: INestApplication;
  const recognize = jest.fn();

  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule, ClockModule, StubEntitlementsModule, ScanModule],
    })
      .overrideProvider(OcrService)
      .useValue({ recognize })
      .compile();

    app = moduleRef.createNestApplication();
    // Stands in for JwtAuthGuard: the scan endpoint charges a quota to the signed-in user.
    app.use((req: { user?: object }, _res: unknown, next: () => void) => {
      req.user = { id: 1, premiumUntil: null };
      next();
    });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(buildValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    recognize.mockReset();
    usage.reserve.mockClear();
    usage.release.mockClear();
  });

  const post = () => request(app.getHttpServer()).post('/api/transactions/scan');

  it('returns the suggested fields for the chosen provider', async () => {
    recognize.mockResolvedValue('Rincian Transaksi\nGoogle One\n-Rp35.520\n11 September 2026');

    const response = await post()
      .field('provider', 'JAGO')
      .attach('file', PNG, 'a.png')
      .expect(200);

    expect(response.body).toMatchObject({
      provider: 'JAGO',
      amount: 35_520,
      occurredOn: '2026-09-11',
      merchant: 'Google One',
    });
  });

  it('rejects an unknown provider before reading the image', async () => {
    const response = await post().field('provider', 'OVO').attach('file', PNG, 'a.png').expect(422);

    expect(response.body.details).toEqual([{ field: 'provider', constraint: 'isIn' }]);
    expect(recognize).not.toHaveBeenCalled();
  });

  it('requires a file', async () => {
    await post().field('provider', 'BCA').expect(422);
  });

  it('rejects a disguised non-image with 415', async () => {
    await post()
      .field('provider', 'BCA')
      .attach('file', Buffer.from('%PDF-1.7'), { filename: 'a.jpg', contentType: 'image/jpeg' })
      .expect(415);
  });

  it('rejects a file over SCAN_MAX_UPLOAD_MB with 413', async () => {
    const response = await post()
      .field('provider', 'BCA')
      .attach('file', Buffer.alloc(1024 * 1024 + 1), 'big.png')
      .expect(413);

    expect(response.body.error).toBe('PAYLOAD_TOO_LARGE');
  });

  it('reserves one unit of quota and reports it with the result', async () => {
    recognize.mockResolvedValue('Rincian Transaksi\nGoogle One\n-Rp35.520\n11 September 2026');

    const response = await post()
      .field('provider', 'JAGO')
      .attach('file', PNG, 'a.png')
      .expect(200);

    expect(response.body.quota).toEqual(QUOTA);
    expect(usage.reserve).toHaveBeenCalledTimes(1);
    expect(usage.release).not.toHaveBeenCalled();
  });

  it('gives the unit back when the scan fails', async () => {
    recognize.mockResolvedValue('nothing that looks like an amount');

    await post().field('provider', 'JAGO').attach('file', PNG, 'a.png').expect(422);

    expect(usage.reserve).toHaveBeenCalledTimes(1);
    expect(usage.release).toHaveBeenCalledTimes(1);
  });

  it('charges nothing for a request refused by validation before the handler runs', async () => {
    await post().field('provider', 'OVO').attach('file', PNG, 'a.png').expect(422);
    expect(usage.reserve).not.toHaveBeenCalled();
  });
});
