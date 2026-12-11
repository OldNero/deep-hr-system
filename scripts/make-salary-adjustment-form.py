"""Brews the owner's salary-adjustment notice into the fillable site form.

The owner's file (نموذج تعديل راتب.docx) already carries most of the employee
tokens; the salary tables still hold Word "click or tap here" content controls.
This script strips those controls, stamps the auto-fill tokens, merges the runs
Word split them across, and rewrites the two tokens that changed name.
"""
import re
import subprocess
import zipfile

from docx import Document
from docx.oxml.ns import qn

SOURCE = r'H:\Documents\AbuMahal-HR\Forms\Forms\نموذج تعديل راتب.docx'
TARGET = 'forms/word/salary-adjustment.docx'
NORMALIZER = 'scripts/normalize-docx-placeholders.mjs'

EXPECTED = {
    '{{employee_name}}', '{{identity_number}}', '{{job_title}}', '{{department}}',
    '{{effective_date}}',
    '{{basic_salary}}', '{{housing_allowance}}', '{{transport_allowance}}', '{{total_salary}}',
    '{{new_basic_salary}}', '{{new_housing_allowance}}', '{{new_transport_allowance}}', '{{new_total_salary}}',
}


def clear_paragraph(paragraph):
    for child in list(paragraph._element):
        if child.tag != qn('w:pPr'):
            paragraph._element.remove(child)


def stamp(cell, token):
    """Removes any content control in the cell and writes the token as one run."""
    tc = cell._tc
    for sdt in tc.findall('.//' + qn('w:sdt')):
        parent = sdt.getparent()
        if parent is not None:
            parent.remove(sdt)
    paragraphs = list(cell.paragraphs)
    if paragraphs:
        for extra in paragraphs[1:]:
            extra._element.getparent().remove(extra._element)
        paragraph = paragraphs[0]
    else:
        paragraph = cell.add_paragraph()
    clear_paragraph(paragraph)
    paragraph.add_run(token)


def rewrite_zip(path, replacements):
    with zipfile.ZipFile(path) as archive:
        items = [(info, archive.read(info.filename)) for info in archive.infolist()]
    changed = 0
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        for info, data in items:
            if info.filename == 'word/document.xml':
                text = data.decode('utf-8')
                for old, new in replacements.items():
                    count = text.count(old)
                    changed += count
                    text = text.replace(old, new)
                data = text.encode('utf-8')
            archive.writestr(info, data)
    return changed


document = Document(SOURCE)
if len(document.tables) != 5:
    raise SystemExit(f'unexpected table count {len(document.tables)}')

replacements = {
    '{{notice_date}}': '{{effective_date}}',
    '{{ employee.department}}': '{{department}}',
    '{{employee.department}}': '{{department}}',
}
# First pass: the employee tokens may be split across runs, so rewrite what a
# plain paragraph read can see, then let the normalizer merge the rest.
for table in document.tables:
    for row in table.rows:
        for cell in row.cells:
            for paragraph in cell.paragraphs:
                joined = ''.join(node.text or '' for node in paragraph._element.iter(qn('w:t')))
                for old, new in replacements.items():
                    if old in joined:
                        clear_paragraph(paragraph)
                        paragraph.add_run(joined.replace(old, new))
                        joined = joined.replace(old, new)

before, after = document.tables[1], document.tables[2]
for token, column in [('{{basic_salary}}', 0), ('{{housing_allowance}}', 1), ('{{transport_allowance}}', 2)]:
    stamp(before.rows[2].cells[column], token)
stamp(before.rows[3].cells[2], '{{total_salary}}')
for token, column in [('{{new_basic_salary}}', 0), ('{{new_housing_allowance}}', 1), ('{{new_transport_allowance}}', 2)]:
    stamp(after.rows[2].cells[column], token)
stamp(after.rows[3].cells[2], '{{new_total_salary}}')

document.save(TARGET)

subprocess.run(['node', NORMALIZER, TARGET], check=True, capture_output=True, text=True)
changed = rewrite_zip(TARGET, replacements)

with zipfile.ZipFile(TARGET) as archive:
    xml = archive.read('word/document.xml').decode('utf-8')
text_nodes = re.findall(r'<w:t[^>]*>([^<]*)</w:t>', xml)
carried = [node for node in text_nodes if '{{' in node or '}}' in node]
found = {node for node in carried if node.startswith('{{') and node.endswith('}}')}
print('written', TARGET)
print('paragraph rewrites', changed)
print('tokens', len(found))
missing = EXPECTED - found
extra = found - EXPECTED
if missing or extra:
    raise SystemExit(f'token mismatch: missing={sorted(missing)} extra={sorted(extra)}')
if any('{' in node and not (node.startswith('{{') and node.endswith('}}')) for node in carried):
    raise SystemExit('a token is still split across runs')
print('OK: every token sits in one run')
