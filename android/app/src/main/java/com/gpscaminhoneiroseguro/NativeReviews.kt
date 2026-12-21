package com.gpscaminhoneiroseguro

import android.app.Activity
import android.app.AlertDialog
import android.text.InputFilter
import android.widget.*
import com.google.firebase.firestore.*

internal object NativeReviews {
    fun open(screen:Activity,id:String,fuel:Boolean) {
        fun toast(s:String)=Toast.makeText(screen,s,Toast.LENGTH_LONG).show()
        val uid=NativeTruckProfile.uid(screen)?:return toast("Entre em Meu perfil para ver avaliações.")
        if(id.isBlank() || '/' in id)return
        val key=if(fuel)"station_id" else "place_id"
        val db=FirebaseFirestore.getInstance()
        val reviews=db.collection(if(fuel)"fuel_station_reviews" else "roadside_place_reviews")
        val mine=reviews.document("${id}_$uid")
        val body=LinearLayout(screen).apply { orientation=LinearLayout.VERTICAL;setPadding(36,18,36,18) }
        val status=TextView(screen).apply { text="Carregando avaliações…" }
        val rating=Spinner(screen).apply {
            adapter=ArrayAdapter(screen,android.R.layout.simple_spinner_dropdown_item,(5 downTo 1).map { "★".repeat(it) })
        }
        val comment=EditText(screen).apply {
            hint="Comentário público opcional"
            filters=arrayOf(InputFilter.LengthFilter(300))
        }
        val save=Button(screen).apply { text="Publicar avaliação";tone(ActionTone.SAVE);isEnabled=false }
        body.addView(status);body.addView(rating);body.addView(comment);body.addView(save)
        val dialog=AlertDialog.Builder(screen).setTitle("Avaliações")
            .setView(ScrollView(screen).apply { addView(body) }).setNegativeButton("Fechar",null).show()
        fun active()=dialog.isShowing && uid==NativeTruckProfile.uid(screen)
        rating.isEnabled=false
        comment.isEnabled=false
        mine.get(Source.SERVER).addOnCompleteListener(screen) { task ->
            if(!active())return@addOnCompleteListener
            if(!task.isSuccessful) { save.text="Sua avaliação está indisponível";return@addOnCompleteListener }
            if(task.result.exists()) {
                rating.setSelection(5-(task.result.getLong("rating")?.toInt()?:5).coerceIn(1,5))
                comment.setText(task.result.getString("comment").orEmpty())
                save.text="Atualizar avaliação"
            }
            rating.isEnabled=true;comment.isEnabled=true;save.isEnabled=true
        }
        reviews.whereEqualTo(key,id).limit(100).get().addOnCompleteListener(screen) { task ->
            if(!active())return@addOnCompleteListener
            if(!task.isSuccessful){status.text="Falha ao consultar avaliações.";return@addOnCompleteListener}
            val rows=task.result.documents
            val scores=rows.mapNotNull { it.getLong("rating")?.toInt()?.takeIf { n-> n in 1..5 } }
            status.text=if(scores.isEmpty())"Nenhuma avaliação." else "★ %.1f • %d avaliações".format(scores.average(),scores.size)
            rows.forEach { row ->
                body.addView(TextView(screen).apply {
                    text="★ ${row.getLong("rating")}  "+row.getString("comment").orEmpty()
                    setPadding(0,16,0,16)
                })
            }
        }
        save.setOnClickListener {
            if(!active())return@setOnClickListener
            save.isEnabled=false
            val data=mutableMapOf<String,Any>(key to id,"user_id" to uid,"rating" to 5-rating.selectedItemPosition,
                "comment" to comment.text.toString().trim(),"updated_at" to FieldValue.serverTimestamp())
            db.runTransaction { tx ->
                val old=tx.get(mine)
                tx.set(mine,data+("created_at" to (old.getTimestamp("created_at")?:FieldValue.serverTimestamp())))
            }.addOnCompleteListener(screen) { result ->
                if(!active())return@addOnCompleteListener
                if(result.isSuccessful){dialog.dismiss();toast("Avaliação salva.")}
                else {save.isEnabled=true;toast("Não foi possível salvar a avaliação.")}
            }
        }
    }
}
