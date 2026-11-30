"""Read-only conversion of validated external DOCX originals; no AI or original writes."""
import os
from pathlib import Path
import subprocess
import sys
import importlib.util

root = Path(sys.argv[1]).resolve()
spec = importlib.util.spec_from_file_location("bid_layout_validation", Path(__file__).with_name("layout.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.read_package(root / "original.docx")
profile = root / "profile"
(profile / "user").mkdir(parents=True, exist_ok=True)
(profile / "user" / "registrymodifications.xcu").write_text(
    '<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry">'
    '<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>'
    '</oor:items>', encoding="utf-8")
subprocess.run(["/usr/bin/libreoffice", "-env:UserInstallation=" + profile.as_uri(),
    "--headless", "--nologo", "--nodefault", "--nofirststartwizard", "--norestore",
    "--convert-to", "pdf:writer_pdf_Export", "--outdir", str(root), str(root / "original.docx")],
    check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=100,
    env={"PATH": "/usr/bin:/bin", "HOME":str(root), "LANG":"C.UTF-8"})
output = root / "original.pdf"
if not output.is_file() or output.stat().st_size > 20 * 1024 * 1024:
    raise ValueError("Preview exceeds the output budget")
