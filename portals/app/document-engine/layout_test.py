"""Real-render regression against a fixture from the published document renderer.

@package @bidproposal/app
@layer Infrastructure
@category DocumentLayoutTests
@author AI-Generated
@date 2026-11-25
"""
import importlib.util
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("bid_layout", Path(__file__).with_name("layout.py"))
engine = importlib.util.module_from_spec(spec)
spec.loader.exec_module(engine)
FIXTURE = Path(sys.argv.pop(1)).resolve()
FIELDS = {"projectName": "Synthetic project", "documentName": "Synthetic response", "documentNumber": "TEST-2026"}


# --- Default and template preparation ------------------------------------
class LayoutRegression(unittest.TestCase):
    def test_default_headings_and_page_fields_are_explicit(self):
        parts = engine.merge_document(FIXTURE, FIXTURE.with_name("no-template.docx"), FIELDS)
        document = engine.xml(parts["word/document.xml"])
        levels = document.xpath("//w:pPr/w:outlineLvl/@w:val", namespaces=engine.NS)
        self.assertEqual(levels, ["0", "1", "0", "1"])
        self.assertTrue(document.xpath("//w:sectPr/w:titlePg", namespaces=engine.NS))
        header = engine.xml(parts["word/headerBidDefault.xml"])
        text = "".join(header.xpath("//w:t/text()", namespaces=engine.NS))
        for value in FIELDS.values():
            self.assertIn(value, text)
        footer = engine.xml(parts["word/footerBidDefault.xml"])
        self.assertEqual(footer.xpath("//w:fldSimple/@w:instr", namespaces=engine.NS), ["PAGE", "NUMPAGES"])

    def test_default_header_escapes_xml_data(self):
        fields = {**FIELDS, "projectName": "Project <&> literal"}
        parts = engine.merge_document(FIXTURE, FIXTURE.with_name("no-template.docx"), fields)
        header = engine.xml(parts["word/headerBidDefault.xml"])
        self.assertIn(fields["projectName"], "".join(header.xpath("//w:t/text()", namespaces=engine.NS)))

    def test_template_furniture_is_preserved(self):
        with tempfile.TemporaryDirectory(prefix="bid-layout-template-") as directory:
            template = Path(directory) / "template.docx"
            original = engine.merge_document(FIXTURE, Path(directory) / "absent.docx", {**FIELDS, "projectName": "Template-owned header"})
            self.write(template, original)
            parts = engine.merge_document(FIXTURE, template, FIELDS)
            self.assertEqual(parts["word/headerBidDefault.xml"], original["word/headerBidDefault.xml"])
            self.assertEqual(parts["word/footerBidDefault.xml"], original["word/footerBidDefault.xml"])


    def test_configured_left_center_right_and_real_page_fields(self):
        slot = lambda kind, text="": {"type": kind, "text": text}
        config = {"source": "custom", "header": {"left": slot("text", "Literal <&> header"), "center": slot("documentName"), "right": slot("documentNumber")}, "footer": {"left": slot("projectName"), "center": slot("none"), "right": slot("pageNumber")}, "pageNumberFormat": "page-total", "startAt": 5, "showOnCover": False, "headerLine": True, "footerLine": False}
        parts = engine.merge_document(FIXTURE, FIXTURE.with_name("absent.docx"), {**FIELDS, "pageFurniture": config})
        header = engine.xml(parts["word/headerBidConfigured.xml"])
        cells = header.findall(".//w:tr/w:tc", engine.NS)
        self.assertEqual(len(cells), 3)
        self.assertEqual(["".join(cell.xpath(".//w:t/text()", namespaces=engine.NS)) for cell in cells], ["Literal <&> header", FIELDS["documentName"], FIELDS["documentNumber"]])
        self.assertEqual(header.xpath("//w:tc/w:p/w:pPr/w:jc/@w:val", namespaces=engine.NS), ["left", "center", "right"])
        self.assertTrue(header.xpath("//w:tblBorders/w:bottom", namespaces=engine.NS))
        self.assertEqual([engine.E.QName(node).localname for node in header.find("w:tbl/w:tblPr", engine.NS)], ["tblW", "tblBorders", "tblLayout"])
        footer = engine.xml(parts["word/footerBidConfigured.xml"])
        self.assertEqual(footer.xpath("//w:fldSimple/@w:instr", namespaces=engine.NS), ["PAGE", "NUMPAGES"])
        document = engine.xml(parts["word/document.xml"])
        self.assertEqual(document.xpath("//w:pgNumType/@w:start", namespaces=engine.NS), ["5"])
        self.assertTrue(document.xpath("//w:titlePg", namespaces=engine.NS))
        config["showOnCover"], config["pageNumberFormat"] = True, "page"
        changed = engine.merge_document(FIXTURE, FIXTURE.with_name("absent.docx"), {**FIELDS, "pageFurniture": config})
        self.assertFalse(engine.xml(changed["word/document.xml"]).xpath("//w:titlePg", namespaces=engine.NS))
        self.assertEqual(engine.xml(changed["word/footerBidConfigured.xml"]).xpath("//w:fldSimple/@w:instr", namespaces=engine.NS), ["PAGE"])
        with tempfile.TemporaryDirectory(prefix="bid-custom-furniture-") as directory:
            template = Path(directory) / "template.docx"
            self.write(template, parts)
            inherited = engine.merge_document(FIXTURE, template, {**FIELDS, "pageFurniture": {**config, "source": "template"}})
            self.assertEqual(inherited["word/headerBidConfigured.xml"], parts["word/headerBidConfigured.xml"])
            self.assertEqual(engine.xml(inherited["word/document.xml"]).xpath("//w:pgNumType/@w:start", namespaces=engine.NS), ["5"])
            overridden = engine.merge_document(FIXTURE, template, {**FIELDS, "pageFurniture": config})
            self.assertIn("word/headerBidConfigured1.xml", overridden)
            self.assertEqual(engine.xml(overridden["word/document.xml"]).xpath("//w:sectPr/w:headerReference/@r:id", namespaces=engine.NS), ["bidConfiguredHeader1"])


    @staticmethod
    def write(path, parts):
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, data in parts.items():
                archive.writestr(name, data)

    # --- Actual non-interactive Writer rendering -------------------------
    def test_actual_configured_furniture_reaches_docx_and_pdf(self):
        slot = lambda kind, text="": {"type": kind, "text": text}
        config = {"source": "custom", "header": {"left": slot("text", "Configured left"), "center": slot("documentName"), "right": slot("documentNumber")}, "footer": {"left": slot("text", "Configured footer"), "center": slot("pageNumber"), "right": slot("none")}, "pageNumberFormat": "page-total", "startAt": 32768, "showOnCover": True, "headerLine": True, "footerLine": True}
        with tempfile.TemporaryDirectory(prefix="bid-layout-furniture-") as directory:
            root = Path(directory)
            shutil.copyfile(FIXTURE, root / "input.docx")
            (root / "fields.json").write_text(json.dumps({**FIELDS, "pageFurniture": config}))
            engine.layout(root)
            result = json.loads((root / "result.json").read_text())
            self.assertGreaterEqual(result["pages"], 4)
            self.assertTrue((root / "output.pdf").read_bytes().startswith(b"%PDF-"))
            parts = engine.read_package(root / "output.docx")
            headers = [engine.xml(data) for name, data in parts.items() if re.fullmatch(r"word/header[^/]*\.xml", name)]
            footers = [engine.xml(data) for name, data in parts.items() if re.fullmatch(r"word/footer[^/]*\.xml", name)]
            self.assertIn("Configured left", " ".join(" ".join(node.xpath("//w:t/text()", namespaces=engine.NS)) for node in headers))
            self.assertIn("Configured footer", " ".join(" ".join(node.xpath("//w:t/text()", namespaces=engine.NS)) for node in footers))
            fields = " ".join(" ".join(node.xpath("//w:instrText/text() | //w:fldSimple/@w:instr", namespaces=engine.NS)) for node in footers)
            self.assertRegex(fields, r"\bPAGE\b")
            self.assertRegex(fields, r"\bNUMPAGES\b")
            self.assertIn("32768", engine.xml(parts["word/document.xml"]).xpath("//w:pgNumType/@w:start", namespaces=engine.NS))

    def test_actual_wrapped_cover_does_not_inherit_fixed_body_line_height(self):
        title = "\u5408\u6210\u56ed\u533a\u5de1\u68c0\u670d\u52a1\u7efc\u5408\u6807\u8f6f\u4ef6\u9a8c\u6536\u8349\u7a3f" * 3
        with tempfile.TemporaryDirectory(prefix="bid-layout-cover-") as directory:
            root = Path(directory)
            parts = engine.read_package(FIXTURE)
            document = engine.xml(parts["word/document.xml"])
            first = document.find("w:body/w:p", engine.NS)
            nodes = first.findall(".//w:t", engine.NS)
            self.assertTrue(nodes)
            nodes[0].text = title
            for node in nodes[1:]:
                node.text = ""
            parts["word/document.xml"] = engine.encode(document)
            self.write(root / "input.docx", parts)
            engine.layout(root)
            result = engine.read_package(root / "output.docx")
            cover = engine.xml(result["word/document.xml"]).find("w:body/w:p", engine.NS)
            self.assertEqual("".join(cover.xpath(".//w:t/text()", namespaces=engine.NS)), title)
            spacing = cover.find("w:pPr/w:spacing", engine.NS)
            self.assertIsNotNone(spacing)
            self.assertEqual(spacing.get("{" + engine.W + "}lineRule"), "auto")
            self.assertGreaterEqual(int(spacing.get("{" + engine.W + "}line")), 264)
            sizes = cover.xpath(".//w:rPr/w:sz/@w:val", namespaces=engine.NS)
            self.assertIn("48", sizes)

    def test_actual_default_and_template_toc_have_text_and_real_pages(self):
        for custom in [False, True]:
            with self.subTest(custom_template=custom), tempfile.TemporaryDirectory(prefix="bid-layout-engine-") as directory:
                root = Path(directory)
                shutil.copyfile(FIXTURE, root / "input.docx")
                (root / "fields.json").write_text(json.dumps(FIELDS))
                if custom:
                    template = engine.merge_document(FIXTURE, root / "absent.docx", {**FIELDS, "projectName": "Template-owned header"})
                    self.write(root / "template.docx", template)
                engine.layout(root)
                result = json.loads((root / "result.json").read_text())
                self.assertGreaterEqual(result["pages"], 4)
                self.assertTrue((root / "output.pdf").read_bytes().startswith(b"%PDF-"))
                parts = engine.read_package(root / "output.docx")
                document = engine.xml(parts["word/document.xml"])
                toc = "".join(document.xpath("//w:sdt//w:t/text()", namespaces=engine.NS))
                for heading in ["First chapter", "First section", "Second chapter", "Second section"]:
                    self.assertIn(heading, toc)
                self.assertRegex(toc, r"[3-9]")
                page_fields = " ".join(" ".join(engine.xml(data).xpath("//w:instrText/text() | //w:fldSimple/@w:instr", namespaces=engine.NS)) for name, data in parts.items() if re.fullmatch(r"word/footer[^/]*\.xml", name))
                self.assertRegex(page_fields, r"\bPAGE\b")
                self.assertRegex(page_fields, r"\bNUMPAGES\b")


if __name__ == "__main__":
    unittest.main()
