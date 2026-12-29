import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Chip, ChipRow } from '@/components/ui/chip';
import { Field, Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/section';
import { Sheet } from '@/components/ui/sheet';
import { CategoryPicker } from '@/features/categories/category-picker';
import { useWallets } from '@/features/wallets/hooks';
import { ApiError } from '@/lib/api';
import { formatAmountInput, parseAmountInput } from '@/lib/format';
import type { PaymentNotification } from '@/types/api';
import { useConfirmNotification } from './hooks';

const KIND_OPTIONS = [
  { value: 'SPEND', label: 'Keluar' },
  { value: 'INCOME', label: 'Masuk' },
] as const;

/** Mount it with the item's id as key: the fields start from what the notification said. */
export function ConfirmSheet({
  item,
  onClose,
}: {
  item: PaymentNotification;
  onClose: () => void;
}) {
  const confirm = useConfirmNotification();
  // Only a date-budget wallet can hold a plain spend or income.
  const wallets = (useWallets().data ?? []).filter((wallet) => wallet.type === 'DATE_BUDGET');

  const [kind, setKind] = useState<'SPEND' | 'INCOME'>(item.kind === 'INCOME' ? 'INCOME' : 'SPEND');
  const [amount, setAmount] = useState(formatAmountInput(String(item.amount)));
  const [merchant, setMerchant] = useState(item.merchant ?? '');
  const [categoryId, setCategoryId] = useState(item.suggestedCategoryId);
  const [occurredOn, setOccurredOn] = useState(item.occurredOn);
  const [chosenWalletId, setChosenWalletId] = useState<number | null>(null);

  const walletId =
    chosenWalletId ?? (wallets.find((wallet) => wallet.isDefault) ?? wallets[0])?.id;
  const value = parseAmountInput(amount);

  const submit = async () => {
    if (walletId === undefined) return;
    try {
      await confirm.mutateAsync({
        id: item.id,
        walletId,
        kind,
        occurredOn,
        amount: value,
        merchant: merchant.trim() || undefined,
        categoryId: kind === 'SPEND' ? (categoryId ?? undefined) : undefined,
        paymentMethod: item.paymentMethod ?? undefined,
      });
      toast.success(kind === 'SPEND' ? 'Pengeluaran dicatat' : 'Pemasukan dicatat');
      onClose();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Gagal mencatat');
    }
  };

  return (
    <Sheet open onOpenChange={(next) => !next && onClose()} title="Catat transaksi">
      <div className="flex flex-col gap-4">
        <Segmented label="Jenis" value={kind} onChange={setKind} options={KIND_OPTIONS} />
        <Field label="Nominal" required>
          <Input
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(formatAmountInput(event.target.value))}
          />
        </Field>
        <Field label={kind === 'SPEND' ? 'Tempat' : 'Dari'} hint="opsional">
          <Input
            value={merchant}
            maxLength={120}
            onChange={(event) => setMerchant(event.target.value)}
          />
        </Field>
        {kind === 'SPEND' ? <CategoryPicker value={categoryId} onChange={setCategoryId} /> : null}
        <Field label="Tanggal" required>
          <Input
            type="date"
            value={occurredOn}
            onChange={(event) => setOccurredOn(event.target.value)}
          />
        </Field>
        {wallets.length > 1 ? (
          <Field label="Dompet">
            <ChipRow>
              {wallets.map((wallet) => (
                <Chip
                  key={wallet.id}
                  accent={wallet.color}
                  selected={wallet.id === walletId}
                  onClick={() => setChosenWalletId(wallet.id)}
                >
                  {wallet.name}
                </Chip>
              ))}
            </ChipRow>
          </Field>
        ) : null}
        <Button
          size="lg"
          onClick={() => void submit()}
          disabled={value < 1 || !occurredOn || walletId === undefined || confirm.isPending}
        >
          {confirm.isPending ? 'Menyimpan…' : 'Simpan'}
        </Button>
      </div>
    </Sheet>
  );
}
