"""Atualiza os catálogos públicos de postos rodoviários e bases da PM Rodoviária em SP."""
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANP_URL = "https://revendedoresapi.anp.gov.br/v1/combustivel"
OSM_QUERY = r'''[out:json][timeout:120];
area["ISO3166-2"="BR-SP"]["admin_level"="4"]->.sp;
nwr["name"~"pol[ií]cia (militar )?rodovi[aá]ria|base (operacional )?(da )?(pol[ií]cia )?(militar )?rodovi[aá]ria|PMRv|BPRv",i](area.sp);
out center tags;'''
OSM_SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

def request_json(url, data=None, timeout=60):
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=data, headers={
                "User-Agent": "GPS-Caminhoneiro-Seguro/1.0 (public data catalog)",
                "Accept": "application/json",
            })
            with urllib.request.urlopen(req, timeout=timeout) as response:
                return json.load(response)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)

def write_catalog(name, rows):
    path = ROOT / "dados" / name
    temporary = path.with_suffix(".tmp")
    temporary.write_text("[\n" + ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows) + "\n]\n", encoding="utf-8")
    temporary.replace(path)

def normalize(value):
    return "".join(c for c in unicodedata.normalize("NFD", str(value or "")) if unicodedata.category(c) != "Mn").upper()

def coordinates(lat, lon):
    try:
        lat = float(str(lat).replace(",", "."))
        lon = float(str(lon).replace(",", "."))
        if -25.5 <= lat <= -19.4 and -53.4 <= lon <= -44:
            return {"latitude": lat, "longitude": lon}
    except (ValueError, TypeError):
        pass
    return None

def fuel_catalog():
    result = {}
    seen_pages = set()
    for page in range(1, 1501):
        url = ANP_URL + "?" + urllib.parse.urlencode({"uf": "SP", "numeropagina": page})
        response = request_json(url)
        data = response.get("data")
        if response.get("succeeded") is not True or not isinstance(data, list):
            raise RuntimeError("Resposta inesperada da ANP")
        if not data:
            break
        signature = tuple(str(row.get("codigoSIMP")) for row in data)
        if signature in seen_pages:
            raise RuntimeError("Paginação da ANP repetida")
        seen_pages.add(signature)
        for row in data:
            if row.get("uf") != "SP":
                continue
            address = str(row.get("endereco") or "").strip()
            normalized = normalize(address)
            # Endereço rodoviário explícito. Exclui vias urbanas e perímetros urbanos identificados.
            if not re.search(r"^(RODOVIA\b|ROD\.?\s|BR[- ]?\d{3}\b|SP[- ]?\d{3}\b)", normalized):
                continue
            if re.search(r"\b(PERIMETRO URBANO|MARGINAL|AVENIDA|RUA|CENTRO)\b", normalized):
                continue
            diesel = [p.get("produto") for p in (row.get("produtos") or [])
                      if "DIESEL" in normalize(p.get("produto"))]
            if not diesel or re.search(r"FECHAD|INTERDITAD|ENCERRAD|INATIV|DESATIV", normalize(row.get("observacao"))):
                continue
            loc = coordinates(row.get("latitude"), row.get("longitude"))
            code = str(row.get("codigoSIMP") or "").strip()
            name = str(row.get("razaoSocial") or "").strip()
            if not loc or not code or not name:
                continue
            result[code] = {
                "id": "anp-sp-" + code, "name": name, "city": row.get("municipio"),
                "state_code": "SP", "location": loc, "address": address,
                "diesel": diesel, "source": "ANP",
                "coordinate_validation": row.get("validacao") or "Não informada",
                "source_url": "https://www.gov.br/anp/pt-br/centrais-de-conteudo/paineis-dinamicos-da-anp/paineis-dinamicos-do-abastecimento/painel-dinamico-de-relatorio-de-revenda",
            }
        if page % 100 == 0:
            print("ANP páginas:", page, flush=True)
        time.sleep(.15)
    else:
        raise RuntimeError("Limite de páginas da ANP atingido")
    if len(result) < 30:
        raise RuntimeError("Catálogo ANP incompleto")
    write_catalog("postos-anp-sp.json", list(result.values()))
    print("Postos ANP em rodovias de SP:", len(result), flush=True)

def police_catalog():
    # Grade de 2 graus, limitada à área administrativa de SP.
    # Só publica quando TODAS as células responderem sem erro.
    by_id = {}
    for south in (-26, -24, -22, -20):
        for west in (-54, -52, -50, -48, -46):
            bbox = f"{south},{west},{south + 2},{west + 2}"
            query = OSM_QUERY.replace("(area.sp);", f"(area.sp)({bbox});")
            payload = urllib.parse.urlencode({"data": query}).encode()
            errors = []
            for server in OSM_SERVERS:
                try:
                    response = request_json(server, data=payload, timeout=150)
                    if "remark" in response:
                        raise RuntimeError(response["remark"])
                    elements = response.get("elements")
                    if not isinstance(elements, list):
                        raise RuntimeError("Resposta OSM inválida")
                    for item in elements:
                        by_id[(item["type"], item["id"])] = item
                    break
                except Exception as exc:
                    errors.append(str(exc))
            else:
                raise RuntimeError("Overpass indisponível na região " + bbox + ": " + "; ".join(errors))
            time.sleep(2)
    elements = [by_id[key] for key in sorted(by_id)]
    rows = []
    for item in elements:
        tags = item.get("tags") or {}
        name = tags.get("name") or ""
        normalized = normalize(name)
        if "FEDERAL" in normalized or "PRF" in normalized or "RAST" in normalized:
            continue
        if not re.search(r"POLICIA (MILITAR )?RODOVIARIA|BASE (OPERACIONAL )?(DA )?(POLICIA )?(MILITAR )?RODOVIARIA|PMRV|BPRV", normalized):
            continue
        center = item.get("center") or item
        loc = coordinates(center.get("lat"), center.get("lon"))
        if not loc:
            continue
        if any(abs(row["location"]["latitude"] - loc["latitude"]) < .0007 and
               abs(row["location"]["longitude"] - loc["longitude"]) < .0007 for row in rows):
            continue
        osm_id = str(item["type"]) + "/" + str(item["id"])
        rows.append({
            "id": "osm-pmrv-sp-" + osm_id.replace("/", "-"),
            "record_type": "police_base", "name": name, "state_code": "SP",
            "city": tags.get("addr:city") or "", "location": loc,
            "source": "OpenStreetMap", "source_url": "https://www.openstreetmap.org/" + osm_id,
            "verification_status": "mapped",
            "description": "Localização mapeada no OpenStreetMap (ODbL); funcionamento não confirmado em campo.",
        })
    if not rows:
        raise RuntimeError("Nenhuma base PMRv identificada com segurança")
    write_catalog("bases-pmrv-sp-osm.json", rows)
    print("Bases PMRv mapeadas em SP:", len(rows), flush=True)

if __name__ == "__main__":
    updated = 0
    for name, update in [("ANP", fuel_catalog), ("PMRv", police_catalog)]:
        try:
            update()
            updated += 1
        except Exception as exc:
            print("AVISO: catálogo", name, "preservado:", exc, flush=True)
    if not updated:
        raise SystemExit("Nenhum catálogo pôde ser atualizado")
