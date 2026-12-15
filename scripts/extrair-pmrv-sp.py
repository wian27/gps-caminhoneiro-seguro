"""Extrai bases da PM Rodoviária de SP de um arquivo OSM regional."""
import json
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path
import osmium

ROOT = Path(__file__).resolve().parents[1]
BOUNDARY = "https://servicodados.ibge.gov.br/api/v3/malhas/estados/35?formato=application%2Fvnd.geo%2Bjson&qualidade=intermediaria"

def normalized(text):
    return "".join(c for c in unicodedata.normalize("NFD", text or "") if unicodedata.category(c) != "Mn").upper()

def is_pmrv(name):
    value = normalized(name)
    if "FEDERAL" in value or re.search(r"\bPRF\b", value):
        return False
    return bool(re.search(r"POLICIA (MILITAR )?RODOVIARIA (ESTADUAL|MILITAR)|POLICIA MILITAR RODOVIARIA|BASE (OPERACIONAL )?(DA )?(POLICIA )?(MILITAR )?RODOVIARIA|\bPMRV\b|\bBPRV\b", value))

def in_ring(x, y, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][:2]
        xj, yj = ring[j][:2]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside

def load_boundary():
    req = urllib.request.Request(BOUNDARY, headers={"User-Agent": "GPS-Caminhoneiro-Seguro/1.0"})
    with urllib.request.urlopen(req, timeout=90) as response:
        data = json.load(response)
    geometry = data["features"][0]["geometry"]
    return geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]

def inside_sp(lon, lat, polygons):
    if not (-53.4 <= lon <= -44 and -25.5 <= lat <= -19.4):
        return False
    return any(in_ring(lon, lat, p[0]) and not any(in_ring(lon, lat, hole) for hole in p[1:])
               for p in polygons)

class FindPlaces(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes = []
        self.ways = []

    def node(self, node):
        name = node.tags.get("name", "")
        if is_pmrv(name) and node.location.valid():
            self.nodes.append((node.id, name, node.location.lon, node.location.lat, node.tags.get("addr:city", "")))

    def way(self, way):
        name = way.tags.get("name", "")
        if is_pmrv(name):
            self.ways.append((way.id, name, [n.ref for n in way.nodes], way.tags.get("addr:city", "")))

class FindNodes(osmium.SimpleHandler):
    def __init__(self, refs):
        super().__init__()
        self.refs = refs
        self.locations = {}

    def node(self, node):
        if node.id in self.refs and node.location.valid():
            self.locations[node.id] = (node.location.lon, node.location.lat)

def main(pbf):
    polygons = load_boundary()
    places = FindPlaces()
    places.apply_file(pbf)
    refs = {ref for _, _, nodes, _ in places.ways for ref in nodes}
    if refs:
        finder = FindNodes(refs)
        finder.apply_file(pbf)
        for osm_id, name, nodes, city in places.ways:
            points = [finder.locations[ref] for ref in nodes if ref in finder.locations]
            if points:
                # Evita contar duas vezes o nó de fechamento de um polígono.
                points = list(dict.fromkeys(points))
                lon = sum(p[0] for p in points) / len(points)
                lat = sum(p[1] for p in points) / len(points)
                add_row("way", osm_id, name, lon, lat, city, polygons, rows)
    for osm_id, name, lon, lat, city in places.nodes:
        add_row("node", osm_id, name, lon, lat, city, polygons, rows)
    if not rows:
        raise RuntimeError("Nenhuma base PMRv encontrada. Catálogo anterior preservado.")
    path = ROOT / "dados/bases-pmrv-sp-osm.json"
    temporary = path.with_suffix(".tmp")
    temporary.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n", encoding="utf-8")
    temporary.replace(path)
    print("Bases PMRv mapeadas em SP:", len(rows))

def add_row(kind, osm_id, name, lon, lat, city, polygons, rows):
    if not inside_sp(lon, lat, polygons):
        return
    if any(abs(r["location"]["latitude"] - lat) < .0007 and abs(r["location"]["longitude"] - lon) < .0007 for r in rows):
        return
    rows.append({
        "id": f"osm-pmrv-sp-{kind}-{osm_id}", "record_type": "police_base", "name": name,
        "city": city, "state_code": "SP", "location": {"latitude": round(lat, 7), "longitude": round(lon, 7)},
        "source": "OpenStreetMap", "source_url": f"https://www.openstreetmap.org/{kind}/{osm_id}",
        "verification_status": "mapped",
        "description": "© OpenStreetMap contributors (ODbL). Localização mapeada, funcionamento não confirmado em campo.",
    })

rows = []
if __name__ == "__main__":
    main(sys.argv[1])
