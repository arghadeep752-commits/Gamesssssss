package com.arghadeep.autopalax.link

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.security.Principal
import java.security.PrivateKey
import java.security.Provider
import java.security.SecureRandom
import java.security.cert.X509Certificate
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509ExtendedKeyManager
import javax.net.ssl.X509TrustManager
import org.conscrypt.Conscrypt

class WrongCodeException : IOException("The code was not right. Android shows a new one each time you open \"Pair device with pairing code\".")

/** Introduces Auto Palax to the debugging service of this phone, with the six digits that Android shows. */
object Pairing {
    private val CLIENT = "adb pair client\u0000".toByteArray()
    private val SERVER = "adb pair server\u0000".toByteArray()
    private const val INFO_SIZE = 8192
    private const val MESSAGE = 0
    private const val PEER_INFO = 1

    fun pair(host: String, port: Int, code: String, key: AdbKey, keyName: String) {
        Socket().use { plain ->
            plain.connect(InetSocketAddress(host, port), 5000)
            plain.soTimeout = 15_000
            plain.tcpNoDelay = true
            val tls = Tls.wrap(plain, key, client = true, Conscrypt.newProvider())
            talk(tls, code, client = true, key.publicKey(keyName).toByteArray() + 0)
        }
    }

    /** Both sides do the same. The tests use it as the server as well. Returns what the other side says about itself. */
    internal fun talk(tls: SSLSocket, code: String, client: Boolean, info: ByteArray): ByteArray {
        val material = Conscrypt.exportKeyingMaterial(tls, "adb-label\u0000", null, 64)
        val spake = Spake2(client, if (client) CLIENT else SERVER, if (client) SERVER else CLIENT, code.toByteArray() + material)
        val input = DataInputStream(tls.inputStream)
        val output = DataOutputStream(tls.outputStream)

        send(output, MESSAGE, spake.message)
        val theirs = try {
            receive(input, MESSAGE)
        } catch (e: java.io.EOFException) {
            throw IOException("Android closed the pairing window")
        }
        val key = hkdf(spake.finish(theirs))

        // One byte for the kind (0 is an RSA key), then the text, filled up with zeros.
        val mine = ByteArray(INFO_SIZE).also { info.copyInto(it, 1) }
        send(output, PEER_INFO, crypt(Cipher.ENCRYPT_MODE, key, mine))
        val answer = try {
            receive(input, PEER_INFO)
        } catch (_: java.io.EOFException) {
            throw WrongCodeException()
        } catch (_: java.net.SocketException) {
            throw WrongCodeException()
        } catch (_: javax.net.ssl.SSLException) {
            throw WrongCodeException()
        }
        return try {
            crypt(Cipher.DECRYPT_MODE, key, answer)
        } catch (_: java.security.GeneralSecurityException) {
            throw WrongCodeException()
        }
    }

    private fun send(out: DataOutputStream, type: Int, data: ByteArray) {
        out.write(ByteBuffer.allocate(6 + data.size).put(1).put(type.toByte()).putInt(data.size).put(data).array())
        out.flush()
    }

    private fun receive(input: DataInputStream, type: Int): ByteArray {
        input.readByte()
        val got = input.readByte().toInt()
        val size = input.readInt()
        if (got != type || size !in 1..INFO_SIZE * 2) throw IOException("Android answered in an unexpected way")
        return ByteArray(size).also { input.readFully(it) }
    }

    /** Each side sends only one encrypted message, so the counter in the nonce is always 0. */
    private fun crypt(mode: Int, key: ByteArray, data: ByteArray): ByteArray = Cipher.getInstance("AES/GCM/NoPadding").run {
        init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, ByteArray(12)))
        doFinal(data)
    }

    private fun hkdf(material: ByteArray): ByteArray {
        fun mac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }
        return mac(mac(ByteArray(32), material), "adb pairing_auth aes-128-gcm key".toByteArray() + 1).copyOf(16)
    }
}

/** TLS 1.3 with our own key. The other end is this same phone, and the code or the known key is the check. */
internal object Tls {
    fun wrap(plain: Socket, key: AdbKey, client: Boolean, provider: Provider? = null): SSLSocket {
        val context = if (provider == null) SSLContext.getInstance("TLSv1.3") else SSLContext.getInstance("TLSv1.3", provider)
        context.init(arrayOf(Keys(key)), arrayOf(Anyone), SecureRandom())
        return (context.socketFactory.createSocket(plain, plain.inetAddress.hostAddress, plain.port, true) as SSLSocket).apply {
            useClientMode = client
            if (!client) needClientAuth = true
            startHandshake()
        }
    }

    private class Keys(private val key: AdbKey) : X509ExtendedKeyManager() {
        override fun getCertificateChain(alias: String?): Array<X509Certificate> = arrayOf(key.certificate)
        override fun getPrivateKey(alias: String?): PrivateKey = key.key
        override fun chooseClientAlias(types: Array<out String>?, issuers: Array<out Principal>?, socket: Socket?) = "key"
        override fun chooseEngineClientAlias(types: Array<out String>?, issuers: Array<out Principal>?, engine: SSLEngine?) = "key"
        override fun chooseServerAlias(type: String?, issuers: Array<out Principal>?, socket: Socket?) = "key"
        override fun chooseEngineServerAlias(type: String?, issuers: Array<out Principal>?, engine: SSLEngine?) = "key"
        override fun getClientAliases(type: String?, issuers: Array<out Principal>?): Array<String> = arrayOf("key")
        override fun getServerAliases(type: String?, issuers: Array<out Principal>?): Array<String> = arrayOf("key")
    }

    @Suppress("CustomX509TrustManager", "TrustAllX509TrustManager")
    private object Anyone : X509TrustManager {
        override fun checkClientTrusted(chain: Array<out X509Certificate>?, type: String?) = Unit
        override fun checkServerTrusted(chain: Array<out X509Certificate>?, type: String?) = Unit
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }
}

/** ADB messages over a socket, first open and then encrypted. */
class SocketPipe(private val plain: Socket, private val key: AdbKey) : AdbPipe {
    private var socket: Socket = plain
    private var input = plain.getInputStream()
    private var output = plain.getOutputStream()

    init {
        plain.soTimeout = 1000
        plain.tcpNoDelay = true
    }

    override fun encrypt() {
        plain.soTimeout = 15_000
        val tls = try {
            Tls.wrap(plain, key, client = true)
        } catch (e: IOException) {
            throw NotAllowedException()
        }
        tls.soTimeout = 1000
        socket = tls
        input = tls.inputStream
        output = tls.outputStream
    }

    override fun readHeader(header: ByteArray): Boolean {
        val first = try {
            input.read(header, 0, header.size)
        } catch (_: java.net.SocketTimeoutException) {
            return false
        } catch (e: javax.net.ssl.SSLException) {
            // With TLS 1.3 Android says only now that it does not know the key.
            throw NotAllowedException()
        }
        if (first < 0) throw IOException("The debugging service closed the connection")
        fill(header, first, header.size)
        return true
    }

    override fun readData(data: ByteArray, length: Int) = fill(data, 0, length)

    private fun fill(data: ByteArray, from: Int, to: Int) {
        var at = from
        var quiet = 0
        while (at < to) {
            try {
                val n = input.read(data, at, to - at)
                if (n < 0) throw IOException("The debugging service closed the connection")
                at += n
                quiet = 0
            } catch (e: java.net.SocketTimeoutException) {
                if (++quiet > 20) throw e
            }
        }
    }

    override fun write(header: ByteArray, data: ByteArray, length: Int) {
        // In one piece, because each write becomes a TLS record.
        output.write(if (length == 0) header else header + (if (length == data.size) data else data.copyOf(length)))
        output.flush()
    }

    override fun close() = socket.close()

    companion object {
        fun open(host: String, port: Int, key: AdbKey) =
            SocketPipe(Socket().apply { connect(InetSocketAddress(host, port), 5000) }, key)
    }
}
