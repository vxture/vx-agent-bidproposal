"""Synthetic immutable layout-template input, not a business document."""
import sys
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm

doc = Document()
section = doc.sections[0]
section.page_width, section.page_height = Mm(210), Mm(297)
section.top_margin = section.bottom_margin = Mm(24)
section.left_margin = section.right_margin = Mm(25)
section.header.paragraphs[0].text = "Q3 TEMPLATE HEADER {{projectName}} / {{documentName}}"
footer = section.footer.paragraphs[0]
footer.text = "Q3 TEMPLATE PAGE "
field = OxmlElement("w:fldSimple")
field.set(qn("w:instr"), "PAGE")
footer._p.append(field)
doc.add_paragraph("Q3 TEMPLATE BODY MUST NOT APPEAR IN OUTPUT")
doc.save(sys.argv[1])
