package com.gpscaminhoneiroseguro
import org.junit.Test
import org.junit.Assert.*
class NativeGuidanceTest {
    private val p=NativeTruckProfile("Carreta",4.4,2.6,57.0,7,80,true,length=25.0,hazardous=false)
    private fun l(id:String,a:String,b:String,ax:Int=9,h:Boolean=true)=NativeGuidance.Link(id,NativeOfflineRouter.Edge(a,b,100.0,5.0,3.0,70.0,true,true),ax,h,30.0,null,false,"all",unrestrictedAxleLoad=true)
    @Test fun filtersAndReroutes(){
        val a=l("a","A","B");val b=l("b","B","C");val c=l("c","D","B")
        val links=listOf(a,b,c,l("x","A","C",5),l("y","A","C",9,false))
        assertEquals(listOf(a,b),NativeGuidance.plan("A","C",links,p)?.links)
        assertEquals(listOf(c,b),NativeGuidance.recalculate(c,"C",links,p)?.links)
        assertNull(NativeGuidance.recalculate(links[3],"C",links,p))
    }
    @Test fun directionAndProgress(){
        val a=l("a","A","B");val b=l("b","B","C")
        val nodes=listOf(NativeGuidance.Node("A",-16.0,-49.0),NativeGuidance.Node("B",-15.999,-49.0),NativeGuidance.Node("C",-15.999,-48.999)).associateBy{it.id}
        val f=NativeGuidance.Fix(-15.9995,-49.0,0.0,5.0)
        assertEquals(a,NativeGuidance.match(f,listOf(a,b),nodes))
        val pr=NativeGuidance.progress(f,NativeGuidance.Plan(listOf(a,b),200.0),a,nodes)!!
        assertEquals("Conversão à direita",pr.instruction)
        assertEquals(50.0,pr.distance,1.0)
    }
}
