import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query';
import type { AccountUsage, AuthConfig, PremiumFeature, QuotaSnapshot } from '@/types/api';

/** Public server settings; they change only on a redeploy. */
export function useAuthConfig() {
  return useQuery({
    queryKey: queryKeys.authConfig,
    queryFn: ({ signal }) => api.get<AuthConfig>('/auth/config', signal),
    staleTime: Infinity,
  });
}

export function useAccountUsage() {
  return useQuery({
    queryKey: queryKeys.usage,
    queryFn: ({ signal }) => api.get<AccountUsage>('/account/usage', signal),
  });
}

/**
 * Writes a fresh quota figure straight into the usage cache.
 *
 * A metered response already says where the count stands, so there is no need for a
 * second request to find out -- and the "Sisa scan" line updates the moment a scan lands.
 */
export function useRecordQuota() {
  const client = useQueryClient();

  return useCallback(
    (feature: PremiumFeature, quota: QuotaSnapshot) => {
      client.setQueryData<AccountUsage>(queryKeys.usage, (current) =>
        current
          ? {
              ...current,
              features: { ...current.features, [feature]: { used: quota.used, limit: quota.limit } },
            }
          : current,
      );
    },
    [client],
  );
}

/** After a 402 the cached count is stale by definition; ask the server again. */
export function useRefreshUsage() {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: queryKeys.usage }), [client]);
}
