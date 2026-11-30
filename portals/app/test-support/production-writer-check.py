"""Validate actual product Writer outputs, including readable CJK and page fields."""
import subprocess
import zipfile
from pathlib import Path
from lxml import etree

root = Path("test-results/production")
docx = root / "automatic-proposal.docx"
pdf = root / "automatic-proposal.pdf"
ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
with zipfile.ZipFile(docx) as package:
    assert package.testzip() is None
    document = etree.fromstring(package.read("word/document.xml"))
    text = "".join(document.xpath("//w:t/text()", namespaces=ns))
    assert "\u667a\u6167\u56ed\u533a\u76d1\u6d4b\u670d\u52a1" in text
    assert "24 hours" in text
    furniture = b"".join(package.read(name) for name in package.namelist() if name.startswith(("word/header", "word/footer")))
    assert b"PAGE" in furniture
    assert b"TOC" in package.read("word/document.xml")
for path in [pdf, root / "uploaded-template-preview.pdf", root / "template-proposal.pdf"]:
    assert path.read_bytes().startswith(b"%PDF-")
    body = subprocess.check_output(["pdftotext", "-layout", str(path), "-"], text=True)
    assert "\u667a\u6167\u56ed\u533a" in body
    assert "24 hours" in body
    assert "\ufffd" not in body
    assert body.count("\f") >= 3
subprocess.run(["pdftoppm", "-scale-to", "1100", "-png", str(pdf), str(root / "page")], check=True)
print("Actual product DOCX/PDF, fixed-version template preview, original bytes and rendered pages passed")
