'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, errorMessage } from './api';

// load data from the api
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const newest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const request = ++newest.current;
    try {
      const result = await api<T>(path);
      if (request !== newest.current) return; // old answer
      setData(result);
      setError(null);
    } catch (problem) {
      if (request !== newest.current) return;
      if (problem instanceof ApiError && problem.status === 401) return goToLogin();
      setError(errorMessage(problem));
    }
  }, [path]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes after the request
    void reload();
  }, [reload]);
  return { data, error, reload, setData };
}

export function goToLogin() {
  // come back here after login
  const next = encodeURIComponent(window.location.pathname);
  window.location.replace(`/login?next=${next}`);
}
