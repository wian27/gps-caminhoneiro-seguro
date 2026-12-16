(function(root){
 'use strict';
 const codes={'11':'RO','12':'AC','13':'AM','14':'RR','15':'PA','16':'AP','17':'TO','21':'MA','22':'PI','23':'CE','24':'RN','25':'PB','26':'PE','27':'AL','28':'SE','29':'BA','31':'MG','32':'ES','33':'RJ','35':'SP','41':'PR','42':'SC','43':'RS','50':'MS','51':'MT','52':'GO','53':'DF'};
 function inRing(x,y,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [a,b]=ring[j], [c,d]=ring[i];
   const cross=(x-a)*(d-b)-(y-b)*(c-a);
   if(Math.abs(cross)<1e-10 && x>=Math.min(a,c)&&x<=Math.max(a,c)&&y>=Math.min(b,d)&&y<=Math.max(b,d)) return 2;
   if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside?1:0;
 }
 function inPolygon(x,y,rings){
  const outer=inRing(x,y,rings[0]);
  if(!outer)return false;
  return !rings.slice(1).some(r=>inRing(x,y,r)===1);
 }
 function create(data){
  const features=(data.features||[]).map(f=>({uf:codes[String(f.properties?.codarea)],polygons:f.geometry?.type==='Polygon'?[f.geometry.coordinates]:f.geometry?.type==='MultiPolygon'?f.geometry.coordinates:[]}));
  if(features.length!==27||new Set(features.map(f=>f.uf)).size!==27||features.some(f=>!f.uf||!f.polygons.length))throw new Error('Malha estadual incompleta');
  return {estadosNaRota(coords, margemKm=20){
   if(!Array.isArray(coords)||coords.length<2||coords.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])))return {ufs:[],coberturaConfirmada:false};
   const ufs=new Set();
   // Conservative bounding boxes of each segment expanded by a safety margin.
   for(const f of features){
    for(const p of f.polygons){
     let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
     for(const [x,y] of p[0]){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
     for(let i=1;i<coords.length;i++){
      const [a,b]=coords[i-1],[c,d]=coords[i];
      const dy=Math.max(20,margemKm)/110,dx=dy/Math.max(0.1,Math.cos(Math.max(Math.abs(b),Math.abs(d))*Math.PI/180));
      if(Math.min(a,c)-dx<=maxX&&Math.max(a,c)+dx>=minX&&Math.min(b,d)-dy<=maxY&&Math.max(b,d)+dy>=minY){ufs.add(f.uf);break;}
     }
     if(ufs.has(f.uf))break;
    }
   }
   return {ufs:[...ufs].sort(),coberturaConfirmada:false};
  },estadosNoPonto(lon,lat){
   if(!Number.isFinite(lon)||!Number.isFinite(lat))return [];
   return features.filter(f=>f.polygons.some(p=>inPolygon(lon,lat,p))).map(f=>f.uf);
  }};
 }
 root.LimitesUfs={create};
 if(typeof module!=='undefined')module.exports=root.LimitesUfs;
})(globalThis);
