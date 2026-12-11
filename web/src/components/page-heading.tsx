import {type Translator} from '../i18n';
import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type PageHeadingProps = {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: () => void;
  actionLabel?: React.ReactNode;
  extra?: React.ReactNode;
  heading?: React.ReactNode;
  isAdmin: boolean;
  t: Translator;
};

export function PageHeading({
  title,
  description,
  action,
  actionLabel,
  extra,
  heading,
  isAdmin,
  t,
}: PageHeadingProps) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[28px]">
          {title || heading}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {extra}
        {action && isAdmin && (
          <Button size="sm" onClick={action}>
            <Plus className="size-4" />
            {actionLabel || t('add-record')}
          </Button>
        )}
      </div>
    </div>
  );
}
