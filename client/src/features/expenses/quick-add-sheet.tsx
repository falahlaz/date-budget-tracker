import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Chip, ChipRow } from '@/components/ui/chip';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/section';
import { Sheet } from '@/components/ui/sheet';
import { cn } from '@/lib/cn';
import { CategoryPicker } from '@/features/categories/category-picker';
import { useCurrentWeekReport } from '@/features/reports/hooks';
import { ApiError } from '@/lib/api';
import { formatAmountInput, formatRupiah, parseAmountInput } from '@/lib/format';
import { shiftDate, todayInJakarta } from '@/lib/today';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  SCAN_PROVIDER_LABELS,
  type PaymentMethod,
  type ScanProvider,
  type ScanResult,
} from '@/types/api';
import { useCreateExpense, useMerchantSuggestions } from './hooks';
import { prefillFromScan } from './receipt-scan';
import { ReceiptScanPanel } from './receipt-scan-panel';

/**
 * S6 Quick Add (PRD 9.6).
 *
 * Field order follows input speed, not data model tidiness: amount first (autofocused,
 * numeric keyboard), then the place. The place sits high because picking a known one
 * auto-fills category and payment method, which makes the rest of the form disappear --
 * that is the whole reason the field earns its position (goal G3, under 20 seconds).
 *
 * The same sheet records income (Pemasukan): money that comes back into the wallet from
 * outside, like cashback or change handed back. One + button stays the one way in. Income
 * has no category, payment method or receipt, so those fields drop away in that mode.
 */
export function QuickAddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const week = useCurrentWeekReport();
  const createExpense = useCreateExpense();

  const [mode, setMode] = useState<EntryMode>('SPEND');
  const income = mode === 'INCOME';
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [merchantQuery, setMerchantQuery] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [spentOn, setSpentOn] = useState(todayInJakarta());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [note, setNote] = useState('');
  const [confirmingOverspend, setConfirmingOverspend] = useState(false);
  // Set while the form holds values read off a receipt that the user has not yet confirmed.
  const [pendingScan, setPendingScan] = useState<{
    provider: ScanProvider;
    filled: string[];
  } | null>(null);

  const amount = parseAmountInput(amountText);
  const today = todayInJakarta();

  // 250ms debounce keeps the suggestion endpoint quiet while the user is mid-word (PRD 9.6).
  useEffect(() => {
    const timer = window.setTimeout(() => setMerchantQuery(merchant.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [merchant]);

  // Income sources are not places; suggesting "Bakmi GM" for them would only be noise.
  const suggestions = useMerchantSuggestions(income ? '' : merchantQuery);

  const reset = () => {
    setMode('SPEND');
    setAmountText('');
    setMerchant('');
    setMerchantQuery('');
    setCategoryId(null);
    setSpentOn(todayInJakarta());
    setPaymentMethod('CASH');
    setNote('');
    setConfirmingOverspend(false);
    setPendingScan(null);
  };

  const applyScan = (result: ScanResult) => {
    const prefill = prefillFromScan(result, { today, note });

    if (prefill.amountText !== undefined) setAmountText(prefill.amountText);
    if (prefill.merchant !== undefined) {
      setMerchant(prefill.merchant);
      setMerchantQuery(prefill.merchant);
    }
    if (prefill.spentOn !== undefined) setSpentOn(prefill.spentOn);
    if (prefill.paymentMethod !== undefined) setPaymentMethod(prefill.paymentMethod);
    if (prefill.note !== undefined) setNote(prefill.note);

    setConfirmingOverspend(false);
    setPendingScan({ provider: result.provider, filled: prefill.filled });
  };

  /**
   * How far this expense would push the current week into the red.
   *
   * Only a warning: an expense is never blocked for exceeding a budget, because accurate
   * data matters more than enforcement (PRD 4.4).
   */
  const overspendWarning = useMemo(() => {
    if (income || !week.data || amount <= 0) return null;
    if (spentOn < week.data.startDate || spentOn > week.data.endDate) return null;

    const before = week.data.weekendBudget - week.data.weekendSpent;
    const after = before - amount;

    return after < 0 && before >= 0 ? Math.abs(after) : null;
  }, [income, week.data, amount, spentOn]);

  // OCR misreads happen, so scanned values are never saved until the user has looked at them.
  const canSave = amount >= 1 && !createExpense.isPending && pendingScan === null;

  const submit = async () => {
    if (overspendWarning !== null && !confirmingOverspend) {
      setConfirmingOverspend(true);
      return;
    }

    try {
      if (income) {
        await createExpense.mutateAsync({
          kind: 'INCOME',
          occurredOn: spentOn,
          amount,
          merchant: merchant.trim() === '' ? null : merchant.trim(),
          note: note.trim() === '' ? null : note.trim(),
        });

        toast.success(`+${formatRupiah(amount)} pemasukan dicatat`);
        reset();
        onClose();
        return;
      }

      await createExpense.mutateAsync({
        occurredOn: spentOn,
        amount,
        categoryId,
        merchant: merchant.trim() === '' ? null : merchant.trim(),
        paymentMethod,
        note: note.trim() === '' ? null : note.trim(),
      });

      toast.success(`${formatRupiah(amount)} tercatat`, {
        description:
          week.data && spentOn === today
            ? `Sisa jatah hari ini: ${formatRupiah(
                (week.data.days.find((day) => day.date === today)?.remaining ?? 0) - amount,
              )}`
            : undefined,
      });

      reset();
      onClose();
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : income
            ? 'Gagal menyimpan pemasukan'
            : 'Gagal menyimpan pengeluaran',
      );
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
      title={income ? 'Catat pemasukan' : 'Catat pengeluaran'}
    >
      <div className="flex flex-col gap-4">
        <div>
          <Segmented
            label="Jenis catatan"
            value={mode}
            options={ENTRY_MODES}
            onChange={(next) => {
              setMode(next);
              setConfirmingOverspend(false);
              setPendingScan(null);
            }}
          />
        </div>

        {income ? null : <ReceiptScanPanel onScanned={applyScan} />}

        {/*
          inputMode="numeric" hands entry to the keyboard the device already has: the OS
          numeric pad on a phone, the real keyboard on a PC. A custom grid of keys was
          worse than both -- on desktop it replaced a keyboard sitting right there, and on
          a phone it was one more layout to learn for no gain over the system one.
        */}
        <div
          className={cn(
            'flex items-baseline gap-2 rounded-2xl border-2 bg-surface-2/50 px-4 py-3.5',
            income ? 'border-pos' : 'border-accent',
          )}
        >
          <span className="font-mono text-[13px] font-medium text-ink-3">
            {income ? '+Rp' : 'Rp'}
          </span>
          <Input
            autoFocus
            inputMode="numeric"
            placeholder="0"
            aria-label="Nominal"
            value={amountText}
            onChange={(event) => setAmountText(formatAmountInput(event.target.value))}
            className={cn(
              'amount-display h-auto min-h-0 rounded-none border-0 bg-transparent p-0 text-[38px] shadow-none hover:border-0 focus:border-0 focus:bg-transparent focus:shadow-none focus-visible:outline-none',
              amountText === '' && 'text-ink-3',
            )}
          />
        </div>

        <Field label={income ? 'Dari mana' : 'Tempat'} hint="opsional">
          <Input
            placeholder={income ? 'Cashback, kembalian' : 'Bakmi GM'}
            value={merchant}
            maxLength={120}
            onChange={(event) => setMerchant(event.target.value)}
          />
          {!income && suggestions.data && suggestions.data.items.length > 0 ? (
            <div className="mt-2">
              <ChipRow>
                {suggestions.data.items.map((suggestion) => (
                  <Chip
                    key={suggestion.merchantKey}
                    selected={merchant.trim() === suggestion.displayName}
                    onClick={() => {
                      // Picking a place fills in what was used there last; the user can
                      // still override any of it (PRD 9.6).
                      setMerchant(suggestion.displayName);
                      setMerchantQuery(suggestion.displayName);
                      if (suggestion.lastCategoryId !== null)
                        setCategoryId(suggestion.lastCategoryId);
                      setPaymentMethod(suggestion.lastPaymentMethod);
                    }}
                  >
                    {suggestion.displayName}
                  </Chip>
                ))}
              </ChipRow>
            </div>
          ) : null}
        </Field>

        {income ? null : <CategoryPicker value={categoryId} onChange={setCategoryId} />}

        <Field label="Tanggal" required>
          <ChipRow>
            <Chip selected={spentOn === today} onClick={() => setSpentOn(today)}>
              Hari ini
            </Chip>
            <Chip
              selected={spentOn === shiftDate(today, -1)}
              onClick={() => setSpentOn(shiftDate(today, -1))}
            >
              Kemarin
            </Chip>
            <Input
              type="date"
              value={spentOn}
              max={today}
              onChange={(event) => setSpentOn(event.target.value)}
              className="w-auto shrink-0 py-0"
            />
          </ChipRow>
        </Field>

        {income ? null : (
          <Field label="Metode bayar" hint="opsional">
            <ChipRow>
              {PAYMENT_METHODS.map((method) => (
                <Chip
                  key={method}
                  selected={paymentMethod === method}
                  onClick={() => setPaymentMethod(method)}
                >
                  {PAYMENT_METHOD_LABELS[method]}
                </Chip>
              ))}
            </ChipRow>
          </Field>
        )}

        <Field label="Catatan" hint="opsional">
          <Textarea
            value={note}
            maxLength={500}
            placeholder={income ? 'sisa uang dibalikin' : 'makan malam'}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>

        {confirmingOverspend && overspendWarning !== null ? (
          <p
            className="rounded-md border border-warn/30 bg-warn-soft px-3.5 py-3 text-sm text-warn"
            role="alert"
          >
            Ini bikin weekend minggu ini minus {formatRupiah(overspendWarning)}. Tap Simpan lagi
            buat lanjut.
          </p>
        ) : null}

        {pendingScan !== null ? (
          <div
            className="flex flex-col gap-3 rounded-md border border-accent/40 bg-accent-soft px-3.5 py-3 text-sm text-accent-ink"
            role="status"
          >
            <p>
              Ini hasil baca bukti {SCAN_PROVIDER_LABELS[pendingScan.provider]}
              {pendingScan.filled.length > 0 ? ` (${pendingScan.filled.join(', ')})` : ''}. Cek
              lagi datanya ya, udah sesuai?
            </p>
            <div className="flex gap-2">
              <Button className="flex-1" variant="secondary" onClick={() => setPendingScan(null)}>
                Sudah sesuai
              </Button>
              <Button variant="ghost" onClick={reset}>
                Kosongkan
              </Button>
            </div>
          </div>
        ) : null}

        <Button size="lg" onClick={submit} disabled={!canSave}>
          {createExpense.isPending ? 'Menyimpan…' : 'Simpan'}
        </Button>
      </div>
    </Sheet>
  );
}

type EntryMode = 'SPEND' | 'INCOME';

const ENTRY_MODES: ReadonlyArray<{ value: EntryMode; label: string }> = [
  { value: 'SPEND', label: 'Pengeluaran' },
  { value: 'INCOME', label: 'Pemasukan' },
];
