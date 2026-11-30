"""Real immutable DOCX preview regressions. Uses the same fixed production converter."""
import base64
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
import importlib.util

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("source_preview_validation", HERE / "layout.py")
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)
W = validator.W
R = validator.R
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"

def fixture(path, unsafe=None):
    header = '<w:hdr xmlns:w="'+W+'"><w:p><w:r><w:t>Official header</w:t></w:r></w:p></w:hdr>'
    footer = '<w:ftr xmlns:w="'+W+'"><w:p><w:r><w:t>Original footer</w:t></w:r></w:p></w:ftr>'
    section = '<w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:footerReference w:type="default" r:id="f1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:bottom="1440" w:left="1440" w:right="1440"/></w:sectPr>'
    body = '<w:p><w:r><w:t>Immutable tender original / \u62db\u6807\u539f\u4ef6</w:t></w:r></w:p>'
    body += '<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>Original table 24 hours</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
    body += '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="914400" cy="914400"/><wp:docPr id="1" name="Original image"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Original.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
    body += '<w:p><w:pPr>'+section+'</w:pPr></w:p>'
    body += '<w:p><w:r><w:t>Landscape original page</w:t></w:r></w:p>'+section.replace('w:w="11906" w:h="16838"','w:w="16838" w:h="11906" w:orient="landscape"')
    if unsafe == "field":
        body = '<w:p><w:fldSimple w:instr="DDEAUTO external command"/></w:p>'+body
    document = '<w:document xmlns:w="'+W+'" xmlns:r="'+R+'"><w:body>'+body+'</w:body></w:document>'
    parts = {
        '[Content_Types].xml':'<Types xmlns="'+CT+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>',
        '_rels/.rels':'<Relationships xmlns="'+REL+'"><Relationship Id="office" Type="'+R+'/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml': document,
        'word/styles.xml':'<w:styles xmlns:w="'+W+'"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Noto Sans" w:eastAsia="Noto Sans CJK SC"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>',
        'word/header1.xml':header,
        'word/footer1.xml':footer,
        'word/_rels/document.xml.rels':'<Relationships xmlns="'+REL+'"><Relationship Id="h1" Type="'+R+'/header" Target="header1.xml"/><Relationship Id="f1" Type="'+R+'/footer" Target="footer1.xml"/><Relationship Id="img1" Type="'+R+'/image" Target="media/image1.png"/></Relationships>',
        'word/media/image1.png':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF0kAAAAASUVORK5CYII='),
    }
    if unsafe == "macro": parts['word/vbaProject.bin']=b'blocked active content'
    if unsafe == "external": parts['word/_rels/document.xml.rels']=parts['word/_rels/document.xml.rels'].replace('</Relationships>','<Relationship Id="bad" Type="'+R+'/image" Target="https://invalid.example/image.png" TargetMode="External"/></Relationships>')
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as archive:
        for name,data in parts.items():archive.writestr(name,data)

class OriginalPreviewTests(unittest.TestCase):
    def test_validation_rejects_macros_external_resources_and_active_fields(self):
        with tempfile.TemporaryDirectory(prefix='source-validation-') as directory:
            path=Path(directory)/'original.docx'
            for kind in ['macro','external','field']:
                fixture(path,kind)
                before=path.read_bytes()
                with self.assertRaises(ValueError):validator.read_package(path)
                self.assertEqual(path.read_bytes(),before)

    @unittest.skipUnless(Path('/usr/bin/libreoffice').is_file(),'Real production converter requires Linux LibreOffice')
    def test_real_preview_preserves_original_and_renders_chinese_table_image_headers_and_landscape(self):
        with tempfile.TemporaryDirectory(prefix='source-real-preview-') as directory:
            root=Path(directory);original=root/'original.docx';fixture(original)
            before=hashlib.sha256(original.read_bytes()).hexdigest()
            subprocess.run(['/usr/bin/python3','-I','-B',str(HERE/'source_preview.py'),str(root)],check=True,timeout=120)
            self.assertEqual(hashlib.sha256(original.read_bytes()).hexdigest(),before)
            pdf=root/'original.pdf';self.assertTrue(pdf.read_bytes().startswith(b'%PDF-'))
            text=subprocess.check_output(['/usr/bin/pdftotext','-layout',str(pdf),'-'],text=True)
            for phrase in ['Immutable tender original','\u62db\u6807\u539f\u4ef6','Original table 24 hours','Official header','Original footer','Landscape original page']:
                self.assertIn(phrase,text)
            info=subprocess.check_output(['/usr/bin/pdfinfo','-f','2','-l','2',str(pdf)],text=True)
            self.assertRegex(info,r'Page\s+2 size:\s+841')
            images=subprocess.check_output(['/usr/bin/pdfimages','-list',str(pdf)],text=True)
            self.assertRegex(images,r'\n\s*1\s+\d+\s+image')
            # Repeated conversion is still a derived preview, never an original edit.
            subprocess.run(['/usr/bin/python3','-I','-B',str(HERE/'source_preview.py'),str(root)],check=True,timeout=120)
            self.assertEqual(hashlib.sha256(original.read_bytes()).hexdigest(),before)

if __name__ == '__main__':unittest.main()
