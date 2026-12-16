"""Import official IBGE state boundaries; run explicitly before packaging."""
import json
import urllib.request
from pathlib import Path

URL = "https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&qualidade=intermediaria&intrarregiao=UF"
EXPECTED = {str(n) for n in (11,12,13,14,15,16,17,21,22,23,24,25,26,27,28,29,31,32,33,35,41,42,43,50,51,52,53)}
def main():
    with urllib.request.urlopen(URL, timeout=90) as response:
        data = json.load(response)
    features = data.get("features", [])
    codes = {str(f.get("properties", {}).get("codarea")) for f in features}
    if data.get("type") != "FeatureCollection" or len(features) != 27 or codes != EXPECTED:
        raise ValueError("IBGE state coverage incomplete or unexpected")
    for f in features:
        g = f.get("geometry") or {}
        if g.get("type") not in ("Polygon", "MultiPolygon") or not g.get("coordinates"):
            raise ValueError("Invalid state geometry")
    target = Path(__file__).resolve().parents[1] / "dados" / "limites-ufs-ibge.geojson"
    temp = target.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temp.replace(target)
    print(f"Validated 27 state boundaries: {target}")
if __name__ == "__main__":
    main()
