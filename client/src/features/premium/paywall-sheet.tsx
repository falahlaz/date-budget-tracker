import { Crown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { useAuthConfig } from './hooks';
import { paywallCopy } from './premium-copy';

/**
 * The one paywall every Premium feature opens (PRD fondasi A.7).
 *
 * Until a payment gateway exists, the call to action is PREMIUM_CONTACT_URL -- usually a
 * WhatsApp link. Without one the button says Premium is coming and does nothing, rather
 * than leading somewhere broken.
 */
export function PaywallSheet({
  feature,
  open,
  onClose,
  note,
}: {
  feature: string | undefined;
  open: boolean;
  onClose: () => void;
  /** An extra line under the pitch, e.g. what still works without Premium. */
  note?: string;
}) {
  const config = useAuthConfig();
  const copy = paywallCopy(feature);
  const contactUrl = config.data?.premiumContactUrl ?? null;

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()} title={copy.title}>
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-butter-soft text-butter-ink">
            <Crown aria-hidden className="h-5 w-5" />
          </span>
          <p className="text-[15px] text-ink-2">{copy.body}</p>
        </div>

        {note ? <p className="text-sm text-ink-3">{note}</p> : null}

        {contactUrl ? (
          <Button size="lg" asChild>
            <a href={contactUrl} target="_blank" rel="noopener noreferrer">
              Hubungi kami untuk Premium
            </a>
          </Button>
        ) : (
          <Button size="lg" disabled>
            Premium segera hadir
          </Button>
        )}

        <Button variant="ghost" asChild>
          <Link to="/premium" onClick={onClose}>
            Lihat semua manfaat Premium
          </Link>
        </Button>
      </div>
    </Sheet>
  );
}
