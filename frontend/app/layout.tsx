import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import { type ReactNode, Suspense } from 'react';
import { Header } from '@/components/header';
import './globals.css';

const geist = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'DevsStream, live event tickets',
  description: 'Choose your seats and book tickets for live events.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={geist.variable}>
      <body className="font-sans antialiased">
        <Suspense fallback={<div className="h-18" />}>
          <Header />
        </Suspense>
        <main className="mx-auto max-w-6xl px-4 pt-2 pb-10 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
