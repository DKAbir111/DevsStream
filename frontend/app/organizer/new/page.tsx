'use client';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ErrorMessage } from '@/components/messages';
import { api, errorMessage } from '@/lib/api';
import { fromDhakaInput } from '@/lib/format';

export default function NewEventPage() {
  const router = useRouter();
  const [sectionCount, setSectionCount] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api('/organizer/events', { method: 'POST', body: readForm(new FormData(event.currentTarget), sectionCount) });
      router.push('/organizer');
    } catch (problem) {
      setError(errorMessage(problem));
      setSaving(false);
      window.scrollTo({ top: 0 });
    }
  }

  return (
    <form onSubmit={save} className="mx-auto grid max-w-3xl gap-5">
      <div>
        <BackLink href="/organizer">Dashboard</BackLink>
        <h1 className="text-3xl font-extrabold sm:text-4xl">New event</h1>
      </div>
      {error && <ErrorMessage message={error} />}
      <div className="card grid gap-3 sm:grid-cols-2">
        <Field label="Name"><input name="name" required className="field font-normal" /></Field>
        <Field label="Venue"><input name="venue" required className="field font-normal" /></Field>
        <Field label="Starts at (Dhaka time)"><input name="startsAt" type="datetime-local" required className="field font-normal" /></Field>
        <Field label="Most seats in one booking"><input name="maxSeats" type="number" min={1} max={50} defaultValue={6} required className="field font-normal" /></Field>
      </div>

      <fieldset className="card grid gap-4">
        <legend className="float-left w-full text-xl font-bold">Sections, from front to back</legend>
        {Array.from({ length: sectionCount }, (_, index) => (
          <div key={index} className="clear-both grid grid-cols-2 gap-3 border-b border-line pb-4 sm:grid-cols-4">
            <Field label="Section name"><input name={`section${index}`} required className="field font-normal" /></Field>
            <Field label="Price (BDT)"><input name={`price${index}`} type="number" min={1} required className="field font-normal" /></Field>
            <Field label="Rows, like A, B"><input name={`rows${index}`} required className="field font-normal" /></Field>
            <Field label="Seats per row"><input name={`seats${index}`} type="number" min={1} max={500} required className="field font-normal" /></Field>
          </div>
        ))}
        <div className="flex gap-3">
          <button type="button" onClick={() => setSectionCount(sectionCount + 1)} className="button-quiet">Add a section</button>
          {sectionCount > 1 && <button type="button" onClick={() => setSectionCount(sectionCount - 1)} className="button-quiet">Remove the last one</button>}
        </div>
      </fieldset>

      <fieldset className="card grid gap-4">
        <legend className="float-left w-full text-xl font-bold">Discounts</legend>
        <p className="clear-both text-soft">Leave the percentage empty if you do not want a discount.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Early bird %"><Percent name="earlyPercent" /></Field>
          <Field label="For sections, like GOLD"><input name="earlySections" className="field font-normal" /></Field>
          <Field label="Until"><input name="earlyUntil" type="datetime-local" className="field font-normal" /></Field>
          <Field label="Group %"><Percent name="groupPercent" /></Field>
          <Field label="From how many seats"><input name="groupSeats" type="number" min={1} defaultValue={4} className="field font-normal" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Coupon %"><Percent name="couponPercent" /></Field>
          <Field label="Coupon code"><input name="couponCode" className="field font-normal" /></Field>
          <Field label="Until"><input name="couponUntil" type="datetime-local" className="field font-normal" /></Field>
          <Field label="Lowest subtotal (BDT)"><input name="couponMin" type="number" min={1} className="field font-normal" /></Field>
          <Field label="Largest discount (BDT)"><input name="couponMax" type="number" min={1} className="field font-normal" /></Field>
        </div>
      </fieldset>
      <button type="submit" disabled={saving} className="button justify-self-start">Save as draft</button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid content-end gap-1 font-semibold">{label}{children}</label>;
}

const Percent = ({ name }: { name: string }) => (
  <input name={name} type="number" min={0.01} max={100} step={0.01} className="field font-normal" />
);

// BDT to poisha, percent to basis points
function readForm(form: FormData, sectionCount: number) {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const list = (name: string) => text(name).split(',').map((item) => item.trim().toUpperCase()).filter(Boolean);
  const times100 = (name: string) => (text(name) ? Math.round(Number(text(name)) * 100) : null);
  const time = (name: string) => (text(name) ? fromDhakaInput(text(name)) : null);

  const promotions = [
    { code: 'P1', kind: 'EARLY_BIRD', percentBps: times100('earlyPercent'), sectionNames: list('earlySections'), endsAt: time('earlyUntil') },
    { code: 'P2', kind: 'GROUP', percentBps: times100('groupPercent'), minSeats: Number(text('groupSeats')) || 1 },
    {
      code: 'P3', kind: 'COUPON', percentBps: times100('couponPercent'), couponCode: text('couponCode') || null,
      endsAt: time('couponUntil'), minSubtotal: times100('couponMin'), maxDiscount: times100('couponMax'),
    },
  ].filter((promotion) => promotion.percentBps);

  return {
    name: text('name'),
    venue: text('venue'),
    startsAt: fromDhakaInput(text('startsAt')),
    maxSeats: Number(text('maxSeats')),
    sections: Array.from({ length: sectionCount }, (_, index) => ({
      name: text(`section${index}`).toUpperCase(),
      price: times100(`price${index}`),
      rows: list(`rows${index}`),
      seatsPerRow: Number(text(`seats${index}`)),
    })),
    promotions,
  };
}
