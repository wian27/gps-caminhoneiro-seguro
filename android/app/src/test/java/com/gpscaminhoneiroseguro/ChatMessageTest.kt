package com.gpscaminhoneiroseguro

import org.junit.Assert.assertEquals
import org.junit.Test

class ChatMessageTest {
    private fun message(n:Int)=ChatMessage("id$n","user","Motorista","","Oi",false,n.toLong(),500)

    @Test fun mergeNearbyMessagesInConversationOrder() {
        val overlapping=listOf(message(3),message(2),message(1),message(3),message(4).copy(expires=20))
        assertEquals(listOf(message(1),message(2),message(3)),ChatMessage.recent(overlapping,20))
    }

    @Test fun keepLatestHundredIncludingPendingAudio() {
        val last=message(125).copy(pending=true,audio=true,text="")
        val result=ChatMessage.recent(listOf(last)+(124 downTo 1).map(::message),200)
        assertEquals(100,result.size)
        assertEquals(message(26),result.first())
        assertEquals(last,result.last())
    }
}
