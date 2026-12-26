package com.gpscaminhoneiroseguro

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.FragmentActivity
import com.google.android.libraries.places.api.Places
import com.google.android.libraries.places.api.model.Place
import com.google.android.libraries.places.api.net.SearchByTextRequest
import com.google.android.libraries.places.widget.PlaceSearchFragment
import com.google.android.libraries.places.widget.PlaceSearchFragmentListener
import com.google.android.libraries.places.widget.model.AttributionPosition
import java.util.Locale

/** Read-only Place Search. Keep attribution in the Google widget and truck routing in Valhalla. */
internal class NativePlacesActivity:FragmentActivity() {
    companion object {
        fun available(screen:Activity)=screen.getString(R.string.places_ui_key).isNotBlank()
        fun open(screen:Activity,query:String) {
            screen.startActivity(Intent(screen,NativePlacesActivity::class.java).putExtra("query",query.trim()))
        }
    }

    override fun onCreate(savedInstanceState:Bundle?) {
        // Never replay a billed request after the process has been killed.
        super.onCreate(null)
        val query=intent.getStringExtra("query").orEmpty()
        if(savedInstanceState!=null || !available(this) || query.isBlank()) { finish();return }
        val padding=(16*resources.displayMetrics.density).toInt()
        val column=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        ViewCompat.setOnApplyWindowInsetsListener(column) { view,insets ->
            val bars=insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom)
            insets
        }
        column.addView(Button(this).apply {
            text="Voltar ao GPS Seguro"
            isAllCaps=false
            setOnClickListener { finish() }
        })
        val status=TextView(this).apply {
            text="Pesquisando no Google Maps…"
            textSize=16f
            setPadding(padding,padding,padding,padding)
        }
        column.addView(status)
        val container=FrameLayout(this).apply { id=R.id.places_results }
        column.addView(container,LinearLayout.LayoutParams(-1,0,1f))
        setContentView(column)
        fun unavailable() {
            status.text="A consulta ao Google Maps está indisponível. Confira a conexão ou volte para a pesquisa local."
        }
        try {
            if(!Places.isInitialized())Places.initializeWithNewPlacesApiEnabled(
                applicationContext,getString(R.string.places_ui_key),Locale.forLanguageTag("pt-BR"))
            val widget=PlaceSearchFragment.newInstance(listOf(PlaceSearchFragment.Content.ADDRESS))
            widget.attributionPosition=AttributionPosition.TOP
            widget.selectable=false
            widget.registerListener(object:PlaceSearchFragmentListener {
                override fun onLoad(places:List<Place>) {
                    status.text=if(places.isEmpty())"Nenhum local encontrado. Tente incluir a cidade e a UF."
                        else "Confirme a portaria de carga com a empresa. Volte para planejar a rota de caminhão."
                }
                override fun onRequestError(e:Exception) { unavailable() }
                override fun onPlaceSelected(place:Place) {}
            })
            supportFragmentManager.beginTransaction().replace(container.id,widget).commitNow()
            val request=SearchByTextRequest.builder(query,listOf(Place.Field.DISPLAY_NAME,Place.Field.FORMATTED_ADDRESS))
                .setRegionCode("BR").setMaxResultCount(5).build()
            widget.configureFromSearchByTextRequest(request)
        } catch(_:Exception) { unavailable() }
    }
}
