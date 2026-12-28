'use client';
import { type FormEvent, useState } from 'react';
import type { OrganizerEvent } from '@/app/organizer/page';
import { api, errorMessage } from '@/lib/api';
import { fromDhakaInput, toDhakaInput } from '@/lib/format';

export function EditEvent({ event, onSaved }: { event: OrganizerEvent; onSaved: () => Promise<void> }) {
  const [message, setMessage] = useState<string | null>(null);

  async function save(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    const form = new FormData(submit.currentTarget);
    try {
      const body = {
        name: form.get('name'), venue: form.get('venue'), status: form.get('status'),
        startsAt: fromDhakaInput(String(form.get('startsAt'))),
      };
      await api(`/organizer/events/${event.id}`, { method: 'PUT', body });
      await onSaved();
      setMessage('Saved.');
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  return (
    <form onSubmit={save} className="card mt-5" aria-labelledby="edit-event">
      <h2 id="edit-event" className="text-xl font-bold">Event details</h2>
      <div className="my-3 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 font-semibold">Name<input name="name" required defaultValue={event.name} className="field font-normal" /></label>
        <label className="grid gap-1 font-semibold">Venue<input name="venue" required defaultValue={event.venue} className="field font-normal" /></label>
        <label className="grid gap-1 font-semibold">
          Starts at (Dhaka time)
          <input name="startsAt" type="datetime-local" required defaultValue={toDhakaInput(event.startsAt)} className="field font-normal" />
        </label>
        <label className="grid gap-1 font-semibold">
          Status
          <select name="status" defaultValue={event.status} className="field font-normal">
            <option value="DRAFT">Draft, only you can see it</option>
            <option value="ON_SALE">On sale</option>
            <option value="CLOSED">Sales closed</option>
          </select>
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className="button">Save changes</button>
        <p role="status">{message}</p>
      </div>
    </form>
  );
}
