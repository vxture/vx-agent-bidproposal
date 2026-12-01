"""Independently inspect files downloaded by the actual browser (Linux CI)."""
import json
import subprocess
import zipfile
from pathlib import Path
from lxml import etree

root = Path("test-results/q3")
evidence = json.loads((root / "evidence.json").read_text())
assert evidence["realWriter"] is True
assert evidence["redis"] == "real-Redis"
assert evidence["metrics"]["pkce"] == 1
assert evidence["metrics"]["assignments"] > 0
assert evidence["metrics"]["calls"]
ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
with zipfile.ZipFile(root / "browser-proposal.docx") as package:
    assert package.testzip() is None
    xml = package.read("word/document.xml")
    document = etree.fromstring(xml)
    text = "".join(document.xpath("//w:t/text()", namespaces=ns))
    assert "Q3 \u667a\u6167\u56ed\u533a\u76d1\u6d4b\u670d\u52a1" in text
    assert "24 hours" in text
    assert "isolated second project" not in text
    assert b"TOC" in xml
    furniture = b"".join(package.read(name) for name in package.namelist() if name.startswith(("word/header", "word/footer")))
    assert b"PAGE" in furniture
    assert b"Q3 TEMPLATE HEADER" in furniture
    assert b"Q3 response" in furniture
    assert b"{{documentName}}" not in furniture
    assert "Q3 TEMPLATE BODY MUST NOT APPEAR" not in text
pdf = root / "browser-proposal.pdf"
assert pdf.read_bytes().startswith(b"%PDF-")
body = subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"], text=True)
assert "24 hours" in body
assert "\u667a\u6167\u56ed\u533a" in body
assert "\ufffd" not in body
assert "isolated second project" not in body
assert body.count("\f") >= 3
subprocess.run(["pdftoppm", "-scale-to", "1100", "-png", str(pdf), str(root / "delivered-page")], check=True)
print("Browser-downloaded actual DOCX/PDF, CJK, title, TOC, PAGE and project isolation passed")
