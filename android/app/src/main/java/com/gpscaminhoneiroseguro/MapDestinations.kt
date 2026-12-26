package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.Dialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.view.Gravity
import android.view.inputmethod.InputMethodManager
import android.view.View
import android.view.WindowManager
import android.widget.*
import androidx.core.widget.doAfterTextChanged
import kotlinx.coroutines.*
import org.json.JSONArray
import kotlin.math.roundToInt

/** Municipal destinations use the same IBGE codes and account partition as the truck planner. */
internal class MapDestinations(private val screen:Activity, private val plan:()->Unit) {
    var localPoints:()->List<RoadRecord> = { emptyList() }
    var focusPoint:(RoadRecord)->Unit = {}
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private val cities=scope.async(Dispatchers.Default,start=CoroutineStart.LAZY) {
        val a=screen.assets.open("municipios.json").bufferedReader().use { JSONArray(it.readText()) }
        (0 until a.length()).map { i ->
            val o=a.getJSONObject(i)
            NativeCityIndex.City(o.getString("codigo_ibge"),o.getString("nome"),o.getString("uf")).apply {
                normalizedName;normalizedLabel
            }
        }
    }
    suspend fun municipalities()=cities.await()
    private var dialog:Dialog?=null
    fun close(){dialog?.dismiss();scope.cancel()}
    private fun dp(n:Int)=(n*screen.resources.displayMetrics.density).roundToInt()
    private fun toast(s:String)=Toast.makeText(screen,s,Toast.LENGTH_SHORT).show()
    private val palette=screen.gpsColors
    private val green=palette.accent
    /** Open a search only after confirmation. Never send GPS, stops or truck parameters. */
    fun companySearch(initial:String) {
        val input=EditText(screen).apply {
            hint="Empresa, cidade e UF"
            setSingleLine()
            setText(initial)
            setSelection(0)
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
        }
        android.app.AlertDialog.Builder(screen)
            .setTitle("Pesquisar empresa no Google Maps")
            .setMessage("O Google receberá o texto da busca. Confirme a portaria de carga e volte ao GPS Seguro para traçar a rota de caminhão.")
            .setView(input)
            .setNegativeButton("Voltar",null)
            .setPositiveButton("Pesquisar"){_,_->
                val query=input.text.toString().trim()
                if(query.isEmpty())return@setPositiveButton toast("Informe o nome da empresa.")
                if(NativePlacesActivity.available(screen)) {
                    NativePlacesActivity.open(screen,query)
                    return@setPositiveButton
                }
                val url=Uri.parse("https://www.google.com/maps/search/").buildUpon()
                    .appendQueryParameter("api","1").appendQueryParameter("query",query).build()
                try { screen.startActivity(Intent(Intent.ACTION_VIEW,url)) }
                catch(_:android.content.ActivityNotFoundException){ toast("Instale um navegador ou o Google Maps.") }
            }.show()
    }

    fun open(savedOnly:Boolean=false, hintText:String="Pesquisar destino",
             choose:((NativeCityIndex.City)->Unit)?=null) {
        dialog?.dismiss()
        val owner=NativeTruckProfile.uid(screen)
        val bookmarks=NativeTruckProfile.local(screen,"saved_cities")
        val draft=NativeTruckProfile.local(screen,"native_trip_draft")
        val sheet=Dialog(screen)
        dialog=sheet
        sheet.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
        val content=LinearLayout(screen).apply {
            orientation=LinearLayout.VERTICAL
            background=GradientDrawable().apply { setColor(palette.surface);cornerRadius=dp(20).toFloat() }
            setPadding(dp(16),dp(12),dp(16),dp(8))
        }
        val primarySearch=!savedOnly && choose==null
        val online=primarySearch && NativePlacesActivity.available(screen)
        val field=EditText(screen).apply {
            hint=when {
                savedOnly -> "Filtrar salvos"
                primarySearch -> "Cidade, empresa ou endereço"
                else -> hintText
            }
            if(primarySearch)imeOptions=android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH
            setSingleLine()
            importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
            setTextColor(green)
            setHintTextColor(palette.muted)
            textSize=17f
        }
        content.addView(field,-1,dp(52))
        val status=TextView(screen).apply {
            setTextColor(palette.muted);textSize=14f;setPadding(dp(4),dp(8),0,dp(8))
        }
        content.addView(status)
        var selected:NativeCityIndex.City?=null
        val proceed=Button(screen).apply {
            text="Traçar rota"
            isAllCaps=false
            textSize=17f
            setTextColor(Color.WHITE)
            background=GradientDrawable().apply { setColor(ActionTone.SAVE.color);cornerRadius=dp(16).toFloat() }
            visibility=View.GONE
        }
        content.addView(proceed,-1,dp(52))
        val results=LinearLayout(screen).apply { orientation=LinearLayout.VERTICAL }
        content.addView(ScrollView(screen).apply { addView(results) },LinearLayout.LayoutParams(-1,0,1f))
        val footer=LinearLayout(screen)
        fun option(title:String,click:()->Unit) {
            footer.addView(Button(screen,null,android.R.attr.borderlessButtonStyle).apply {
                text=title;isAllCaps=false;setTextColor(green);setOnClickListener { sheet.dismiss();click() }
            },LinearLayout.LayoutParams(0,dp(52),1f))
        }
        option("Voltar"){}
        var submit:()->Unit={}
        if(savedOnly)option("Pesquisar"){open()}
        else if(choose==null)footer.addView(Button(screen,null,android.R.attr.borderlessButtonStyle).apply {
            text="Pesquisar"
            isAllCaps=false
            setTextColor(green)
            setOnClickListener { submit() }
        },LinearLayout.LayoutParams(0,dp(60),2f))
        content.addView(footer)
        sheet.setContentView(content)
        sheet.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setGravity(Gravity.TOP)
            setLayout((screen.resources.displayMetrics.widthPixels-dp(20)).coerceAtMost(dp(540)),
                screen.resources.displayMetrics.heightPixels.coerceAtMost(dp(580)))
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or
                if(savedOnly)WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN else WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
        }
        var queryJob:Job?=null
        fun valid()=sheet.isShowing && !screen.isFinishing && !screen.isDestroyed && NativeTruckProfile.uid(screen)==owner
        proceed.setOnClickListener {
            val city=selected?:return@setOnClickListener
            if(!valid())return@setOnClickListener
            // A new search starts a fresh itinerary. Resume drafts via the planning menu.
            draft.edit().clear().putString("destination",city.code)
                .putString("destination_label",city.toString()).apply()
            sheet.dismiss()
            plan()
        }
        var lastLookup=""
        var lastTime=0L
        fun update(submitted:Boolean=false) {
            selected=null
            proceed.visibility=View.GONE
            queryJob?.cancel()
            results.removeAllViews()
            val query=field.text.toString().trim()
            val explicit=primarySearch && submitted
            val tokens=NativeCityIndex.normalize(query).split(" ")
            val points=if(explicit && NativeCityIndex.normalize(query).length>=3 && query.length<=200)localPoints() else emptyList()
            val saved=bookmarks.getStringSet("codes",emptySet()).orEmpty().toSet()
            val typing=NativeCityIndex.normalize(query).length>=2
            status.text=when {
                savedOnly && saved.isEmpty()->"Salve um município pelo marcador ao lado do nome na pesquisa."
                primarySearch && !typing && online->"Ao pesquisar sem resultado local, o texto será enviado ao Google Maps."
                !typing && saved.isEmpty()->"Digite pelo menos duas letras do município ou da UF."
                else->"Buscando municípios…"
            }
            if((savedOnly || !typing) && saved.isEmpty())return
            queryJob=scope.launch {
                if(typing && !explicit)delay(120)
                val list=try {
                    val all=cities.await()
                    withContext(Dispatchers.Default) {
                        val base=if(savedOnly || !typing)all.filter { it.code in saved } else all
                        if(typing)NativeCityIndex.search(base,query,25) else base.sortedBy { it.normalizedName }
                    }
                } catch(e:CancellationException){throw e}
                  catch(_:Exception){status.text="Catálogo de municípios indisponível.";return@launch}
                val matches=withContext(Dispatchers.Default) {
                    points.asSequence().filter { point ->
                        NativeCityIndex.matchesPoint(tokens,listOf(point.name,point.description,
                            point.row.optString("address"),point.uf).joinToString(" "))
                    }.take(15).toList()
                }
                if(!valid() || field.text.toString().trim()!=query)return@launch
                if(NativeCityIndex.shouldConsultPlaces(explicit,query,list.size+matches.size,online)) {
                    val now=android.os.SystemClock.elapsedRealtime()
                    val key=NativeCityIndex.normalize(query)
                    if(lastLookup==key && now-lastTime<5000) {
                        status.text="Aguarde alguns segundos antes de repetir a consulta."
                        return@launch
                    }
                    if(sheet.window?.decorView?.hasWindowFocus()!=true)return@launch
                    lastLookup=key
                    lastTime=now
                    status.text="Consulta no Google Maps. Escolha o município para planejar a viagem."
                    NativePlacesActivity.open(screen,query)
                    return@launch
                }
                status.text=when {
                    matches.isNotEmpty()->"Pontos cadastrados. Toque para ver no mapa."
                    explicit && list.isEmpty() && !online->"Nenhum resultado local. Pesquisa integrada indisponível."
                    explicit && list.isEmpty()->"Informe de 3 a 200 caracteres."
                    primarySearch && online && !explicit->"Ao pesquisar sem resultado local, o texto será enviado ao Google Maps."
                    primarySearch && list.isEmpty()->"Toque em Pesquisar para conferir os pontos locais."
                    list.isEmpty()->"Nenhum município encontrado."
                    !typing || savedOnly->"Destinos salvos neste aparelho"
                    else->"Selecione o município na lista."
                }
                for(point in matches) {
                    results.addView(Button(screen,null,android.R.attr.borderlessButtonStyle).apply {
                        text=point.name+" • "+point.uf+"\n"+point.description
                        isAllCaps=false
                        setTextColor(green)
                        setOnClickListener {
                            if(valid()) { sheet.dismiss();focusPoint(point) }
                        }
                    },-1,-2)
                }
                for(city in list) {
                    val row=LinearLayout(screen).apply { gravity=Gravity.CENTER_VERTICAL }
                    val favorite=city.code in saved
                    row.addView(TextView(screen).apply {
                        text=city.toString();textSize=16f;setTextColor(green)
                        typeface=Typeface.create("sans-serif-medium",Typeface.NORMAL)
                        gravity=Gravity.CENTER_VERTICAL;minHeight=dp(52);setPadding(dp(4),dp(4),dp(4),dp(4))
                        setOnClickListener {
                            if(!valid())return@setOnClickListener
                            queryJob?.cancel()
                            if(choose!=null) {
                                sheet.dismiss()
                                choose(city)
                                return@setOnClickListener
                            }
                            selected=city
                            field.setText(city.toString())
                            field.setSelection(field.length())
                            results.removeAllViews()
                            status.text="Destino selecionado"
                            proceed.visibility=View.VISIBLE
                            screen.getSystemService(InputMethodManager::class.java)
                                ?.hideSoftInputFromWindow(field.windowToken,0)
                            sheet.window?.let { w -> w.setLayout(w.attributes.width,WindowManager.LayoutParams.WRAP_CONTENT) }
                        }
                    },LinearLayout.LayoutParams(0,-2,1f))
                    row.addView(ImageButton(screen,null,android.R.attr.borderlessButtonStyle).apply {
                        setImageResource(if(favorite)R.drawable.map_bookmark_saved else R.drawable.map_bookmark)
                        setColorFilter(if(favorite)green else palette.muted)
                        contentDescription=if(favorite)"Remover $city dos salvos" else "Salvar $city"
                        setOnClickListener {
                            if(!valid())return@setOnClickListener
                            bookmarks.edit().putStringSet("codes",if(favorite)saved-city.code else saved+city.code).apply()
                            update()
                        }
                    },dp(48),dp(48))
                    results.addView(row)
                }
            }
        }
        if(primarySearch) {
            submit={
                if(valid() && selected==null) {
                    screen.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(field.windowToken,0)
                    update(submitted=true)
                }
            }
            field.setOnEditorActionListener { _,action,event ->
                val enter=event?.keyCode==android.view.KeyEvent.KEYCODE_ENTER && event.action==android.view.KeyEvent.ACTION_UP
                if(action==android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH || enter) { submit();true } else false
            }
        }
        field.doAfterTextChanged {
            if(selected?.toString()!=it.toString()) {
                sheet.window?.let { w -> w.setLayout(w.attributes.width,screen.resources.displayMetrics.heightPixels.coerceAtMost(dp(580))) }
                update()
            }
        }
        sheet.setOnDismissListener { queryJob?.cancel();if(dialog===sheet)dialog=null }
        sheet.show()
        if(!savedOnly)field.requestFocus()
        update()
    }

    fun share(route:NativeRoute?) {
        val draft=NativeTruckProfile.local(screen,"native_trip_draft")
        val to=route?.stops?.lastOrNull()?.label?:draft.getString("destination_label",null)
        if(to.isNullOrBlank()) {
            toast("Escolha o destino antes de compartilhar.")
            open()
            return
        }
        val from=route?.stops?.firstOrNull()?.label?:draft.getString("origin_label",null)
        val url=Uri.parse("https://wian27.github.io/gps-caminhoneiro-seguro/").buildUpon()
        if(!from.isNullOrBlank() && RouteLanguage.entries.none { from==it.myLocation })url.appendQueryParameter("origem",from)
        url.appendQueryParameter("destino",to)
        val text=listOfNotNull(from,to).joinToString(" → ")+"\n"+url.build()
        ActionDialog(screen).setTitle("Compartilhar rota")
            .setMessage("Só serão enviados os nomes da origem e do destino, sem o traçado ou as paradas.\n\n$text")
            .setNegativeButton("Cancelar",null).setPositiveButton("Compartilhar"){_,_->
                val send=Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text)
                screen.startActivity(Intent.createChooser(send,"Compartilhar rota"))
            }.show()
    }
}
