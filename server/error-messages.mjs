// Server messages were written in English while the interface runs in Arabic or
// English. The response serializer runs every message through `localizeError`
// so an Arabic client never receives English-only text.
//
// Three sources are covered, in order:
// 1. messages that are already bilingual in the source (`Arabic / English` or
//    `English / Arabic`) keep the Arabic side;
// 2. fixed English messages resolve through the Arabic catalog beside this file;
// 3. the few messages that interpolate runtime values resolve through rules whose
//    captured groups are re-inserted into the Arabic text.
//
// An unknown message falls back to English, so a new message can never crash a
// response; `test/error-messages.test.mjs` fails instead when one is added
// without Arabic copy.
import AR from './error-messages.ar.json' with { type: 'json' };

const ARABIC = /[\u0600-\u06FF]/;

const RULES = [
  [/^Unknown template input: (.+)$/, (m) => `حقل نموذج غير معروف: ${m[1]}`],
  [/^(.+): Boolean required$/, (m) => `${m[1]}: يلزم نعم أو لا`],
  [/^(.+): Too long$/, (m) => `${m[1]}: طويل جداً`],
  [/^(.+) must be stated on the form and be greater than zero$/, (m) => `يجب ذكر ${m[1]} في النموذج وأن يكون أكبر من صفر`],
  [/^(.+) must be nonnegative integer halalas$/, (m) => `${m[1]} يجب أن يكون هللات صحيحة غير سالبة`],
  [/^Deduction limit exceeded: (.+)$/, (m) => `تم تجاوز حد الخصم: ${m[1]}`],
  [/^Missing variables: (.+)$/, (m) => `متغيرات مفقودة: ${m[1]}`],
  [/^The Word file has placeholders the system cannot fill: (.+)\. Retype each one in a single cell, in one go, then upload it again\.$/, (m) => `ملف Word يحتوي عناصر نائبة لا يستطيع النظام تعبئتها: ${m[1]}. أعد كتابة كل منها في خلية واحدة دفعة واحدة ثم ارفعه مجدداً.`],
  [/^Invalid settlement data: (.+)$/, (m) => `بيانات تسوية غير صالحة: ${m[1]}`],
  [/^Request exceeds (.+) MB$/, (m) => `يتجاوز الطلب ${m[1]} م.ب`],
  [/^PDF printing is not available on this server\. Word conversion failed \((.+)\) and the Chromium fallback failed \((.+)\)\. Install LibreOffice \(libreoffice-writer\) or set PDF_BROWSER_PATH\.$/, (m) => `طباعة PDF غير متاحة على هذا الخادم. فشل تحويل Word (${m[1]}) وفشل البديل عبر Chromium (${m[2]}). ثبّت LibreOffice (libreoffice-writer) أو اضبط PDF_BROWSER_PATH.`],
  [/^Cannot permanently delete «(.+)» \((.+)\): still referenced by (.+)\. Resolve those first\.$/, (m) => `لا يمكن الحذف النهائي «${m[1]}» (${m[2]}): ما زالت تشير إليه سجلات: ${m[3]}. احسمها أولاً.`],
  [/^Device (.+):(.+) did not answer within (.+) ms$/, (m) => `لم يستجب الجهاز ${m[1]}:${m[2]} خلال ${m[3]} مللي ثانية`],
];

const ZOD_AR = {
  invalid_type: 'قيمة غير صالحة',
  too_small: 'القيمة أقل من الحد المسموح',
  too_big: 'القيمة أكبر من الحد المسموح',
  invalid_format: 'تنسيق غير صالح',
  not_multiple_of: 'القيمة ليست من مضاعفات المسموح',
  unrecognized_keys: 'حقول غير معروفة',
  invalid_union: 'قيمة غير مطابقة للخيارات',
  invalid_key: 'مفتاح غير صالح',
  invalid_element: 'عنصر غير صالح',
  invalid_value: 'قيمة غير صالحة',
  custom: 'قيمة غير صالحة',
};

export const isArabicMessage = (message) => ARABIC.test(String(message || ''));

/** Arabic text for a message when the client asked for Arabic, else the message. */
export function localizeError(message, lang = 'en') {
  const text = String(message ?? '');
  if (lang !== 'ar' || !text) return text;
  if (isArabicMessage(text)) {
    if (!text.includes(' / ')) return text;
    const parts = text.split(' / ').filter((part) => ARABIC.test(part));
    if (parts.length) return parts.join(' / ');
  }
  if (AR[text]) return AR[text];
  for (const [pattern, build] of RULES) {
    const match = text.match(pattern);
    if (match) return build(match);
  }
  return text;
}

/** True when the message would be shown in Arabic to an Arabic client. */
export function isLocalized(message) {
  const text = String(message ?? '');
  if (!text) return true;
  if (isArabicMessage(text)) return true;
  if (AR[text]) return true;
  return RULES.some(([pattern]) => pattern.test(text));
}

/** Arabic text for one zod issue, keeping the field path as-is. */
export function zodIssueText(issue, lang = 'en') {
  const path = issue?.path?.join('.') || '';
  if (lang !== 'ar') return path ? `${path}: ${issue?.message}` : String(issue?.message ?? '');
  const arabic = ZOD_AR[issue?.code] || localizeError(issue?.message, 'ar');
  return path ? `${path}: ${arabic}` : arabic;
}

export { AR as ERROR_ARABIC };
