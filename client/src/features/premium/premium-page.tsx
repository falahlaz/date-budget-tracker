import { Check, Clock, Crown } from 'lucide-react';
import { PageHeader } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionHead } from '@/components/ui/section';
import { useAuth } from '@/features/auth/auth-context';
import { useAccountUsage, useAuthConfig } from './hooks';
import { PlanBadge } from './plan-badge';
import { PREMIUM_BENEFITS, formatResetDay, remainingQuota } from './premium-copy';

/**
 * What Premium is, what the account has now, and how to get it (PRD fondasi A.7).
 *
 * Features that are not built yet are listed as "segera" rather than left out or sold as
 * if they existed: someone paying today is paying for scans, and should know it.
 */
export function PremiumPage() {
  const { user } = useAuth();
  const usage = useAccountUsage();
  const config = useAuthConfig();
  const premium = user?.plan === 'PREMIUM';
  const scan = usage.data?.features.receipt_scan;
  const scansLeft = scan ? remainingQuota(scan) : null;
  const contactUrl = config.data?.premiumContactUrl ?? null;

  return (
    <>
      <PageHeader title="Premium" chrome={false} />

      <Card className="mb-7 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-butter-soft text-butter-ink">
            <Crown aria-hidden className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm text-ink-3">Paket kamu sekarang</div>
            {user ? <PlanBadge user={user} className="mt-1" /> : null}
          </div>
        </div>

        {scan && usage.data ? (
          <p className="text-sm text-ink-2">
            {scansLeft === null
              ? `Scan bulan ini: ${scan.used} (tanpa batas).`
              : `Sisa scan bulan ini: ${scansLeft} dari ${scan.limit}. Kuota balik lagi tanggal ${formatResetDay(usage.data.resetsOn)}.`}
          </p>
        ) : null}
      </Card>

      <section className="mb-7">
        <SectionHead title="Yang kamu dapat dengan Premium" />
        <ul className="divide-y divide-line rounded-lg border border-line/70 bg-surface px-4 shadow-sm">
          {PREMIUM_BENEFITS.map((benefit) => (
            <li key={benefit.title} className="flex items-start gap-3 py-3">
              {benefit.soon ? (
                <Clock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
              ) : (
                <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-pos" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">
                  {benefit.title}
                  {benefit.soon ? (
                    <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-3">
                      Segera
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-ink-3">{benefit.hint}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-3">
          Fitur inti — jatah harian, budget weekend, carry-over, tabungan, tagihan — tetap gratis.
        </p>
      </section>

      {premium ? null : contactUrl ? (
        <Button size="lg" className="w-full" asChild>
          <a href={contactUrl} target="_blank" rel="noopener noreferrer">
            Hubungi kami untuk Premium
          </a>
        </Button>
      ) : (
        <Button size="lg" className="w-full" disabled>
          Premium segera hadir
        </Button>
      )}
    </>
  );
}
