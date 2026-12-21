package com.gpscaminhoneiroseguro

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import org.json.JSONTokener

/** Only the short request reaches the model. GPS, account, profile and writes stay outside this interface. */
internal fun interface PointGenerator {
    suspend fun generate(request:String):String?
}

internal data class PointAnswer(val command:PointCommand?,val message:String?=null)

internal class PointInterpreter(private val generator:PointGenerator,private val timeoutMs:Long=12000L) {
    companion object {
        val categories=AdminPoint.types+RoadReport.types
        val literals=linkedMapOf("name" to 120,"road_name" to 60,"km" to 24,"city" to 80,"state_code" to 2)
        const val ABSTAIN="indefinido"
        const val CLARIFY="Informe um único ponto observado e o tipo de ocorrência."
        private val personal=Regex(
            """@|https?://|\b(?:cpf|cnpj|senha|telefone|placa|whatsapp|token|latitude|longitude)\b|""" +
            """\b[a-z]{3}[- ]?\d[a-z0-9]\d{2}\b|(?:\d[ .()\-]*){9,}|\d{1,3}[,.]\d{4,}""",
            RegexOption.IGNORE_CASE
        )

        /** No model-supplied numbers for speed, clearance, coordinates, timestamps or legal restrictions. */
        fun decode(raw:String,request:String):PointCommand? {
            if(raw.length !in 2..1600 || PointCommand.cancelled(request) || PointCommand.ambiguous(request))return null
            val obj=try {
                val reader=JSONTokener(raw)
                val item=reader.nextValue() as? JSONObject?:return null
                if(reader.nextClean()!='\u0000')return null
                item
            } catch(_:org.json.JSONException){return null}
            if(obj.keys().asSequence().toSet()!=literals.keys+"type")return null
            val type=obj.opt("type") as? String?:return null
            if(type !in categories)return null
            val local=PointCommand.parse(request)
            if(local!=null && local.type!=type)return null
            val fields=mutableMapOf<String,String>()
            for((key,limit) in literals) {
                val v=(obj.opt(key) as? String)?.trim()?:return null
                if(v.isEmpty())continue
                if(v.length>limit || v.any { it.isISOControl() })return null
                val quoted=Regex("""(?<![\p{L}\d])${Regex.escape(v)}(?![\p{L}\d])""",RegexOption.IGNORE_CASE)
                if(!quoted.containsMatchIn(request))return null
                when(key) {
                    "state_code" -> if(v.uppercase() !in AdminPoint.states)return null
                    "km" -> if(!Regex("""\d{1,5}([.,]\d{1,3})?""").matches(v) ||
                        !Regex("""\bkm\s*${Regex.escape(v)}(?![.,]?\d)""",RegexOption.IGNORE_CASE).containsMatchIn(request))return null
                }
                fields[key]=if(key=="state_code")v.uppercase() else v
            }
            val base=local?:PointCommand(type)
            return base.copy(details=base.details+fields,reportOnly=PointCommand.reportRequested(request) || type !in AdminPoint.types)
        }
    }

    suspend fun interpret(request:String,cloud:Boolean):PointAnswer {
        val text=request.trim()
        if(text.isEmpty() || text.length>240 || PointCommand.cancelled(text) || PointCommand.ambiguous(text))
            return PointAnswer(null,CLARIFY)
        val local=PointCommand.parse(text)
        if(!cloud)return PointAnswer(local,if(local==null)CLARIFY else null)
        if(personal.containsMatchIn(text))
            return PointAnswer(null,"Retire dados pessoais, links ou coordenadas do pedido ou use o modo local.")
        val result=try {
            withTimeoutOrNull(timeoutMs) { generator.generate(text) }
        } catch(e:CancellationException) { throw e }
          catch(_:Exception) { null }
        // An explicit refusal, an ambiguous answer or a malformed model response never becomes a local action.
        if(result==null)return PointAnswer(local,if(local!=null)"IA indisponível. Confira a interpretação local."
            else "IA indisponível. Tente o nome do ponto, como radar ou lombada.")
        val cmd=decode(result,text)?:return PointAnswer(null,CLARIFY)
        return PointAnswer(cmd,"Sugestão do Gemini. Confira o tipo e os dados antes de publicar.")
    }
}
