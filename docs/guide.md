# دليل الاستخدام / User guide

## البدء / Getting started

شغّل `Start-HR.cmd` وافتح الرابط المحلي. أنشئ حساب مدير النظام الأول بكلمة مرور طويلة. لا توجد كلمة مرور افتراضية. تنقل بين العربية والإنجليزية من أعلى الشاشة؛ تبقى الصفحة والبيانات المُدخلة محفوظة أثناء التبديل.

Start the application and enroll the first named administrator. Language switching preserves the current screen and form state. Company records are initially empty. Optional demonstration data is fictional and visibly marked; use a separate database for actual company work.

## الموظفون والحقول / Employees and custom fields

أضف الموظف برقمه الثابت والاسم العربي أو الإنجليزي. يمكن ربطه بفرع وقسم ووظيفة، وتسجيل الراتب والوثائق وفق الصلاحيات. الموظف ليس حساب دخول. تتطلب تغييرات الراتب أو التعيين تاريخ سريان، وتُحفظ النسخ السابقة في سجل الموظف.

Create employees independently of user accounts. Add bilingual custom fields using a stable lowercase key and a supported type; archived fields retain their historical values. Key/type changes are blocked. Salary/assignment changes require an effective date. Do not use an invented expiry for indefinite contracts.

## الحضور والإجازات / Attendance and leave

حدد وردية وتاريخ عمل واضحاً، خصوصاً للورديات الليلية. الساعة الناقصة استثناء للمراجعة. لا يؤدي التأخير إلى حسم تلقائي. التصحيح يتطلب سبباً ويحتفظ بالقيم السابقة.

Attendance uses explicit work dates and overnight/split-segment calculations. Create leave records, review and approve them. Annual approvals charge a separate ledger; cancellation reverses usage. Overlaps are blocked. Sick-leave bands are tracked from the first sick leave, not reset on1January. This release uses calendar-day counting; approved company accounting and historical opening balances require further review.

## السلف والحسميات وعجز الصندوق / Finance

الموافقة على السلفة تختلف عن الصرف؛ الصرف والسداد يتطلبان مراجع. لا يمكن سداد أكثر من الرصيد. محضر عجز الصندوق لا ينشئ مديونية ولا حسم راتب. يحتاج الاسترداد إلى أساس قانوني وإجراءات منفصلة.

Approve an advance, record its actual disbursement reference, then record partial direct repayments with unique references. Repeated references do not duplicate repayment. Deductions have separate review/approval/posting states. Payroll is a reconciliation worksheet with explicit source lines. Live financial posting is blocked until qualified deployment review. Payroll lines can record explicitly reviewed earnings due, additions, unpaid-time and sick-pay adjustments, employer costs, policy/rule and evidence references. All lines must be reviewed; source changes invalidate the review. These manual reviewed inputs do not constitute automatic statutory proration. No payment is transferred by this application.

## الاستيراد والنماذج / Imports and forms

استورد CSV بترميز UTF-8 أو XLSX. اختر الورقة وصف العناوين والتقويم، واربط الأعمدة ثم راجع الأخطاء والتغييرات قبل الاعتماد. تُحفظ الأرقام المبدوءة بصفر كنص؛ صيغ Excel لا تُنفذ. التاريخ الملتبس لا يُخمن.

Use the mapping preview before committing valid employee rows. The exact same source file cannot be committed twice. Blank cells preserve existing values unless explicit erase behavior is selected. Custom fields must exist before mapping to `custom.key`. Row errors can be downloaded. Saved mappings and reasoned rollback of unchanged unused batches are available. Rollback archives newly imported employees and restores untouched updates; later dependent records block rollback. Annual opening balances have a separate as-of-date workflow. Other historical opening-balance imports remain incomplete.

Create or edit a draft template and insert stable variables. Preview against an authorized employee/event; missing variables are shown. A company administrator must approve wording before issuance. Issued content and its source snapshot are frozen. HTML/PDF downloads require printing permission and any sensitive field grants. Signature lines are for manual execution and do not certify a digital signature.

## المستخدم للعرض / Viewers

يمكن للمستخدم الاطلاع فقط على السجلات والحقول والفروع المصرح بها. تُمنع الكتابة والاعتماد والاستيراد على الخادم. عرض البيانات لا يمنح صلاحية التصدير أو الطباعة.

Viewers can read granted modules/branches and preview permitted templates. Writes, approvals and imports are denied by the server. Salary, identity, bank, medical, attachments, export and print permissions are separate. Exported data follows the same field and branch restrictions. Accounts can be deactivated; the last usable administrator is protected.

## التنبيهات والحماية / Reminders and protection

تعمل تذكيرات انتهاء المستندات على الخادم مع إغلاق المتصفح. تعني قراءة التنبيه الاطلاع فقط، ولا تعني تجديد المستند. حدّث المستند عند التجديد؛ يُحفظ التاريخ وتُغلق التنبيهات القديمة. التنبيهات داخل النظام فقط حالياً.

Monitor the scheduler's last successful run and encrypted backup status. Acknowledgement is not renewal. Do not expose the local service to the internet before approved deployment controls are complete. To reset another user's password, generate a time-limited reset token and deliver it securely; no email delivery is simulated.
