/**
 * جدول المخالفات والجزاءات — منسوخ من ملف الشركة
 * "جدول المخالفات و العقوبات المحدث 2026.pdf" (الصفحات ٣٩–٤٢).
 *
 * طبقة النص في ملف PDF معكوسة وغير قابلة للقراءة آلياً، لذلك نُسخ الجدول من
 * صور الصفحات. راجع كل سطر قبل اعتماده: الجزاء النسبي هو نسبة من الأجر اليومي،
 * والجزاء بالأيام يعني خصم أجر أيام.
 *
 * الشكل: penalties = [أول مرة، ثاني مرة، ثالث مرة، رابع مرة]
 * وإذا كان الجزاء واحداً لكل المرات (خلية مدمجة في النموذج) يتكرر في الأربع.
 */
export const penaltySchedules = [
  {
    key: 'attendance',
    nameAr: 'أولاً: مخالفات تتعلق بمواعيد العمل',
    nameEn: 'Attendance and working hours',
    rows: [
      { no: 1, text: 'التأخر عن مواعيد الحضور للعمل لغاية (15) دقيقة دون إذن، أو عذر مقبول؛ إذا لم يترتب على ذلك تعطيل عمال آخرين.', penalties: ['إنذار كتابي', '5%', '10%', '20%'] },
      { no: 2, text: 'التأخر عن مواعيد الحضور للعمل لغاية (15) دقيقة دون إذن، أو عذر مقبول؛ إذا ترتب على ذلك تعطيل عمال آخرين.', penalties: ['إنذار كتابي', '15%', '25%', '50%'] },
      { no: 3, text: 'التأخر عن مواعيد الحضور للعمل أكثر من (15) دقيقة لغاية (30) دقيقة دون إذن، أو عذر مقبول؛ إذا لم يترتب على ذلك تعطيل عمال آخرين.', penalties: ['10%', '15%', '25%', '50%'] },
      { no: 4, text: 'التأخر عن مواعيد الحضور للعمل أكثر من (15) دقيقة لغاية (30) دقيقة دون إذن، أو عذر مقبول؛ إذا ترتب على ذلك تعطيل عمال آخرين.', penalties: ['25%', '50%', '75%', 'يوم'] },
      { no: 5, text: 'التأخر عن مواعيد الحضور للعمل أكثر من (30) دقيقة لغاية (60) دقيقة دون إذن، أو عذر مقبول؛ إذا لم يترتب على ذلك تعطيل عمال آخرين.', penalties: ['25%', '50%', '75%', 'يوم'] },
      { no: 6, text: 'التأخر عن مواعيد الحضور للعمل أكثر من (30) دقيقة لغاية (60) دقيقة دون إذن، أو عذر مقبول؛ إذا ترتب على ذلك تعطيل عمال آخرين.', penalties: ['30%', '50%', 'يوم', 'يومان'], note: 'بالإضافة إلى حسم أجر دقائق التأخر' },
      { no: 7, text: 'التأخر عن مواعيد الحضور للعمل لمدة تزيد على ساعة دون إذن، أو عذر مقبول؛ سواءً ترتب، أو لم يترتب على ذلك تعطيل عمال آخرين.', penalties: ['إنذار كتابي', 'يوم', 'يومان', 'ثلاثة أيام'], note: 'بالإضافة إلى حسم أجر ساعات التأخر' },
      { no: 8, text: 'ترك العمل، أو الانصراف قبل الميعاد دون إذن، أو عذر مقبول بما لا يتجاوز (15) دقيقة.', penalties: ['إنذار كتابي', '10%', '25%', 'يوم'], note: 'بالإضافة إلى حسم أجر مدة ترك العمل' },
      { no: 9, text: 'ترك العمل، أو الانصراف قبل الميعاد دون إذن، أو عذر مقبول بما يتجاوز (15) دقيقة.', penalties: ['10%', '25%', '50%', 'يوم'], note: 'بالإضافة إلى حسم أجر مدة ترك العمل' },
      { no: 10, text: 'البقاء في أماكن العمل، أو العودة إليها بعد انتهاء مواعيد العمل دون إذن مسبق.', penalties: ['إنذار كتابي', '10%', '25%', 'يوم'] },
      { no: 11, text: 'الغياب دون إذن كتابي، أو عذر مقبول لمدة يوم، خلال السنة العقدية الواحدة.', penalties: ['50%', 'يوم', 'يومان', 'ثلاثة أيام'] },
      { no: 12, text: 'الغياب المتصل دون إذن كتابي، أو عذر مقبول من يومين إلى ستة أيام، خلال السنة العقدية الواحدة.', penalties: ['يومان', 'ثلاثة أيام', 'أربعة أيام', 'تأجيل الترقية، أو الحرمان من العلاوة لمرة واحدة'], note: 'بالإضافة إلى حسم أجر مدة الغياب' },
      { no: 13, text: 'الغياب المتصل دون إذن كتابي، أو عذر مقبول من سبعة أيام إلى عشرة أيام، خلال السنة العقدية الواحدة.', penalties: ['أربعة أيام', 'خمسة أيام', 'تأجيل الترقية، أو الحرمان من العلاوة لمرة واحدة', 'الفصل من العمل مع المكافأة: إذا لم يتجاوز مجموع الغياب (30) يوم'], note: 'بالإضافة إلى حسم أجر مدة الغياب' },
      { no: 14, text: 'الغياب المتصل دون إذن كتابي، أو عذر مقبول من أحد عشر يوماً إلى أربعة عشر يوماً، خلال السنة العقدية الواحدة.', penalties: ['خمسة أيام', 'تأجيل الترقية، أو الحرمان من العلاوة لمرة واحدة، مع توجيه إنذار بالفصل طبقاً للمادة (الثمانون) من نظام العمل', 'الفصل طبقاً للمادة (الثمانون) من نظام العمل', '——'], note: 'بالإضافة إلى حسم أجر مدة الغياب' },
      { no: 15, text: 'الانقطاع عن العمل دون سبب مشروع مدة تزيد على خمسة عشر يوماً متصلة، خلال السنة العقدية الواحدة.', penalties: ['الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرة أيام، في نطاق حكم المادة (الثمانون) من النظام.', 'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرة أيام، في نطاق حكم المادة (الثمانون) من النظام.', 'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرة أيام، في نطاق حكم المادة (الثمانون) من النظام.', 'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرة أيام، في نطاق حكم المادة (الثمانون) من النظام.'] },
      { no: 16, text: 'الغياب المتقطع دون سبب مشروع مدة تزيد في مجموعها على ثلاثين يوماً خلال السنة العقدية الواحدة.', penalties: ['الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرين يوماً، في نطاق حكم المادة (الثمانون) من النظام.', 'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرين يوماً، في نطاق حكم المادة (الثمانون) من النظام.', 'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرين يوماً، في نطاق حكم المادة (الثمانون) من النظام.', 'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرين يوماً، في نطاق حكم المادة (الثمانون) من النظام.'] },
    ],
  },
  {
    key: 'organisation',
    nameAr: 'ثانياً: مخالفات تتعلق بتنظيم العمل',
    nameEn: 'Work organisation',
    rows: [
      { no: 1, text: 'التواجد دون مبرر في غير مكان العمل المخصص للعامل أثناء وقت الدوام.', penalties: ['10%', '25%', '50%', 'يوم'] },
      { no: 2, text: 'استقبال زائرين في غير أمور عمل المنشأة في أماكن العمل دون إذن من الإدارة.', penalties: ['إنذار كتابي', '10%', '15%', '25%'] },
      { no: 3, text: 'استعمال الآلات، و المعدات، وأدوات المنشأة لأغراض خاصة، دون إذن.', penalties: ['إنذار كتابي', '10%', '25%', '50%'] },
      { no: 4, text: 'تدخل العامل، دون وجه حق في أي عمل ليس في اختصاصه، أو لم يعهد به إليه.', penalties: ['50%', 'يوم', 'يومان', 'ثلاثة أيام'] },
      { no: 5, text: 'الخروج، أو الدخول من غير المكان المخصص لذلك.', penalties: ['إنذار كتابي', '10%', '15%', '25%'] },
      { no: 6, text: 'الإهمال في تنظيف الآلات، وصيانتها، أو عدم العناية بها، أو عدم التبليغ عن ما بها من خلل.', penalties: ['50%', 'يوم', 'يومان', 'ثلاثة أيام'] },
      { no: 7, text: 'عدم وضع ادوات الإصلاح، و الصيانة، و اللوازم الأخرى في الأماكن المخصصة لها، بعد الانتهاء من العمل.', penalties: ['إنذار كتابي', '10%', '25%', '50%'] },
      { no: 8, text: 'تمزيق، أو إتلاف إعلانات، أو بلاغات إدارة المنشأة.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 9, text: 'الإهمال في العهد التي بحوزته، مثال: (سيارات، آلات، أجهزة، معدات، ادوات، ......الخ).', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 10, text: 'الأكل في مكان العمل، أو غير المكان المعد له، أو في غير أوقات الراحة.', penalties: ['إنذار كتابي', '10%', '15%', '25%'] },
      { no: 11, text: 'النوم أثناء العمل.', penalties: ['إنذار كتابي', '10%', '25%', '50%'] },
      { no: 12, text: 'النوم في الحالات التي تستدعي يقظة مستمرة.', penalties: ['50%', 'يوم', 'يومان', 'ثلاثة أيام'] },
      { no: 13, text: 'التسكع، أو وجود العامل في غير مكان عمله، أثناء ساعات العمل.', penalties: ['10%', '25%', '50%', 'يوم'] },
      { no: 14, text: 'التلاعب في إثبات الحضور، والانصراف.', penalties: ['يوم', 'يومان', 'تأجيل الترقية، أو الحرمان من العلاوة لمرة واحدة', 'فصل مع المكافأة'] },
      { no: 15, text: 'عدم إطاعة الأوامر العادية الخاصة بالعمل، أو عدم تنفيذ التعليمات الخاصة بالعمل، و المعلقة في مكان ظاهر.', penalties: ['25%', '50%', 'يوم', 'يومان'] },
      { no: 16, text: 'التحريض على مخالفة الأوامر، والتعليمات الخطية الخاصة بالعمل.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 17, text: 'التدخين في الأماكن المحظورة، والمعلن عنها للمحافظة على سلامة العمال، والمنشأة.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 18, text: 'الإهمال، أو التهاون في العمل الذي قد ينشأ عنه ضرر في صحة العمال، أو سلامتهم، أو في المواد، أو الأدوات، والأجهزة.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
    ],
  },
  {
    key: 'conduct',
    nameAr: 'ثالثاً: مخالفات تتعلق بسلوك العامل',
    nameEn: 'Employee conduct',
    rows: [
      { no: 1, text: 'التشاجر مع الزملاء، أو مع الغير، أو إحداث مشاغبات في مكان العمل.', penalties: ['يوم', 'يومان', 'ثلاثة أيام', 'خمسة أيام'] },
      { no: 2, text: 'التمارض، أو ادعاء العامل كذبًا أنه أصيب أثناء العمل، أو بسببه.', penalties: ['يوم', 'يومان', 'ثلاثة أيام', 'خمسة أيام'] },
      { no: 3, text: 'الامتناع عن إجراء الكشف الطبي عند طلب طبيب المنشأة، أو رفض اتباع التعليمات الطبية أثناء العلاج.', penalties: ['يوم', 'يومان', 'ثلاثة أيام', 'خمسة أيام'] },
      { no: 4, text: 'مخالفة التعليمات الصحية المعلقة بأماكن العمل.', penalties: ['50%', 'يوم', 'يومان', 'خمسة أيام'] },
      { no: 5, text: 'الكتابة على جدران المنشأة، أو لصق إعلانات عليها.', penalties: ['إنذار كتابي', '10%', '25%', '50%'] },
      { no: 6, text: 'رفض التفتيش الإداري عند الانصراف.', penalties: ['25%', '50%', 'يوم', 'يومان'] },
      { no: 7, text: 'عدم تسليم النقود المحصلة لحساب المنشأة في المواعيد المحددة دون تبرير مقبول.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 8, text: 'الامتناع عن ارتداء الملابس، والأجهزة المقررة للوقاية والسلامة.', penalties: ['إنذار كتابي', 'يوم', 'يومان', 'خمسة أيام'] },
      { no: 9, text: 'تعمد الخلوة مع الجنس الآخر في أماكن العمل.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 10, text: 'الإيحاء للآخرين بما يخدش الحياء قولاً، أو فعلاً.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 11, text: 'الاعتداء على زملاء العمل بالقول، أو الإشارة، أو باستعمال وسائل الاتصال الإلكترونية بالشتم، أو التحقير.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 12, text: 'الاعتداء بالإيذاء الجسدي على زملاء العمل، أو على غيرهم بطريقة إيابية.', penalties: ['فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)', 'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)', 'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)', 'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)'] },
      { no: 13, text: 'الاعتداء الجسدي، أو القولي، أو بأي وسيلة من وسائل الاتصال الإلكترونية على صاحب العمل، أو المدير المسئول، أو أحد الرؤساء أثناء العمل، أو بسببه.', penalties: ['فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)', 'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)', 'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)', 'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)'] },
      { no: 14, text: 'تقديم بلاغ، أو شكوى كيدية.', penalties: ['ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة', '——'] },
      { no: 15, text: 'عدم الامتثال لطلب لجنة التحقيق بالحضور.', penalties: ['يومان', 'ثلاثة أيام', 'خمسة أيام', 'فصل مع المكافأة'] },
      { no: 16, text: 'عدم التقيد بالزي الرسمي المعتمد بالمنشأة.', penalties: ['يوم', 'يومان', 'ثلاثة أيام', 'خمسة أيام'] },
    ],
  },
];

export const repetitionLabels = ['أول مرة', 'ثاني مرة', 'ثالث مرة', 'رابع مرة'];

/** الجزاء المحدد لمخالفة معينة عند تكرار معين (1..4). */
export function penaltyFor(sectionKey, violationNo, repetition) {
  const section = penaltySchedules.find(item => item.key === sectionKey);
  if (!section) return null;
  const row = section.rows.find(item => item.no === Number(violationNo));
  if (!row) return null;
  const index = Math.min(Math.max(Number(repetition), 1), 4) - 1;
  return { row, section, repetitionLabel: repetitionLabels[index], penalty: row.penalties[index], note: row.note || '' };
}

// A relative penalty is a share of one day's wage and a day penalty is whole
// days of wage, so every amount on the violation form is computed from the
// employee's basic salary instead of being typed. The day is a fixed 30th of the
// month, the same divisor payroll uses for a daily wage.
const DAYS_BY_NAME = { 'يوم': 1, 'يومان': 2, 'ثلاثة أيام': 3, 'أربعة أيام': 4, 'خمسة أيام': 5 };
// Absence rows already cost the unpaid day itself in addition to the schedule penalty.
// The form has no date range, so the row's minimum period is used.
const ABSENCE_DAYS_BY_SECTION = { attendance: { 11: 1, 12: 2, 13: 7, 14: 11, 15: 16 } };

export function dailyWageHalala(employee) {
  const basic = Number(employee?.basicSalaryHalala) || 0;
  return Math.round(basic / 30);
}

/** The deduction a single penalty cell costs, in halalas (0 for warnings and terminations). */
export function penaltyAmountHalala(value, dailyWage) {
  const text = String(value ?? '').trim();
  const percent = text.match(/^(\d{1,3})\s*%$/);
  if (percent) return Math.round((dailyWage * Number(percent[1])) / 100);
  const days = DAYS_BY_NAME[text];
  return days ? dailyWage * days : 0;
}

/** The full violation deduction: the unpaid absence day(s) plus the schedule penalty. */
export function violationAmountHalala(value, dailyWage, absenceDays = 0) {
  const penaltyHalala = penaltyAmountHalala(value, dailyWage);
  const absenceHalala = Math.max(0, Number(absenceDays) || 0) * dailyWage;
  return { penaltyHalala, absenceHalala, amountHalala: penaltyHalala + absenceHalala };
}

/** "10% — 16.67 ر.س." for a monetary penalty, the wording alone otherwise. */
export function penaltyWithAmount(value, dailyWage, lang = 'ar') {
  const text = String(value ?? '').trim();
  const amount = penaltyAmountHalala(text, dailyWage);
  if (!amount) return text;
  const money = (amount / 100).toFixed(2);
  // Figure and currency stay glued, and the separator is a dash rather than
  // brackets because brackets mirror badly inside a right-to-left table cell.
  return `${text} — ${money}\u00A0${lang === 'en' ? 'SAR' : 'ر.س.'}`;
}

/**
 * What the «الجزاء المعتمد» cell states, in words: a percentage or a day count
 * says it is a wage deduction, a warning or a termination keeps its own wording.
 * The amount itself stays on the record.
 */
export function approvedPenaltyText(value, lang = 'ar') {
  const text = String(value ?? '').trim();
  const dayPenalty = /^\d{1,3}\s*%$/.test(text) || Boolean(DAYS_BY_NAME[text]);
  if (!dayPenalty) return text;
  if (lang === 'en') return `Wage deduction ${text}`;
  // The cell's paragraph runs left to right, so two separate Arabic runs would
  // print in reverse («يومان خصم أجر»). An RTL embedding keeps the phrase one
  // right-to-left unit whatever the paragraph direction is, and the marks keep a
  // percentage glued after its digits («15%», not «%15»). Word renders bidi
  // isolates (U+2066) as visible boxes, so LRM/U+202B are used instead.
  return `\u202Bخصم أجر \u200E${text}\u200E\u202C`;
}

/**
 * Fills the violation form from the schedule row the user picked. The printed
 * penalties keep the schedule's own wording: money is a record-side calculation
 * and never appears on the paper the employee signs.
 */
export function violationFill({ employee, violationRow, violationRepeat, lang = 'ar' }) {
  const [section, rawNo] = String(violationRow || '').split(':');
  const result = penaltyFor(section, Number(rawNo), violationRepeat);
  if (!result) return null;
  const dailyWage = dailyWageHalala(employee);
  const absenceDays = ABSENCE_DAYS_BY_SECTION[result.section.key]?.[result.row.no] || 0;
  const { penaltyHalala, absenceHalala, amountHalala } = violationAmountHalala(result.penalty, dailyWage, absenceDays);
  return {
    dailyWageHalala: dailyWage,
    absenceDays,
    penaltyHalala,
    absenceHalala,
    amountHalala,
    amountText: amountHalala ? (amountHalala / 100).toFixed(2) : '',
    repetitionLabel: result.repetitionLabel,
    approvedText: approvedPenaltyText(result.penalty, lang),
    penalties: [...result.row.penalties],
  };
}

/** الجزاء بالعربية والإنجليزية، كما يُطبع في النموذج. */
export const penaltyEnglish = {
  'إنذار كتابي': 'Written warning',
  'يوم': 'One day',
  'يومان': 'Two days',
  'ثلاثة أيام': 'Three days',
  'أربعة أيام': 'Four days',
  'خمسة أيام': 'Five days',
  'فصل مع المكافأة': 'Termination with the end-of-service award',
  '——': '——',
  'تأجيل الترقية، أو الحرمان من العلاوة لمرة واحدة': 'Postponement of promotion, or loss of the increment once',
  'الفصل من العمل مع المكافأة: إذا لم يتجاوز مجموع الغياب (30) يوم': 'Termination with the award, where total absence does not exceed 30 days',
  'تأجيل الترقية، أو الحرمان من العلاوة لمرة واحدة، مع توجيه إنذار بالفصل طبقاً للمادة (الثمانون) من نظام العمل': 'Postponement of promotion or loss of the increment once, with a written warning of termination under Article 80',
  'الفصل طبقاً للمادة (الثمانون) من نظام العمل': 'Termination under Article 80 of the Labour Law',
  'فصل بدون مكافأة، أو إشعار، أو تعويض بموجب المادة (الثمانون)': 'Termination without award, notice or compensation under Article 80',
  'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرة أيام، في نطاق حكم المادة (الثمانون) من النظام.': 'Termination without award or compensation, preceded by a written warning after ten days of absence, under Article 80',
  'الفصل دون مكافأة، أو تعويض، على أن يسبقه إنذار كتابي بعد الغياب مدة عشرين يوماً، في نطاق حكم المادة (الثمانون) من النظام.': 'Termination without award or compensation, preceded by a written warning after twenty days of absence, under Article 80',
  'بالإضافة إلى حسم أجر دقائق التأخر': 'In addition to deducting the wage for the late minutes',
  'بالإضافة إلى حسم أجر ساعات التأخر': 'In addition to deducting the wage for the late hours',
  'بالإضافة إلى حسم أجر مدة ترك العمل': 'In addition to deducting the wage for the time away from work',
  'بالإضافة إلى حسم أجر مدة الغياب': 'In addition to deducting the wage for the absence period',
};

/** يعيد النص بالعربية والإنجليزية معاً؛ والنسب تبقى كما هي. */
export function penaltyInBothLanguages(value) {
  const text = String(value ?? '').trim();
  const english = penaltyEnglish[text];
  // العربية أعلى والإنجليزية أسفلها: سطر جديد يُطبع كفاصل داخل الخلية.
  return english ? `${text}\n${english}` : text;
}
