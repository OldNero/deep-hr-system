import {type Translator} from '../../i18n';
import { Clock3, Files, Users } from "lucide-react";

type ResourceEmptyStateProps = {
  Empty: any;
  collection: string;
  search: string;
  trainingOnly: boolean;
  isAdmin: boolean;
  openForm: (collection: string) => void;
  t: Translator;
};

export function ResourceEmptyState({
  Empty,
  collection,
  search,
  trainingOnly,
  isAdmin,
  openForm,
  t,
}: ResourceEmptyStateProps) {
  return (
    <Empty
      icon={
        collection === "employees"
          ? Users
          : collection === "attendance"
          ? Clock3
          : Files
      }
      title={
        search
          ? t('no-matching-results')
          : trainingOnly
          ? t('no-workers-in-training')
          : t('no-records-yet')
      }
      text={
        search
          ? t('try-another-search-or-update-your-filters')
          : trainingOnly
          ? t('open-the-employee-directory-edit-the-new-worker-and-set')
          : t('add-your-first-record-to-start-tracking-the-details-here')
      }
      action={
        isAdmin && !search && !trainingOnly
          ? () => openForm(collection)
          : undefined
      }
      actionText={t('add-a-record')}
    />
  );
}
