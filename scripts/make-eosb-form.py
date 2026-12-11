"""Rebuilds forms/word/end-of-service-settlement.docx from the owner's Word form.

The owner supplies the printed form as a .docx; this script copies it and writes
{{token}} placeholders into the value cells so the server can fill them with a
settlement (see server/eosb.mjs, fillDocx in server/docx-fill.mjs).

    python scripts/make-eosb-form.py [path-to-source.docx]
"""
import shutil
import sys

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Pt
from docx.table import _Cell

SOURCE = sys.argv[1] if len(sys.argv) > 1 else r"H:\Documents\AbuMahal-HR\Forms\Forms\تصفية مستحقات موظف.docx"
TARGET = r"H:\HR System\forms\word\end-of-service-settlement.docx"

# row index -> {cell index: (token, font size in points)}
ROWS = {
    2: {1: ("{{employee_name}}", 10)},
    3: {1: ("{{identity_number}}", 10)},
    4: {1: ("{{nationality}}", 10)},
    5: {1: ("{{joining_date}}", 10)},
    6: {1: ("{{last_working_day}}", 10)},
    7: {1: ("{{visa_return_date}}", 10)},
    8: {1: ("{{health_certificate_expiry}}", 10)},
    9: {1: ("{{position}}", 10)},
    10: {1: ("{{department}}", 10)},
    11: {1: ("{{benefit_type}}", 10)},
    # Row 13 holds the salary labels (vertically merged with row 14); rows 15-16
  # are the merged value band underneath, so the amounts go there.
    15: {0: ("{{basic_salary}}", 10), 1: ("{{housing_allowance}}", 10), 2: ("{{transport_allowance}}", 10), 3: ("{{total_salary}}", 10)},
    25: {1: ("{{total_payable}}", 12)},
}

# The printed settlement rows carry the amount in the narrow left column and the
# details the user types in the wide middle column, like the owner's paper form.
# cell 1 = middle (details), cell 2 = far left (amount), cell 3 = table edge.
SETTLEMENT_ROWS = {
    18: ("annual_leave", "annual_leave_details"),
    19: ("salary", "salary_details"),
    21: ("other_deductions", "other_deductions_details"),
    22: ("service_benefit", "service_benefit_details"),
    23: ("custody", "custody_details"),
    24: ("advance", "advance_details"),
}

shutil.copyfile(SOURCE, TARGET)
document = Document(TARGET)
table = document.tables[0]

def write_token(tc, token, size, align=WD_ALIGN_PARAGRAPH.CENTER):
    """Clears a cell and writes one {{token}} run, keeping its font props."""
    paragraphs = tc.findall(qn("w:p"))
    for extra in paragraphs[1:]:
        tc.remove(extra)
    for run in paragraphs[0].findall(qn("w:r")):
        paragraphs[0].remove(run)
    cell = _Cell(tc, table)
    run = cell.paragraphs[0].add_run(token)
    run.font.size = Pt(size)
    run.font.name = "Calibri"
    run._element.rPr.rFonts.set(qn("w:cs"), "Calibri")
    cell.paragraphs[0].alignment = align


for row_index, cells in ROWS.items():
    tcs = table.rows[row_index]._tr.findall(qn("w:tc"))
    for cell_index, (token, size) in cells.items():
        write_token(tcs[cell_index], token, size)

for row_index, (amount_key, detail_key) in SETTLEMENT_ROWS.items():
    tcs = table.rows[row_index]._tr.findall(qn("w:tc"))
    write_token(tcs[2], "{{" + amount_key + "}}", 11)
    write_token(tcs[1], "{{" + detail_key + "}}", 9)

# Give the far-left amount column room for five-figure amounts by moving width
# out of the middle span; every merged cell keeps the same total width.
grid = table._tbl.find(qn("w:tblGrid")).findall(qn("w:gridCol"))
grid[4].set(qn("w:w"), "729")
grid[5].set(qn("w:w"), "1600")
for row_index in list(SETTLEMENT_ROWS) + [20]:
    for tc in table.rows[row_index]._tr.findall(qn("w:tc")):
        properties = tc.find(qn("w:tcPr"))
        width = properties.find(qn("w:tcW")) if properties is not None else None
        if width is not None and width.get(qn("w:w")) == "1311":
            width.set(qn("w:w"), "1600")

# The owner's file indents the table 790 twips, which pushes its right edge past
# the page margin (page 11,906 twips, 720-twip margins, table 10,344 twips). Drop
# the indent and center the table on the text column so the printed sheet and the
# PDF export sit centered on the page.
from docx.enum.table import WD_TABLE_ALIGNMENT

table.alignment = WD_TABLE_ALIGNMENT.CENTER
tbl_ind = table._tbl.tblPr.find(qn("w:tblInd"))
if tbl_ind is not None:
    tbl_ind.set(qn("w:w"), "0")
    tbl_ind.set(qn("w:type"), "dxa")

# The owner's file ends with empty paragraphs that spill the form onto a second
# page; the printed settlement must stay one page.
body = document.element.body
seen_table = False
for child in list(body):
    if child.tag == qn("w:tbl"):
        seen_table = True
    elif seen_table and child.tag == qn("w:p"):
        text = "".join(node.text or "" for node in child.iter(qn("w:t"))).strip()
        if not text:
            body.remove(child)

document.save(TARGET)
print("written", TARGET)
