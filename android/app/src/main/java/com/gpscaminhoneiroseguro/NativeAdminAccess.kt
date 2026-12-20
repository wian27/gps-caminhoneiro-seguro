package com.gpscaminhoneiroseguro

/** Mirrors the production Firestore adminAtivo() role set. Server rules remain authoritative. */
internal object NativeAdminAccess {
    fun isMaster(role:String?)=role=="master"
    fun isAllowed(role:String?):Boolean = role == "master" || role == "admin"
}
