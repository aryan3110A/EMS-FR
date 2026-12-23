'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { writeCurrentUser } from '@/lib/current-user';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('ems_token');
    if (!token) {
      router.replace('/login');
      return;
    }
    // Refresh the stored profile so location / scope changes made in Accounts apply
    // without a re-login (22.12.26 RF-01/02). Failures are ignored; the API still enforces access.
    api.me().then((u) => u && writeCurrentUser(u)).catch(() => undefined);
  }, [router]);

  return <>{children}</>;
}
