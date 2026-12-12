import * as React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export type SectionCard = {
  label: string;
  value: string;
  trend?: 'up' | 'down' | 'flat';
  badge?: string;
  headline: string;
  footnote: string;
  onClick?: () => void;
};

// dashboard-01 section cards: label, big tabular number, trend badge pinned to the
// corner, then a bold headline with a muted footnote underneath.
export function SectionCards({ cards }: { cards: SectionCard[] }) {
  return (
    <div className="*:data-[slot=card]:bg-gradient-to-t *:data-[slot=card]:from-primary/5 *:data-[slot=card]:to-card *:data-[slot=card]:shadow-xs @container/main grid grid-cols-1 gap-4 px-0 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
      {cards.map(card => {
        const Trend = card.trend === 'down' ? ArrowDownRight : ArrowUpRight;
        return (
          <Card
            key={card.label}
            role={card.onClick ? 'button' : undefined}
            tabIndex={card.onClick ? 0 : undefined}
            onClick={card.onClick}
            onKeyDown={event => {
              if (!card.onClick) return;
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); card.onClick(); }
            }}
            className="@container/card focus-visible:ring-2 focus-visible:ring-ring data-[size=sm]:[--card-spacing:--spacing(4)]"
          >
            <CardHeader className="relative">
              <CardDescription>{card.label}</CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">{card.value}</CardTitle>
              {card.badge && (
                <CardAction>
                  <Badge variant="outline">
                    {card.trend !== 'flat' && <Trend />}
                    {card.badge}
                  </Badge>
                </CardAction>
              )}
            </CardHeader>
            <CardFooter className="flex-col items-start gap-1.5 text-sm">
              <div className="line-clamp-2 flex items-center gap-2 font-medium">
                {card.headline}
                {card.trend && card.trend !== 'flat' && <Trend className="size-4" />}
              </div>
              <div className="text-muted-foreground">{card.footnote}</div>
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}
