/**
 * The bank that issued an IBAN, shown as a small logo chip beside the number.
 *
 * Purely informational: the chip is derived from the IBAN itself and never
 * edits or replaces the stored value.
 */
import { Landmark } from 'lucide-react';
import { bankFromIban } from './banks';

type Lang = 'ar' | 'en';

export function BankBadge({ iban, lang }: { iban: string | null | undefined; lang: Lang }) {
  const bank = bankFromIban(iban);
  if (!bank) return null;
  const name = lang === 'ar' ? bank.ar : bank.en;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={name} aria-label={name}>
      {bank.logo
        ? <img src={'/banks/' + bank.logo} alt="" aria-hidden="true" loading="lazy" />
        : <span className="grid size-4 place-items-center rounded-full bg-muted" aria-hidden="true"><Landmark size={12} /></span>}
      <span className="truncate">{name}</span>
    </span>
  );
}
