"""Build the native offline point-in-polygon asset from the IBGE 2024 municipal mesh.

Run with Python 3, pyshp 2.3.1, shapely 2.1.2 and the path of the unmodified ZIP.
https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/municipio_2024/Brasil/BR_Municipios_2024.zip
"""
import hashlib
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
import zipfile

import shapefile
from shapely import LineString

source = Path(sys.argv[1])
with source.open('rb') as f:
    if hashlib.file_digest(f, 'sha256').hexdigest() != 'bb78a8dc60a8320231f6eda79a8c89f68f0e22f0d81608dc051ee505fc72a1e5':
        raise ValueError('Expected the IBGE 2024 release')
target = Path(__file__).resolve().parents[1] / 'app/src/main/assets/limites-ibge.bin'
with TemporaryDirectory(dir=source.parent) as tmp, zipfile.ZipFile(source) as z:
    z.extractall(tmp)
    reader = shapefile.Reader(str(Path(tmp) / 'BR_Municipios_2024'))
    with target.open('wb') as out:
        out.write(b'IB24')
        for entry in reader.iterShapeRecords():
            r = entry.record
            if r.NM_MUN.startswith('Área Operacional'):
                continue
            geom = entry.shape
            data = bytearray()
            parts = list(geom.parts) + [len(geom.points)]
            for a, b in zip(parts, parts[1:]):
                original = geom.points[a:b]
                line = LineString(original).simplify(0.00008, preserve_topology=False)
                ring = line.coords if len(line.coords) >= 4 else original
                data.extend(struct.pack('>I', len(ring)))
                x = y = 0
                for lon, lat in ring:
                    for diff in (round(lon*100000)-x, round(lat*100000)-y):
                        n = diff*2 if diff >= 0 else -2*diff-1
                        while n > 127:
                            data.append((n & 127) | 128)
                            n >>= 7
                        data.append(n)
                    x, y = round(lon*100000), round(lat*100000)
            title = (r.SIGLA_UF + r.NM_MUN).encode('utf-8')
            out.write(struct.pack('>I4dH', len(data), *geom.bbox, len(title)))
            out.write(title)
            out.write(data)
        out.write(struct.pack('>I', 0))
