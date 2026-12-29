import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { invalidateReports, queryKeys } from '@/lib/query';
import type {
  DeviceToken,
  PaymentMethod,
  PaymentNotification,
  Transaction,
} from '@/types/api';

export type NotificationView = 'review' | 'history';

export function useNotifications(view: NotificationView) {
  return useQuery({
    queryKey: queryKeys.notifications(view),
    queryFn: () => api.get<PaymentNotification[]>(`/payment-notifications?view=${view}`),
  });
}

export interface ConfirmInput {
  id: number;
  walletId: number;
  kind: 'SPEND' | 'INCOME';
  occurredOn: string;
  amount: number;
  merchant?: string;
  categoryId?: number;
  paymentMethod?: PaymentMethod;
}

export function useConfirmNotification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: ConfirmInput) =>
      api.post<Transaction>(`/payment-notifications/${id}/confirm`, input),
    onSuccess: () => invalidateReports(client),
  });
}

/** Dismissing and splitting move no money, so only the notification lists change. */
function useNotificationAction(action: 'dismiss' | 'split') {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<void>(`/payment-notifications/${id}/${action}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export const useDismissNotification = () => useNotificationAction('dismiss');
export const useSplitNotification = () => useNotificationAction('split');

export function useDeviceTokens() {
  return useQuery({
    queryKey: queryKeys.deviceTokens,
    queryFn: () => api.get<DeviceToken[]>('/device-tokens'),
  });
}

export function useCreateDeviceToken() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api.post<DeviceToken & { token: string }>('/device-tokens', { name }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.deviceTokens }),
  });
}

export function useRevokeDeviceToken() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/device-tokens/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.deviceTokens }),
  });
}
