#!/usr/bin/env python3
"""Create a bounded, reference-only graph from a public OSM PBF. No inferred truck access."""
import argparse
import datetime
import hashlib
import json
import math
from pathlib import Path

HIGHWAYS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
            "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
SOURCE = "https://download.geofabrik.de/south-america/brazil/"
LICENSE = "ODbL 1.0; © OpenStreetMap contributors; https://www.openstreetmap.org/copyright"
MAX_EDGES = 20000

def distance(a, b):
    p,q = math.radians(a[1]), math.radians(b[1])
    x = math.sin((q-p)/2)**2 + math.cos(p)*math.cos(q)*math.sin(math.radians(b[0]-a[0])/2)**2
    return 12742000*math.asin(math.sqrt(min(1,max(0,x))))

def inside(p, bbox):
    return bbox[0] <= p[0] <= bbox[2] and bbox[1] <= p[1] <= bbox[3]

class Graph:
    def __init__(self, bbox):
        self.bbox = bbox
        self.nodes = {}
        self.edges = []
        self.skipped = 0

    def add_way(self, way_id, tags, points):
        if tags.get("highway") not in HIGHWAYS:
            return
        for i, (a,b) in enumerate(zip(points, points[1:])):
            if a is None or b is None or not inside(a[1:],self.bbox) or not inside(b[1:],self.bbox):
                continue
            length=distance(a[1:],b[1:])
            if length < 2:
                self.skipped += 1
                continue
            count=math.ceil(length/950)
            segment=[a]
            for k in range(1,count):
                fraction=k/count
                segment.append((f"w{way_id}:{i}:{k}", a[1]+(b[1]-a[1])*fraction, a[2]+(b[2]-a[2])*fraction))
            segment.append(b)
            for j,(u,v) in enumerate(zip(segment,segment[1:])):
                meters=distance(u[1:],v[1:])
                if not 2<=meters<=1000:
                    self.skipped += 1
                    continue
                for node in (u,v):
                    self.nodes[node[0]]={"id":node[0],"lon":node[1],"lat":node[2]}
                # Reference only: direction in this record is drawing order, NOT legal direction.
                self.edges.append({"id":f"w{way_id}:{i}:{j}","from":u[0],"to":v[0],"meters":round(meters,3),
                    "maxHeightM":0,"maxWidthM":0,"maxWeightT":0,"maxAxles":1,
                    "truckVerified":False,"paved":False,"unrestrictedHours":False,
                    "osmWay":str(way_id),"highway":tags["highway"],"surfaceTag":tags.get("surface",""),
                    "onewayTag":tags.get("oneway",""),"ref":tags.get("ref","")})
                if len(self.edges)>MAX_EDGES or len(self.nodes)>20000:
                    raise ValueError("Pilot exceeds Android package limits; reduce bounding box")

    def package(self, uf, sha, generated_at):
        if not self.edges:
            raise ValueError("No road segments in bounding box")
        assert all(not e["truckVerified"] for e in self.edges)
        return {"schema":2,"uf":uf,"referenceOnly":True,"source":SOURCE,"license":LICENSE,
                "generatedAt":generated_at,"sourceSha256":sha,"bbox":self.bbox,
                "nodes":list(self.nodes.values()),"edges":self.edges,"skippedShortSegments":self.skipped}

def main():
    import osmium
    ap=argparse.ArgumentParser()
    ap.add_argument("pbf",type=Path)
    ap.add_argument("output",type=Path)
    ap.add_argument("--uf",required=True,choices=["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"])
    ap.add_argument("--bbox",nargs=4,type=float,required=True)
    a=ap.parse_args()
    west,south,east,north=a.bbox
    if not (-75<=west<east<=-28 and -35<=south<north<=6 and east-west<=0.6 and north-south<=0.6):
        ap.error("Use a small pilot bounding box in Brazil, maximum 0.6 degrees each side")
    graph=Graph(a.bbox)
    class Handler(osmium.SimpleHandler):
        def way(self,w):
            tags=dict(w.tags)
            if tags.get("highway") not in HIGHWAYS:
                return
            points=[(f"n{n.ref}",n.lon,n.lat) if n.location.valid() else None for n in w.nodes]
            graph.add_way(w.id,tags,points)
    Handler().apply_file(str(a.pbf),locations=True)
    with a.pbf.open("rb") as f:
        sha=hashlib.file_digest(f,"sha256").hexdigest()
    pkg=graph.package(a.uf,sha,datetime.date.today().isoformat())
    encoded=json.dumps(pkg,ensure_ascii=False,separators=(",",":")).encode()
    if len(encoded)>5_000_000:
        raise ValueError("Package exceeds 5 MB; reduce bounding box")
    a.output.parent.mkdir(parents=True,exist_ok=True)
    a.output.write_bytes(encoded)
    print(json.dumps({"uf":a.uf,"nodes":len(graph.nodes),"edges":len(graph.edges),"bytes":len(encoded),"referenceOnly":True,"sourceSha256":sha}))
if __name__=="__main__":
    main()
