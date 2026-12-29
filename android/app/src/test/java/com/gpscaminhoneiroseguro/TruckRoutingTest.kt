package com.gpscaminhoneiroseguro

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class TruckRoutingTest {
    private val truck=NativeTruckProfile("Bitrem",4.4,2.6,57.0,7,80,true,"Nome privado",25.0,0.15,false)
    private fun point(n:Int)=RoadPoint(-25+n*0.001,-49.0)
    private val stops=listOf(TripStop("Origem",point(0)),TripStop("Destino",point(2)))
    private val response="""{"trip":{"status":0,"language":"pt-BR","units":"kilometers",
        "summary":{"time":30.0,"length":0.222},"legs":[{"shape":"~b{tn@~bvm|Ao}@?o}@?",
        "maneuvers":[{"travel_type":"truck","travel_mode":"drive","begin_shape_index":0,"end_shape_index":1,"instruction":"Siga"},
        {"travel_type":"truck","travel_mode":"drive","begin_shape_index":1,"end_shape_index":2,"instruction":"Vire à direita"},
        {"travel_type":"truck","travel_mode":"drive","begin_shape_index":2,"end_shape_index":2,"instruction":"Chegou"}]}]}}"""
    private fun route()=TruckRouting.parse(response,stops,truck,0).single()
    @Test fun rodotremPbtcKgAndTonnesUseExactlyTheSameTruckWeight() {
        val tonnes=PbtcInput.parse("74000",true).tonnes!!
        assertEquals(74.0,tonnes,0.0)
        assertEquals(74.0,PbtcInput.parse("74",false).tonnes!!,0.0)
        assertEquals(74.5,PbtcInput.parse("74,5",false).tonnes!!,0.0)
        assertNull(PbtcInput.parse("74000",false).tonnes)
        assertEquals(74.0,PbtcInput.parse("74000",false).suggestedKg!!,0.0)
        assertNotNull(PbtcInput.parse("110000",true).error)
        assertNotNull(PbtcInput.parse("74",true).error)
        val rodotrem=NativeTruckProfile("Rodotrem",3.0,2.80,tonnes,9,88,true,"DAF XF530",26.0,0.5,false)
        assertTrue(rodotrem.valid())
        assertNull(rodotrem.routingProblem())
        assertEquals(74.0,TruckRouting.truckOptions(rodotrem).getJSONObject("costing_options").getJSONObject("truck").getDouble("weight"),0.0)
        assertEquals(74.0,rodotrem.sharedFields()["pbtc_t"] as Double,0.0)
        assertEquals("weight",rodotrem.copy(weight=74000.0).invalidField())
        assertNotNull(rodotrem.copy(weight=74000.0).routingProblem())
    }
    @Test fun allTruckParametersAndOnlyTruck() {
        val request=TruckRouting.body(stops,truck.copy(hazardous=true),359.9)
        assertEquals("truck",request.getString("costing"))
        assertFalse(request.toString().contains("Nome privado"))
        assertEquals(0,request.getJSONArray("locations").getJSONObject(0).getInt("heading"))
        val opts=request.getJSONObject("costing_options").getJSONObject("truck")
        assertEquals(4.55,opts.getDouble("height"),0.0)
        assertEquals(25.0,opts.getDouble("length"),0.0)
        assertEquals(2.6,opts.getDouble("width"),0.0)
        assertEquals(57.0,opts.getDouble("weight"),0.0)
        assertEquals(0.8,opts.getDouble("use_truck_route"),0.0)
        assertEquals(2.0,opts.getDouble("low_class_factor"),0.0)
        assertEquals(0.0,opts.getDouble("use_living_streets"),0.0)
        assertEquals(0.0,opts.getDouble("use_tracks"),0.0)
        assertEquals(43200,opts.getInt("hgv_no_access_penalty"))
        assertFalse(opts.has("axle_load"))
        assertEquals(7,opts.getInt("axle_count"))
        assertEquals(80,opts.getInt("top_speed"))
        assertTrue(opts.getBoolean("hazmat") && opts.getBoolean("exclude_unpaved"))
        assertEquals(4.5,truck.copy(margin=0.0).routingHeight,0.0)
    }
    @Test fun brazilianHighwayReferencesAreNormalizedFromActualManeuverNames() {
        assertEquals(setOf("SP-320","BR-153"),TruckRouting.roadRefs(listOf("sp320", "SP 320 / BR-153", "Rua 123", "AB-123")))
        val raw=JSONObject(response)
        val maneuver=raw.getJSONObject("trip").getJSONArray("legs").getJSONObject(0).getJSONArray("maneuvers").getJSONObject(0)
        maneuver.put("street_names",org.json.JSONArray().put("SP 320"))
        val parsed=TruckRouting.parse(raw.toString(),stops,truck,0).single()
        assertEquals(setOf("SP-320"),parsed.guidance!!.legs.first().turns.first().roadRefs)
        assertTrue(parsed.guidance!!.legs.first().turns.first().namedRoad)
    }

    @Test fun rioPretoParanaibaStandardTruckCostWinsOverUrbanShortcut() {
        // Recorded public-city-centre queries, 29 Dec 2026, same 57 t/7 axle profile.
        // Offline regression: no public routing service calls in the test.
        val tripStops=listOf(TripStop("São José do Rio Preto",RoadPoint(-20.8113003,-49.3758011)),
            TripStop("Paranaíba",RoadPoint(-19.6746006,-51.1908989)))
        fun load(name:String,shortest:Boolean):NativeRoute {
            val raw=javaClass.getResourceAsStream("/routing/rio-preto-paranaiba-$name.json")!!
                .bufferedReader().use { it.readText() }
            return TruckRouting.parse(raw,tripStops,truck,0,shortestQuery=shortest).single()
        }
        val standard=load("standard",false)
        val shorter=load("shortest",true)
        val routes=CurveFilter.advise(listOf(shorter,standard))
        assertTrue(shorter.meters<standard.meters)
        assertTrue(shorter.seconds!!>standard.seconds!!)
        assertTrue(routes[0].curvePenalty<routes[1].curvePenalty)
        assertEquals(1,CurveFilter.preferredIndex(routes))
        assertEquals(0,CurveFilter.preferredIndex(listOf(routes[0])))
        assertEquals(0,CurveFilter.preferredIndex(listOf(routes[0],routes[1].copy(routerWarning=true))))
        assertEquals(0,CurveFilter.preferredIndex(listOf(routes[0],routes[1].copy(
            bends=listOf(CurveFilter.Finding(CurveFilter.Risk.REVERSAL,50.0,180,1))))))
    }

    @Test fun shorterSearchPreservesAllTruckConstraints() {
        val normal=TruckRouting.body(stops,truck)
        val shorter=TruckRouting.body(stops,truck,shortest=true)
        assertEquals("truck",shorter.getString("costing"))
        assertEquals(2,normal.getInt("alternates"))
        assertEquals(2,shorter.getInt("alternates"))
        val options=shorter.getJSONObject("costing_options").getJSONObject("truck")
        assertEquals(true,options.remove("shortest"))
        assertEquals(normal.getJSONObject("costing_options").toString(),shorter.getJSONObject("costing_options").toString())
        assertEquals(normal.getJSONArray("locations").toString(),shorter.getJSONArray("locations").toString())
        assertEquals(normal.getJSONObject("date_time").toString(),shorter.getJSONObject("date_time").toString())
    }
    @Test fun compareAllRoutesByDistanceEvenIfStandardAlreadyHasAlternates() {
        val main=route()
        fun variant(n:Int,meters:Double,seconds:Double)=main.copy(
            path=listOf(point(0),RoadPoint(-24.999,-49.0+0.0001*n),point(2)),
            meters=meters,seconds=seconds)
        val faster=variant(1,260.0,20.0)
        val third=variant(2,280.0,18.0)
        val fourth=variant(3,300.0,25.0)
        val calls=mutableListOf<Boolean>()
        val routes=TruckRouting.compare { shortest ->
            calls.add(shortest)
            if(shortest)listOf(main,faster) else listOf(fourth,third,faster)
        }
        assertEquals(listOf(false,true),calls)
        assertEquals(listOf(main,faster,third,fourth),routes)
    }
    @Test fun keepValidRoutesWhenAnotherQueryFailsOrHasNoMatch() {
        val main=route()
        assertEquals(listOf(main),TruckRouting.compare { listOf(main) })
        for(failed in listOf(false,true)) {
            assertEquals(listOf(main),TruckRouting.compare { if(it==failed)throw java.io.IOException() else listOf(main) })
            assertEquals(listOf(main),TruckRouting.compare { if(it==failed)emptyList() else listOf(main) })
        }
        assertTrue(TruckRouting.compare { emptyList() }.isEmpty())
    }
    @Test fun shortestAndStandardKeepStopsAndTruckLimits() {
        val via=TripStop("Via",point(1))
        val legs=listOf(stops.first(),via,stops.last())
        val requests=mutableListOf<JSONObject>()
        TruckRouting.compare { shortest ->
            requests.add(TruckRouting.body(legs,truck,shortest=shortest))
            emptyList()
        }
        assertEquals(2,requests.size)
        for((i,req) in requests.withIndex()) {
            assertEquals(3,req.getJSONArray("locations").length())
            assertEquals(via.point.lat,req.getJSONArray("locations").getJSONObject(1).getDouble("lat"),0.0)
            val settings=req.getJSONObject("costing_options").getJSONObject("truck")
            assertEquals(i==1,settings.optBoolean("shortest"))
            assertFalse(settings.has("axle_load"))
        }
    }
    @Test fun rejectsMissingOrUnsupportedDataBeforeNetwork() {
        for(p in listOf(truck.copy(length=null),truck.copy(weight=0.0),
            truck.copy(hazardous=null),truck.copy(kind="Outro"),truck.copy(speed=141),
            truck.copy(weight=110.0),truck.copy(kind="Carro"))) {
            assertTrue(runCatching { TruckRouting.body(stops,p) }.isFailure)
        }
    }
    @Test fun warningsRetainValidTruckGeometry() {
        for(nested in listOf(false,true)) {
            val raw=JSONObject(response)
            (if(nested)raw.getJSONObject("trip") else raw).put("warnings",org.json.JSONArray().put("clamped"))
            val option=TruckRouting.parse(raw.toString(),stops,truck,0).first()
            assertNotNull(option.caution)
            assertEquals(route().path,option.path)
        }
    }
    @Test fun invalidGeometryMissingLegAndCarAreRejected() {
        assertEquals(3,route().path.size)
        assertNull(NativeRoute.decode(route().encode()).guidance)
        assertTrue(TruckRouting.parse(response,stops+stops.first(),truck,0).isEmpty())
        for(raw in listOf(response.replaceFirst("truck","car"),response.replace("~b{tn","!"),
            response.replace("0.222","45.0"),response.replace("pt-BR","en-US"),
            response.replaceFirst("1,\"end_shape_index\"", "0,\"end_shape_index\""),
            """{"code":"Ok","routes":[]}""")) {
            assertTrue(TruckRouting.parse(raw,stops,truck,0).isEmpty())
        }
    }
    @Test fun checksSharedRestrictionsAtRouteAndEndPoints() {
        fun blocked(extra:String):Boolean {
            val row=JSONObject("""{"latitude":-24.999,"longitude":-49,"record_type":"restriction",$extra}""")
            val record=RoadCatalog.record("road",row)!!
            return TruckSafety.conflict(route(),listOf(record),1000)!=null
        }
        assertTrue(blocked(""""restricted_vehicle_type":"articulated","restricted_axles":7,"restricted_pbtc_above_t":56"""))
        assertFalse(blocked(""""restricted_pbtc_above_t":57"""))
        assertTrue(blocked(""""max_axle_load_t":10"""))
        assertTrue(blocked(""""max_weight_t":56"""))
        assertFalse(blocked(""""restricted_vehicle_type":"rigid""""))
        assertFalse(blocked(""""restricted_axles":8"""))
        assertFalse(blocked(""""restricted_axles":7,"valid_until":900"""))
        val low=RoadCatalog.record("clearance",JSONObject("""{"latitude":-23,"longitude":-49,
            "end_location":{"latitude":-24.999,"longitude":-49},"clearance_height_m":4.54}"""))!!
        assertNotNull(TruckSafety.conflict(route(),listOf(low),1000))
        assertNull(TruckSafety.conflict(route(),listOf(low.copy(row=JSONObject().put("clearance_height_m",4.54))),1000))
    }
    @Test fun offlineRequiresExplicitTruckLimits() {
        val e=NativeOfflineRouter.Edge("a","b",100.0,4.6,2.7,60.0,true,true)
        val link=NativeGuidance.Link("e",e,7,true,25.0,null,false,"articulated",unrestrictedAxleLoad=true)
        assertNotNull(NativeGuidance.plan("a","b",listOf(link),truck))
        for(invalid in listOf(link.copy(maxLengthM=null),link.copy(maxLengthM=24.9),
            link.copy(unrestrictedAxleLoad=false),link.copy(maxAxleLoadT=9.9),link.copy(maxAxles=6),link.copy(vehicleType="rigid")))
            assertNull(NativeGuidance.plan("a","b",listOf(invalid),truck))
        assertNull(NativeGuidance.plan("a","b",listOf(link),truck.copy(hazardous=true)))
    }

    private fun fix(time:Long,n:Int=0,heading:Double=0.0)=TruckFix(point(n),heading,15.0,5.0,time)
    @Test fun remainingTripSurvivesGpsLossWithoutResettingToTheOrigin() {
        val nav=TruckNavigator(route())
        assertEquals(TripEstimate.State.TOTAL,nav.estimate(0).state)
        val start=nav.update(fix(1000),1000).panel!!
        val next=nav.update(fix(4000,1),4000).panel!!
        val progress=nav.estimate(4000)
        assertTrue(progress.meters<start.leftMeters)
        assertTrue(progress.seconds!!<start.seconds)
        assertEquals(next.remaining,progress.distance)
        assertEquals(next.duration,progress.duration)
        assertEquals(TripEstimate.State.LIVE,progress.state)
        assertEquals(TripEstimate.State.LAST,nav.estimate(9001).state)
        nav.update(fix(5000,1).copy(speed=0.0),5000)
        assertEquals(progress,nav.estimate(5000))
        nav.update(fix(7000,2),7000)
        assertEquals(TripEstimate(0.0,0.0,TripEstimate.State.ARRIVED),nav.estimate(8000))
    }

    @Test fun compactTripFormatsDistanceAndTimeToDestination() {
        val estimate=TripEstimate(374500.0,26700.0,TripEstimate.State.LIVE)
        assertEquals("374,5 km",estimate.distance)
        assertEquals("7h25",estimate.duration)
        assertNull(estimate.caption(RouteLanguage.PT))
        assertEquals("—",estimate.copy(seconds=null).duration)
        assertEquals("Última estimativa",estimate.copy(state=TripEstimate.State.LAST).caption(RouteLanguage.PT))
        assertEquals("Total da rota",estimate.copy(state=TripEstimate.State.TOTAL).caption(RouteLanguage.PT))
    }

    @Test fun parkedStartSpeaksTheDisplayedTurnOnceAndHoldsPosition() {
        val nav=TruckNavigator(route())
        val stopped=fix(1000).copy(heading=null,speed=0.0)
        val first=nav.update(stopped,1000)
        assertEquals("111 m",first.panel!!.turnDistance)
        assertEquals("Em 111 metros. Vire à direita",first.voice)
        nav.confirmVoice(first)
        val jitter=nav.update(stopped.copy(time=2000,point=RoadPoint(-24.99994,-49.0)),2000)
        assertEquals(first.panel,jitter.panel)
        assertNull(jitter.voice)
        assertNull(nav.update(fix(3000,heading=180.0),3000).panel)
        assertNull(nav.update(stopped.copy(time=4000),4000).panel)
        assertNull(nav.update(fix(5000).copy(heading=null),5000).voice)
    }
    @Test fun stoppingAtTheDestinationAfterMovingStillAnnouncesArrival() {
        val nav=TruckNavigator(route())
        nav.update(fix(1000),1000)
        nav.update(fix(6000).copy(point=RoadPoint(-24.99830,-49.0)),6000)
        val arrival=nav.update(fix(9000,2).copy(speed=0.0,heading=null),9000)
        assertTrue(arrival.arrived)
        assertTrue(arrival.voice!!.contains("Chegada"))
    }
    @Test fun announcesDistantFirstTurnAndRetriesInApproachBands() {
        val base=route()
        val nav=TruckNavigator(base.copy(path=listOf(point(0),point(20),point(21)),
            guidance=base.guidance!!.copy(distances=doubleArrayOf(0.0,2224.0,2335.0))))
        val start=nav.update(fix(1000).copy(speed=0.0,heading=null),1000)
        assertEquals("Em 2,2 quilômetros. Vire à direita",start.voice)
        assertEquals("2,2 km",start.panel!!.turnDistance)
        nav.confirmVoice(start)
        assertNull(nav.update(fix(2000),2000).voice)
        assertNotNull(nav.update(fix(25000,8),25000).voice)
    }
    @Test fun dirtProximityWarnsAndDoesNotHideBridgeOrWeightLimits() {
        val dirt=RoadRecord("ws-segments",point(1),"GO","Terra","",JSONObject().put("surface","unpaved"))
        val result=TruckSafety.review(route(),listOf(dirt),1000)
        assertTrue(result.unpaved)
        assertNull(result.conflict)
        for((key,limit) in listOf("max_height_m" to 3.0,"max_weight_t" to 25.0)) {
            val bridge=dirt.copy(name="Ponte",row=JSONObject().put(key,limit))
            assertTrue(TruckSafety.review(route(),listOf(dirt,bridge),1000).conflict!!.contains("Ponte"))
        }
    }
    @Test fun plannedArrowSkipsDuplicateVertices() {
        val base=route()
        assertEquals(0f,base.courseFrom(0)!!,0.01f)
        val east=base.copy(path=listOf(point(0),point(0),RoadPoint(-25.0,-48.999)))
        assertEquals(90f,east.courseFrom(0)!!,0.01f)
        assertNull(east.courseFrom(2))
    }

    @Test fun noSpeechForUnreliableFixesAndNoDuplicates() {
        val nav=TruckNavigator(route())
        assertNull(nav.update(fix(0),6000).voice)
        assertNull(nav.update(fix(1000).copy(accuracy=21.0),1000).voice)
        assertNull(nav.update(fix(2000,1).copy(speed=0.0),2000).voice)
        assertNull(nav.update(fix(3000,heading=180.0),3000).voice)
        val accepted=nav.update(fix(4000),4000)
        assertTrue(accepted.voice!!.contains("direita"))
        nav.confirmVoice(accepted)
        assertNull(nav.update(fix(5000),5000).voice)
        assertFalse(nav.update(fix(6000,2),6000).arrived)
    }
    @Test fun voiceUsesNewDistanceIfAndroidWasNotReady() {
        val nav=TruckNavigator(route())
        val initial=nav.update(fix(1000),1000)
        assertEquals("Em 111 metros. Vire à direita",initial.voice)
        val retry=nav.update(fix(2000).copy(point=RoadPoint(-24.99994,-49.0)),2000)
        assertEquals("Em 105 metros. Vire à direita",retry.voice)
        nav.confirmVoice(retry)
        assertNull(nav.update(fix(3000).copy(point=RoadPoint(-24.99993,-49.0)),3000).voice)
        assertNotNull(nav.update(fix(4000).copy(point=RoadPoint(-24.9995,-49.0)),4000).voice)
    }
    @Test fun miniDirectionsUseTurnDistanceAndKeepTheSide() {
        val data=TruckPanelData(10,320.0,"Vire à direita para BR-364",45000.0,3200.0)
        assertEquals("320 m",data.turnDistance)
        assertEquals("Vire à direita",data.compactTurn(RouteLanguage.PT))
        assertEquals("Vire à esquerda",data.copy(type=15).compactTurn(RouteLanguage.PT))
        assertEquals("1,2 km",data.copy(turnMeters=1200.0).turnDistance)
        assertEquals(TruckSymbol.RETURN_LEFT,data.copy(type=13).symbol)
        assertEquals(TruckSymbol.RETURN_RIGHT,data.copy(type=12).symbol)
        assertEquals("Faça o retorno",data.copy(type=13).compactTurn(RouteLanguage.PT))
        assertEquals("Rotatória • 3ª saída",data.copy(type=26,exitNumber=3).compactTurn(RouteLanguage.PT))
        assertEquals("Turn right",data.compactTurn(RouteLanguage.EN))
        assertEquals("Gire a la derecha",data.compactTurn(RouteLanguage.ES))
    }
    @Test fun confirmedDeviationRequiresConsecutiveAccurateFixes() {
        val nav=TruckNavigator(route())
        val away=RoadPoint(-25.0,-49.002)
        fun update(t:Long)=nav.update(fix(t).copy(point=away),t)
        assertFalse(update(1000).reroute)
        assertFalse(update(2000).reroute)
        assertFalse(update(2000).reroute)
        assertFalse(update(3000).reroute)
        assertFalse(update(4000).reroute)
        assertTrue(update(5000).reroute)
        assertFalse(nav.update(fix(6000),6000).reroute)
        assertFalse(update(7000).reroute)
    }
    @Test fun rerouteKeepsOnlyUnvisitedStopsAndArrivalIsAnnouncedOnce() {
        val base=route()
        val plan=base.guidance!!
        val next=TruckLeg(2,3,listOf(TruckTurn(2,"Siga"),TruckTurn(3,"Chegou")))
        val end=TripStop("Fim",point(3))
        val nav=TruckNavigator(base.copy(stops=stops+end,path=base.path+end.point,
            guidance=plan.copy(legs=plan.legs+next,distances=plan.distances+333.6)))
        assertEquals(listOf(stops.last(),end),nav.remaining(point(0)).drop(1))
        nav.update(fix(1000),1000)
        nav.update(fix(4000,1),4000)
        assertTrue(nav.update(fix(7000,2),7000).voice!!.contains("Parada"))
        assertEquals(listOf(end),nav.remaining(point(2)).drop(1))
        assertEquals(TripEstimate.State.LIVE,nav.estimate(7000).state)
        assertEquals(111.0,nav.estimate(7000).meters,2.0)
        assertTrue(nav.update(fix(10000,3),10000).arrived)
        assertNull(nav.update(fix(11000,3),11000).voice)
    }
    @Test fun parallelPassesAndStoppedVehicleDoNotTriggerSpeechOrReroute() {
        val base=route()
        val route=base.copy(path=listOf(point(0),point(1),point(0),point(1),point(2)),
            guidance=base.guidance!!.copy(distances=doubleArrayOf(0.0,111.0,222.0,333.0,444.0),
                legs=listOf(TruckLeg(0,4,listOf(TruckTurn(0,"Siga"),TruckTurn(4,"Destino"))))))
        val nav=TruckNavigator(route,0)
        val ambiguous=nav.update(fix(6000),6000)
        assertNull(ambiguous.voice)
        assertTrue(ambiguous.text.contains("próximos"))
        for(t in 7000L..12000L step 1000L) {
            val update=nav.update(fix(t,8).copy(speed=0.0),t)
            assertNull(update.voice)
            assertFalse(update.reroute)
        }
    }
    @Test fun incompletePlanOrWrongModeNeverStartsGuidance() {
        val restored=NativeRoute.decode(route().encode())
        assertTrue(runCatching { TruckNavigator(restored) }.isFailure)
        assertTrue(TruckRouting.parse(response.replace("drive","pedestrian"),stops,truck,0).isEmpty())
    }
}
