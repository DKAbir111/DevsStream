'use client';
import Image from 'next/image';
import { type FormEvent, useEffect, useState } from 'react';
import emptyHall from '@/images/empty-hall.jpg';
import { api, errorMessage } from '@/lib/api';
import type { User } from '@/lib/types';

export default function LoginPage() {
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // already logged in? leave this page
  useEffect(() => {
    api<User>('/auth/me').then(goNext, () => undefined);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setSending(true);
    setError(null);
    try {
      const user = await api<User>(isNew ? '/auth/register' : '/auth/login', { method: 'POST', body });
      goNext(user);
    } catch (problem) {
      setError(errorMessage(problem));
      setSending(false);
    }
  }

  function changeForm() {
    setIsNew(!isNew);
    setError(null);
  }

  return (
    <div className="grid overflow-hidden rounded-3xl border border-line bg-white lg:min-h-[38rem] lg:grid-cols-2">
      <div className="relative h-40 bg-ink sm:h-56 lg:h-auto">
        <Image
          src={emptyHall} alt="An empty concert hall before the show" fill preload placeholder="blur"
          sizes="(min-width: 64rem) 35rem, 100vw" className="object-cover"
        />
      </div>

      <div className="mx-auto w-full max-w-md self-center px-6 py-8 sm:px-10">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{isNew ? 'Join us' : 'Welcome back'}</h1>
        <p className="mt-1 text-soft">{isNew ? 'Create an account to book tickets.' : 'Sign in to choose your seats.'}</p>

        <form onSubmit={submit} className="mt-7 grid gap-5">
          {isNew && (
            <label className="grid gap-1.5 font-semibold">
              Name
              <input name="name" required maxLength={100} autoComplete="name" className="field" />
            </label>
          )}
          <label className="grid gap-1.5 font-semibold">
            Email
            <input name="email" type="email" required autoComplete="email" className="field" />
          </label>
          <PasswordField isNew={isNew} />
          {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
          <button type="submit" disabled={sending} className="button">{isNew ? 'Create account' : 'Sign in'}</button>
        </form>

        <p className="mt-5 text-center text-soft">
          {isNew ? 'Already have an account?' : 'New here?'}{' '}
          <button type="button" onClick={changeForm} className="link min-h-11">
            {isNew ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </div>
    </div>
  );
}

function PasswordField({ isNew }: { isNew: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor="password" className="font-semibold">Password</label>
      <div className="relative">
        <input
          id="password" name="password" type={visible ? 'text' : 'password'} required minLength={isNew ? 8 : 1}
          autoComplete={isNew ? 'new-password' : 'current-password'} className="field pr-20"
        />
        <button
          type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 right-1 cursor-pointer rounded-xl px-4 font-semibold text-leaf"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {isNew && <p className="text-sm text-soft">At least 8 characters</p>}
    </div>
  );
}

// go back to the page that asked for login
function goNext(user: User) {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  // only pages of this site
  if (/^\/[a-z]/i.test(next)) return window.location.replace(next);
  window.location.replace(user.role === 'ORGANIZER' ? '/organizer' : '/');
}
