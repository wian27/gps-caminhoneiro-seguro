const {test,expect}=require('@playwright/test');
const {create}=require('../limites-ufs.js');
const codes=[11,12,13,14,15,16,17,21,22,23,24,25,26,27,28,29,31,32,33,35,41,42,43,50,51,52,53];
function fixture(){
 return create({features:codes.map((code,i)=>{
 const x=code===50?-52:code===35?-51:100+i*2;
 const y=-20;
 return {properties:{codarea:String(code)},geometry:{type:'Polygon',coordinates:[[[x,y],[x+1,y],[x+1,y+1],[x,y+1],[x,y]]]}};
 })});
}
test('state lookup includes both states on shared boundary',()=>{
 const geo=fixture();
 expect(geo.estadosNoPonto(-51.5,-19.5)).toEqual(['MS']);
 expect(geo.estadosNoPonto(-51,-19.5).sort()).toEqual(['MS','SP']);
 expect(geo.estadosNoPonto(0,0)).toEqual([]);
});
test('route candidates include states crossed between vertices',()=>{
 const result=fixture().estadosNaRota([[-52.5,-19.5],[-49.5,-19.5]]);
 expect(result.ufs).toEqual(['MS','SP']);
 expect(result.coberturaConfirmada).toBe(false);
});
test('incomplete boundaries are rejected',()=>{
 expect(()=>create({features:[]})).toThrow('Malha estadual incompleta');
});
