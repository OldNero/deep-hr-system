import JSZip from 'jszip';

const XML_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const HTML_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeXml = value => String(value ?? '').replace(/[&<>"']/g, character => XML_ESCAPE[character]);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => HTML_ESCAPE[character]);

export function inspectionAnswerLabel(value, lang = 'ar') {
  const labels = lang === 'en'
    ? { yes: 'Yes', no: 'No', na: 'Not applicable' }
    : { yes: 'نعم', no: 'لا', na: 'غير منطبق' };
  return labels[value] || (lang === 'en' ? 'Not answered' : 'لم يتم الإجابة');
}

export function inspectionReportModel(visit, actions, definition, lang = 'ar') {
  const answers = visit.answers || {};
  return {
    title: definition.title,
    lang,
    visit: {
      id: visit.id,
      branchName: visit.branchNameAr || visit.branchNameEn || visit.branchName || '',
      inspectorName: visit.inspectorName || '',
      inspectorEmail: visit.inspectorEmail || '',
      branchManagerName: visit.branchManagerName || '',
      inspectionDate: visit.inspectionDate || '',
      inspectionTime: visit.inspectionTime || '',
      inspectedAt: visit.inspectedAt || visit.createdAt || '',
    },
    summary: visit.summary || {},
    sections: (definition.sections || []).map(section => ({
      id: section.id,
      title: section.title,
      items: (section.items || []).map(item => ({
        ...item,
        answer: answers[item.id] ?? '',
        answerLabel: item.type === 'yes_no' ? inspectionAnswerLabel(answers[item.id], lang) : '',
      })),
    })),
    actions: (actions || []).map(action => ({
      id: action.id,
      question: action.questionText || action.question || '',
      section: action.sectionTitle || action.section || '',
      ownerName: action.ownerName || '',
      dueDate: action.dueDate || '',
      status: action.status || 'open',
      notes: action.notes || '',
      resolutionNotes: action.resolutionNotes || '',
    })),
  };
}

function summaryRows(summary = {}) {
  return [
    ['إجمالي البنود المطابقة', summary.compliant ?? 0],
    ['إجمالي البنود غير المطابقة', summary.nonCompliant ?? 0],
    ['عدد البنود الإيجابية (1)', summary.positive ?? summary.compliant ?? 0],
    ['عدد البنود السلبية (0)', summary.negative ?? summary.nonCompliant ?? 0],
    ['عدد البنود التي تم تقييمها', summary.evaluated ?? 0],
    ['عدد البنود غير المنطبقة', summary.na ?? 0],
    ['عدد البنود غير المجاب عنها', summary.unanswered ?? 0],
    ['نسبة الامتثال العامة للفرع (%)', summary.complianceRate ?? 0],
  ];
}

function itemLine(item, lang) {
  if (item.type === 'yes_no') return `${item.text} | ${lang === 'en' ? 'Answer' : 'الإجابة'}: ${item.answerLabel}`;
  return `${item.text} | ${item.answer || '—'}`;
}

export function renderInspectionHtml(model, company = {}) {
  const { visit, summary, sections, actions, lang } = model;
  const companyName = lang === 'en' ? company.nameEn || company.nameAr || '' : company.nameAr || company.nameEn || '';
  const sectionHtml = sections.map(section => `
    <section class="inspection-section">
      <h2>${escapeHtml(section.title)}</h2>
      ${section.items.map(item => `<p class="inspection-item ${item.type === 'yes_no' && item.answer === 'no' ? 'failed' : ''}">${escapeHtml(itemLine(item, lang))}</p>`).join('')}
    </section>`).join('');
  const actionHtml = actions.length ? `<ul class="action-list">${actions.map(action => `<li><strong>${escapeHtml(action.id)}</strong> — ${escapeHtml(action.question)}<br><span>المسؤول: ${escapeHtml(action.ownerName)} · الاستحقاق: ${escapeHtml(action.dueDate)} · الحالة: ${escapeHtml(action.status)}</span>${action.resolutionNotes ? `<br><span>التحقق: ${escapeHtml(action.resolutionNotes)}</span>` : ''}</li>`).join('')}</ul>` : '<p>لا توجد بنود غير مطابقة.</p>';
  return `<!doctype html><html lang="${lang === 'en' ? 'en' : 'ar'}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><title>${escapeHtml(model.title)} — ${escapeHtml(visit.id)}</title><style>
    @page{size:A4;margin:16mm}body{font-family:Arial,'Noto Sans Arabic',sans-serif;color:#171717;font-size:12px;line-height:1.75}h1{text-align:center;font-size:22px;margin:0 0 8px}h2{font-size:16px;margin:22px 0 8px;border-bottom:1px solid #bbb;padding-bottom:4px}.company{text-align:center;color:#555;margin-bottom:18px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:5px 20px;margin:14px 0}.meta div{border-bottom:1px solid #ddd;padding:3px}.summary{border:1px solid #bbb;padding:10px;margin:14px 0}.summary div{display:inline-block;margin:3px 14px 3px 0}.inspection-section{break-inside:auto}.inspection-item{margin:4px 0;overflow-wrap:anywhere}.inspection-item.failed{font-weight:bold;color:#a31515}.action-list{padding-inline-start:20px}.action-list li{margin:8px 0;break-inside:avoid}footer{margin-top:24px;border-top:1px solid #bbb;padding-top:8px;color:#666;font-size:10px}
  </style></head><body><h1>${escapeHtml(model.title)}</h1><div class="company">${escapeHtml(companyName)}</div><div class="meta"><div>رقم الزيارة: <bdi>${escapeHtml(visit.id)}</bdi></div><div>الفرع: ${escapeHtml(visit.branchName)}</div><div>المفتش / المشرف: ${escapeHtml(visit.inspectorName)}</div><div>بريد المفتش: ${escapeHtml(visit.inspectorEmail)}</div><div>مسؤول الفرع: ${escapeHtml(visit.branchManagerName)}</div><div>التاريخ: ${escapeHtml(visit.inspectionDate)} ${escapeHtml(visit.inspectionTime)}</div></div><div class="summary"><h2>ملخص الامتثال</h2>${summaryRows(summary).map(([label, value]) => `<div>${escapeHtml(label)}: <b>${escapeHtml(value)}</b></div>`).join('')}</div>${sectionHtml}<section><h2>إجراءات تصحيحية</h2>${actionHtml}</section><footer>تقرير صادر من نظام ديب للموارد البشرية · Deep HR System</footer></body></html>`;
}

function docxParagraph(text, bold = false, heading = false) {
  const lines = String(text ?? '').split(/\r?\n/);
  const runs = lines.map((line, index) => `${index ? '<w:br/>' : ''}<w:r><w:rPr>${bold || heading ? '<w:b/><w:bCs/>' : ''}<w:rtl/><w:sz w:val="${heading ? '32' : bold ? '26' : '22'}"/><w:szCs w:val="${heading ? '32' : bold ? '26' : '22'}"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`).join('');
  return `<w:p><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:after="100"/></w:pPr>${runs}</w:p>`;
}

function docxDocument(model) {
  const { visit, summary, sections, actions, lang } = model;
  const paragraphs = [
    docxParagraph(model.title, true, true),
    docxParagraph(`رقم الزيارة: ${visit.id}`),
    docxParagraph(`الفرع: ${visit.branchName}`),
    docxParagraph(`اسم المفتش / المشرف: ${visit.inspectorName}`),
    docxParagraph(`بريد المفتش: ${visit.inspectorEmail || '—'}`),
    docxParagraph(`اسم مدير / مسؤول الفرع: ${visit.branchManagerName}`),
    docxParagraph(`تاريخ التفتيش: ${visit.inspectionDate} — وقت التفتيش: ${visit.inspectionTime || '—'}`),
    docxParagraph('ملخص الامتثال', true, true),
    ...summaryRows(summary).map(([label, value]) => docxParagraph(`${label}: ${value}`)),
  ];
  for (const section of sections) {
    paragraphs.push(docxParagraph(section.title, true, true));
    for (const item of section.items) paragraphs.push(docxParagraph(itemLine(item, lang)));
  }
  paragraphs.push(docxParagraph('إجراءات تصحيحية', true, true));
  if (!actions.length) paragraphs.push(docxParagraph('لا توجد بنود غير مطابقة.'));
  for (const action of actions) paragraphs.push(docxParagraph(`${action.id} | ${action.question} | المسؤول: ${action.ownerName} | تاريخ الاستحقاق: ${action.dueDate} | الحالة: ${action.status}`));
  paragraphs.push(docxParagraph('تقرير صادر من نظام ديب للموارد البشرية · Deep HR System'));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

/** Build a real DOCX package without depending on an external Word template. */
export async function buildInspectionDocx(model) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/document.xml', docxDocument(model));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function inspectionReportName(visit, extension) {
  return `branch-inspection-${String(visit.id).replace(/[^a-zA-Z0-9_-]/g, '')}.${extension}`;
}

export function renderHandoverHtml({ branchName, lastVisit, actions }, company = {}, lang = 'ar') {
  const companyName = lang === 'en' ? company.nameEn || company.nameAr || '' : company.nameAr || company.nameEn || '';
  const rows = actions.map(action => `<li><strong>${escapeHtml(action.questionText || action.question || '')}</strong><br><span>المسؤول: ${escapeHtml(action.ownerName)} · الاستحقاق: ${escapeHtml(action.dueDate)} · الحالة: ${escapeHtml(action.status)}</span>${action.resolutionNotes ? `<br><span>${escapeHtml(action.resolutionNotes)}</span>` : ''}</li>`).join('');
  return `<!doctype html><html lang="${lang === 'en' ? 'en' : 'ar'}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><title>متابعة إجراءات التصحيح — ${escapeHtml(branchName)}</title><style>body{font-family:Arial,'Noto Sans Arabic',sans-serif;line-height:1.8;color:#171717}h1{text-align:center}h2{font-size:17px}li{margin:12px 0}.meta{color:#555}</style></head><body><h1>متابعة إجراءات التصحيح</h1><div class="meta">${escapeHtml(companyName)} — ${escapeHtml(branchName)}</div><p>آخر زيارة: ${lastVisit ? `${escapeHtml(lastVisit.inspectionDate)} · ${escapeHtml(lastVisit.inspectorName)}` : 'لا توجد زيارات سابقة'}</p><p>عدد الإجراءات غير المغلقة: ${actions.length}</p><ul>${rows || '<li>لا توجد إجراءات غير مغلقة.</li>'}</ul><p>تم إرسال هذه المتابعة من نظام ديب للموارد البشرية.</p></body></html>`;
}
