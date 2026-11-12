export interface PenaltyRow {
  no: number;
  text: string;
  penalties: [string, string, string, string];
  note?: string;
}

export interface PenaltySection {
  key: string;
  nameAr: string;
  nameEn: string;
  rows: PenaltyRow[];
}

export declare const penaltySchedules: PenaltySection[];
export declare const repetitionLabels: string[];

export declare function penaltyFor(
  sectionKey: string,
  violationNo: number | string,
  repetition: number | string,
): {
  row: PenaltyRow;
  section: PenaltySection;
  repetitionLabel: string;
  penalty: string;
  note: string;
} | null;

export declare const penaltyEnglish: Record<string, string>;

/** Arabic and English wording of a penalty, as printed on the form. */
export declare function penaltyInBothLanguages(value: string): string;
