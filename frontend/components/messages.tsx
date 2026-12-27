import type { ReactNode } from 'react';

export function Loading({ text }: { text: string }) {
  return (
    <p role="status" className="flex items-center gap-3 py-10 text-soft">
      <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-line border-t-leaf motion-reduce:animate-none" />
      {text}
    </p>
  );
}

export function ErrorMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="card my-4">
      <p className="font-semibold text-alert">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="button-quiet mt-3">Try again</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="my-4 rounded-3xl border border-dashed border-[#7d9088] px-5 py-14 text-center">
      <p className="text-xl font-bold">{title}</p>
      <div className="mt-1 text-soft">{children}</div>
    </div>
  );
}
