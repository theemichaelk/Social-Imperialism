import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export function useFeatureLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const next = await loader();
      setData(next);
    } catch (e) {
      setError((e as Error).message || 'Request failed');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load]),
  );

  return { data, setData, loading, refreshing, error, load };
}
