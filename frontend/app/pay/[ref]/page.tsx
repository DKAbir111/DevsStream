'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ErrorMessage, Loading } from '@/components/messages';
import { api, errorMessage } from '@/lib/api';
import { money } from '@/lib/format';
import { useLoad } from '@/lib/use-load';

const actions = [
  { action: 'succeed', name: 'Succeed' },
  { action: 'fail', name: 'Fail' },
  { action: 'succeed-twice', name: 'Succeed and send the webhook twice' },
  { action: 'succeed-late', name: 'Succeed but send the webhook after 9 minutes' },
];

// pretend payment company
export default function PayPage() {
  const { ref } = useParams<{ ref: string }>();
  const router = useRouter();
  const { data: payment, error, reload } = useLoad<{ bookingId: number; amount: number; status: string }>(`/fake-gateway/${ref}`);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // already paid, leave this page
  const finished = payment !== null && payment.status !== 'PENDING';
  useEffect(() => {
    if (finished) router.replace(`/checkout/${payment.bookingId}`);
  }, [finished, payment, router]);

  if (!payment || finished) return error ? <ErrorMessage message={error} onRetry={reload} /> : <Loading text="Opening the payment page" />;

  async function choose(action: string) {
    setBusy(true);
    try {
      await api(`/fake-gateway/${ref}`, { method: 'POST', body: { action } });
      router.replace(`/checkout/${payment?.bookingId}`);
    } catch (failure) {
      setProblem(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <BackLink href={`/checkout/${payment.bookingId}`}>Checkout</BackLink>
      <div className="card text-center">
        <h1 className="text-2xl font-bold">Test payment</h1>
        <p className="text-soft">This is a pretend payment company. No real money is used.</p>
        <p className="my-6 text-6xl font-extrabold tabular-nums">{money(payment.amount)}</p>
        {problem && <ErrorMessage message={problem} />}
        <div className="grid gap-3">
          {actions.map(({ action, name }, index) => (
            <button key={action} type="button" disabled={busy} onClick={() => choose(action)} className={index === 0 ? 'button' : 'button-quiet'}>
              {name}
            </button>
          ))}
        </div>
        <div className="mt-6 border-t border-line pt-5">
          <p className="mb-3 text-sm text-soft">For testing: ends the hold now and sends the late webhook, with no 9 minute wait.</p>
          <button type="button" disabled={busy} onClick={() => choose('succeed-late-now')} className="button-quiet w-full">Late payment without waiting</button>
        </div>
      </div>
    </div>
  );
}
