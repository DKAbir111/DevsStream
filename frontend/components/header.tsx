'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { User } from '@/lib/types';

export function Header() {
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loaded, setLoaded] = useState(false);

  // who is logged in?
  useEffect(() => {
    api<User>('/auth/me')
      .then(setUser, () => setUser(null))
      .finally(() => setLoaded(true));
  }, [pathname]);

  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
    window.location.assign('/');
  }

  const look = 'cursor-pointer rounded-full px-3 py-2.5 font-semibold hover:bg-line';
  return (
    <header>
      <nav aria-label="Main" className="mx-auto flex h-18 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="mr-auto text-2xl font-extrabold">DevsStream</Link>
        {user?.role === 'CUSTOMER' && <Link href="/bookings" className={look}>My bookings</Link>}
        {user?.role === 'ORGANIZER' && <Link href="/organizer" className={look}>Dashboard</Link>}
        {user && <span className="hidden text-soft sm:inline">{user.name}</span>}
        {user && <button type="button" onClick={signOut} className={look}>Sign out</button>}
        {loaded && !user && pathname !== '/login' && <Link href="/login" className={look}>Sign in</Link>}
      </nav>
    </header>
  );
}
