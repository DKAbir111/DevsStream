import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-3xl font-extrabold sm:text-4xl">We cannot find this page</h1>
      <p className="mt-3 mb-6 text-soft">The address may be wrong, or the page has moved.</p>
      <Link href="/" className="button">See all events</Link>
    </div>
  );
}
