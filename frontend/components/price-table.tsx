import { money } from '@/lib/format';
import type { Price } from '@/lib/types';

const discountNames: Record<string, string> = { P2: 'Group discount', P3: 'Coupon discount' };

export function PriceTable({ price, paid = false }: { price: Price; paid?: boolean }) {
  const discountName = (price.discountCode && discountNames[price.discountCode]) ?? 'Booking discount';
  const lines = [
    { name: 'Seats', amount: price.gross },
    { name: 'Early bird discount', amount: -price.earlyBird },
    { name: discountName, amount: -price.discount },
    { name: 'Service fee', amount: price.serviceFee },
    { name: 'VAT', amount: price.vat },
  ];
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 tabular-nums">
      {lines.map(({ name, amount }) => (
        <div key={name} className="contents">
          <dt className="text-soft">{name}</dt>
          <dd className="text-right">{amount < 0 ? `−${money(-amount)}` : money(Math.abs(amount))}</dd>
        </div>
      ))}
      <dt className="mt-3 border-t border-line pt-3 text-xl font-bold">{paid ? 'Total paid' : 'Total to pay'}</dt>
      <dd className="mt-3 border-t border-line pt-3 text-right text-xl font-bold">{money(price.payable)}</dd>
    </dl>
  );
}
