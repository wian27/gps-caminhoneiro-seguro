package com.gpscaminhoneiroseguro

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.*
import org.json.JSONObject
import java.io.File

/** Experimental offline planning: no fabricated graph, no navigation instructions. */
class NativeOfflineActivity:Activity(){
    private lateinit var status:TextView
    private lateinit var origin:EditText
    private lateinit var destination:EditText
    private var graph:List<NativeOfflineRouter.Edge> = emptyList()
    private val file by lazy{File(filesDir,"native_verified_graph.json")}
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        val root=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(24,24,24,24)}
        fun label(s:String)=TextView(this).apply{text=s;textSize=16f;setPadding(0,8,0,8);root.addView(this)}
        label("Planejamento offline experimental")
        label("Importe apenas um pacote rodoviário revisado e autorizado. O cálculo é local, por identificadores dos nós. Não é navegação real nem certificação de acesso para caminhões.")
        status=label("Nenhum pacote disponível.")
        root.addView(Button(this).apply{text="Importar pacote JSON";setOnClickListener{startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply{type="application/json";addCategory(Intent.CATEGORY_OPENABLE)},41)}})
        origin=EditText(this).apply{hint="Identificador do nó de origem";root.addView(this)}
        destination=EditText(this).apply{hint="Identificador do nó de destino";root.addView(this)}
        root.addView(Button(this).apply{text="Calcular offline";setOnClickListener{calculate()}})
        root.addView(Button(this).apply{text="Remover pacote";setOnClickListener{file.delete();graph=emptyList();status.text="Nenhum pacote disponível."}})
        setContentView(ScrollView(this).apply{addView(root)})
        if(file.exists())load()
    }
    private fun parse(data:String):List<NativeOfflineRouter.Edge>{
        val json=JSONObject(data);require(json.getInt("schema")==1)
        require(json.getString("source").isNotBlank())
        val arr=json.getJSONArray("edges");require(arr.length() in 1..20000)
        return (0 until arr.length()).map{i->
            val x=arr.getJSONObject(i)
            NativeOfflineRouter.Edge(x.getString("from"),x.getString("to"),x.getDouble("meters"),
                x.getDouble("maxHeightM"),x.getDouble("maxWidthM"),x.getDouble("maxWeightT"),
                x.getBoolean("truckVerified"),x.getBoolean("paved")).also{e->
                require(e.from.isNotBlank()&&e.to.isNotBlank()&&e.from.length<=100&&e.to.length<=100&&e.meters.isFinite()&&e.meters>0)
            }
        }
    }
    private fun load(){runCatching{graph=parse(file.readText());status.text="Pacote local: ${graph.size} trechos. Origem e destino são IDs dos nós."}.onFailure{graph=emptyList();status.text="Pacote inválido."}}
    @Deprecated("Activity result API")
    override fun onActivityResult(request:Int,result:Int,data:Intent?){
        super.onActivityResult(request,result,data)
        if(request!=41||result!=RESULT_OK)return
        val uri=data?.data?:return
        runCatching{
            val bytes=contentResolver.openInputStream(uri)?.use{input->
                val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192)
                while(true){val n=input.read(buf);if(n<0)break;require(out.size()+n<=5_000_000);out.write(buf,0,n)}
                out.toByteArray()
            }?:error("Arquivo indisponível")
            val str=bytes.toString(Charsets.UTF_8);parse(str);file.writeText(str);load()
        }.onFailure{status.text="Importação recusada: pacote inválido ou maior que 5 MB."}
    }
    private fun calculate(){
        val profile=NativeTruckProfile.load(this)?:run{status.text="Configure o perfil do caminhão primeiro.";return}
        val a=origin.text.toString().trim();val b=destination.text.toString().trim()
        if(graph.isEmpty()||a==b||a.isEmpty()||b.isEmpty()||graph.none{it.from==a}||graph.none{it.to==b}){status.text="Selecione um pacote e dois nós distintos válidos.";return}
        val r=NativeOfflineRouter.route(a,b,graph,NativeOfflineRouter.Truck(profile.height,profile.width,profile.weight),profile.avoidDirt)
        status.text=if(r==null)"Nenhuma rota compatível nos dados locais. Não prossiga com base neste teste." else
            "Resultado experimental: %.1f km • %d nós. Não verifica horários, eixos ou condições atuais; não use como instrução de direção.".format(r.meters/1000,r.nodes.size)
    }
}
