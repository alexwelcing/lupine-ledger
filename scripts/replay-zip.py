"""Build platform-independent, uncompressed ZIPs from the reviewed UTF-8 members."""
import io
import json
import sys
from zipfile import ZipFile, ZipInfo

output = io.BytesIO()
with ZipFile(output, "w") as archive:
    for name, text in sorted(json.load(sys.stdin.buffer).items()):
        entry = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, text.encode("utf-8"))
sys.stdout.buffer.write(output.getvalue())
