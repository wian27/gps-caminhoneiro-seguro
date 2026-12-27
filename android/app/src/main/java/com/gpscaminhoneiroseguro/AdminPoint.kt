package com.gpscaminhoneiroseguro

import com.google.firebase.firestore.GeoPoint
import java.util.Locale

/** Road form keys and units match adminRoadForm in the web client. */
internal data class AdminPoint(val type:String,val point:RoadPoint,val fields:Map<String,String>) {
    val collection get()=when(type) {
        "fuel" -> "fuel_stations"
        "viaduto" -> "road_clearances"
        "dirt","mountain_pass" -> "road_segments"
        else -> "road_restrictions"
    }
    private fun value(k:String)=fields[k].orEmpty().trim()
    fun record(uid:String,stamp:Any):Map<String,Any> {
        require(uid.isNotBlank() && type in types){"Selecione um tipo de ponto."}
        val name=value("name")
        require(name.length in 1..120){"Informe o nome do ponto."}
        val state=value("state_code").uppercase(Locale.ROOT)
        require(state.isEmpty() || state in states){"Confira a UF."}
        val pos=GeoPoint(point.lat,point.lon)
        val data=mutableMapOf<String,Any>("name" to name,"state_code" to state,"verification_status" to "verified",
            "created_by" to uid,"created_at" to stamp,"updated_at" to stamp)
        if(type=="truck_gate" || type in facilities) {
            require(value("city").isNotEmpty() && state in states){"Informe o município e a UF da portaria."}
            require(point.lat in -34.0..6.0 && point.lon in -74.0..-28.0){"Confira a localização da portaria no Brasil."}
        }
        // Manual fuel stations must use only the fields allowed in fuel_stations.
        if(type=="fuel") {
            require(value("city").length<=80){"Confira o município."}
            data["city"]=value("city")
            data["location"]=pos
            return data
        }
        for((k,max) in sizes) {
            require(value(k).length<=max){"Texto muito longo."}
            data[k]=value(k)
        }
        fun number(k:String,required:Boolean=false,whole:Boolean=false,max:Double=Double.MAX_VALUE) {
            val raw=value(k)
            if(!required && raw.isEmpty())return
            val n=raw.replace(',','.').toDoubleOrNull()
            require(n!=null && n.isFinite() && n>0 && n<=max && (!whole || n%1.0==0.0)){
                "Confira o campo ${labels[k]}."
            }
            data[k]=if(whole)n.toInt() else n
        }
        if(collection=="road_segments") {
            val lat=value("end_lat").replace(',','.').toDoubleOrNull()
            val lon=value("end_lon").replace(',','.').toDoubleOrNull()
            require(lat!=null && lat in -85.0..85.0 && lon!=null && lon in -180.0..180.0){"Confira o fim do trecho."}
            val end=GeoPoint(lat,lon)
            require(pos!=end){"O início e o fim precisam ser diferentes."}
            data["start_location"]=pos
            data["end_location"]=end
            data["geometry"]=listOf(pos,end)
            data["surface"]=if(type=="dirt")"unpaved" else "mountain"
            if(type=="mountain_pass")data["record_type"]=type
            return data
        }
        data["location"]=pos
        when(type) {
            "viaduto" -> {
                number("clearance_height_m",true)
                number("clearance_width_m")
            }
            "radar","speed_bump" -> {
                data["alert_type"]=type
                if(type=="radar" && value("direction").isNotEmpty()) {
                    require(value("direction") in directions){"Confira o sentido do radar."}
                    data["direction"]=value("direction")
                }
                number("speed_limit_kmh",type=="radar",true,200.0)
            }
            "restriction" -> {
                val vehicle=value("restricted_vehicle_type")
                require(vehicle in vehicles.keys){"Selecione um tipo de veículo."}
                if(vehicle.isNotEmpty())data["restricted_vehicle_type"]=vehicle
                number("restricted_axles",whole=true,max=20.0)
                require(data["restricted_axles"]!=1){"Informe de 2 a 20 eixos."}
                for(k in listOf("restricted_pbtc_above_t","max_height_m","max_width_m","max_length_m"))number(k)
                val times=listOf("blocked_hours_start","blocked_hours_end")
                if(times.any { value(it).isNotEmpty() })for(k in times) {
                    require(value(k).matches(Regex("""(?:[01]\d|2[0-3]):[0-5]\d"""))){"Preencha os dois horários no formato HH:mm."}
                    data[k]=value(k)
                }
                require(specific(type).any { it in data }){"Informe ao menos um critério de restrição."}
            }
            "toll" -> {
                data["record_type"]=type
                val prices=mutableMapOf<String,Double>()
                for(i in 2..9) {
                    val raw=value("price_$i")
                    if(raw.isEmpty())continue
                    val n=raw.replace(',','.').toDoubleOrNull()
                    require(n!=null && n.isFinite() && n>=0){"Confira a tarifa de $i eixos."}
                    prices[i.toString()]=n
                }
                if(prices.isNotEmpty())data["toll_price_by_axle"]=prices
            }
            in facilities -> {
                data["record_type"]="truck_gate"
                data["facility_type"]=type
                val description=listOf(facilities.getValue(type),value("description")).filter { it.isNotBlank() }.joinToString(" • ")
                require(description.length<=500){"Encurte a descrição."}
                data["description"]=description
            }
            else -> data["record_type"]=type
        }
        return data
    }

    fun audit(record:Map<String,Any>,id:String,actor:String,email:String):Map<String,Any> {
        val log=mutableMapOf<String,Any>("action" to "insert","actor_uid" to record.getValue("created_by"),
            "actor_name" to actor.take(120),"actor_email" to email.take(254),"record_type" to (if(type in facilities)"truck_gate" else type),
            "entity_collection" to collection,"record_id" to id,"record_name" to record.getValue("name"),
            "created_at" to record.getValue("created_at"),"location" to (record["location"]?:record.getValue("start_location")))
        for(k in listOf("road_name","city","km","state_code","end_location"))record[k]?.let { log[k]=it }
        return log
    }

    companion object {
        val facilities=mapOf("farm" to "Fazenda","warehouse" to "Armazém / Silo","mill" to "Usina")
        val types=linkedMapOf("fuel" to "Posto de combustível","truck_gate" to "Portaria de carga ou descarga",
            *facilities.toList().toTypedArray(),
            "radar" to "Radar fixo","speed_bump" to "Lombada","viaduto" to "Viaduto",
            "restriction" to "Restrição rodoviária","toll" to "Pedágio","dirt" to "Trecho sem pavimento",
            "mountain_pass" to "Trecho de serra","police_base" to "Base policial","weigh_station" to "Balança fixa",
            "restaurant" to "Restaurante","snack_bar" to "Lanchonete","cabana" to "Cabana",
            "dealership" to "Concessionária","tire_shop" to "Borracharia","truck_workshop" to "Oficina para caminhões",
            "auto_electrician" to "Autoelétrico","truck_accessories" to "Acessórios","road_support_base" to "Base de apoio",
            "parking" to "Estacionamento")
        val compass=listOf("Norte","Nordeste","Leste","Sudeste","Sul","Sudoeste","Oeste","Noroeste")
        val directions=listOf("","Ambos os sentidos")+compass
        val states="AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(' ')
        val vehicles=linkedMapOf("" to "Sem filtro de tipo","all" to "Todos os caminhões","rigid" to "Rígido","articulated" to "Articulado")
        val sizes=mapOf("road_name" to 60,"km" to 24,"city" to 80,"description" to 500,"source_url" to 500)
        val labels=mapOf("name" to "Nome do ponto","road_name" to "Rodovia","km" to "Km","city" to "Município",
            "state_code" to "UF","description" to "Descrição","source_url" to "Fonte da informação",
            "direction" to "Sentido fiscalizado • confira antes de publicar",
            "speed_limit_kmh" to "Limite para caminhões e carretas (km/h)","clearance_height_m" to "Altura livre (m)",
            "clearance_width_m" to "Largura livre (m)","max_height_m" to "Altura máxima (m)",
            "max_width_m" to "Largura máxima (m)","max_length_m" to "Comprimento máximo (m)",
            "restricted_vehicle_type" to "Tipo restrito","restricted_axles" to "Eixos restritos",
            "restricted_pbtc_above_t" to "PBTC acima de (t)","blocked_hours_start" to "Bloqueio de (HH:mm)",
            "blocked_hours_end" to "Até (HH:mm)","end_lat" to "Latitude final","end_lon" to "Longitude final")+
            (2..9).associate { "price_$it" to "Tarifa para $it eixos (R$)" }
        fun specific(type:String)=when(type) {
            "radar" -> listOf("speed_limit_kmh","direction")
            "speed_bump" -> listOf("speed_limit_kmh")
            "viaduto" -> listOf("clearance_height_m","clearance_width_m")
            "restriction" -> listOf("restricted_vehicle_type","restricted_axles","restricted_pbtc_above_t",
                "max_height_m","max_width_m","max_length_m","blocked_hours_start","blocked_hours_end")
            "dirt","mountain_pass" -> listOf("end_lat","end_lon")
            "toll" -> (2..9).map { "price_$it" }
            else -> emptyList()
        }
    }
}
