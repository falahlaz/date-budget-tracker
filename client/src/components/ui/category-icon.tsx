import {
  Car,
  Clapperboard,
  Coffee,
  Ellipsis,
  Gift,
  HeartPulse,
  ReceiptText,
  ShoppingBag,
  Siren,
  Smartphone,
  Tag,
  Ticket,
  Users,
  Utensils,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Category icon names as stored on the row (default-categories.ts on the server), mapped
 * to their glyphs. A static map rather than lucide's dynamic import: the whole icon set is
 * several hundred kilobytes, and these are the only names the app ever seeds.
 */
const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  clapperboard: Clapperboard,
  car: Car,
  coffee: Coffee,
  ticket: Ticket,
  gift: Gift,
  ellipsis: Ellipsis,
  siren: Siren,
  'heart-pulse': HeartPulse,
  users: Users,
  wrench: Wrench,
  smartphone: Smartphone,
  zap: Zap,
  'shopping-bag': ShoppingBag,
  receipt: ReceiptText,
};

/**
 * A category's icon on a tinted tile of its own colour.
 *
 * The tint is the stored hex at low alpha, so it follows whatever colour the user picked
 * without needing a light and a dark variant of every palette entry.
 */
export function CategoryIcon({
  icon,
  color,
  size = 'md',
  className,
  fallback: Fallback = Tag,
}: {
  icon?: string | null;
  color?: string | null;
  size?: 'sm' | 'md';
  className?: string;
  fallback?: LucideIcon;
}) {
  const Icon = (icon && ICONS[icon]) || Fallback;
  const tint = color ?? 'var(--text-3)';

  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center rounded-2xl',
        size === 'md' ? 'h-11 w-11' : 'h-9 w-9 rounded-xl',
        className,
      )}
      style={{ backgroundColor: `color-mix(in srgb, ${tint} 16%, transparent)`, color: tint }}
    >
      <Icon className={size === 'md' ? 'h-5 w-5' : 'h-4 w-4'} strokeWidth={2.2} />
    </span>
  );
}
