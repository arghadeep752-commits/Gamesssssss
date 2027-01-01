package com.arghadeep.autopalax.link

import java.io.File
import java.math.BigInteger
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.security.interfaces.RSAPrivateCrtKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.RSAPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher

/** The key that Android remembers after the pairing. It never leaves this phone. */
class AdbKey(val key: RSAPrivateCrtKey) {
    val encoded: ByteArray get() = key.encoded

    /** Android wants a certificate around the key. What it says does not matter, only the key counts. */
    val certificate: X509Certificate by lazy {
        val public = KeyFactory.getInstance("RSA").generatePublic(RSAPublicKeySpec(key.modulus, key.publicExponent)).encoded
        val sha256Rsa = der(0x30, der(0x06, byteArrayOf(0x2a, 0x86.toByte(), 0x48, 0x86.toByte(), 0xf7.toByte(), 0x0d, 0x01, 0x01, 0x0b)), der(0x05))
        val name = der(0x30, der(0x31, der(0x30, der(0x06, byteArrayOf(0x55, 0x04, 0x03)), der(0x0c, "Auto Palax".toByteArray()))))
        val body = der(
            0x30,
            der(0xa0, der(0x02, byteArrayOf(2))),
            der(0x02, byteArrayOf(1)),
            sha256Rsa,
            name,
            der(0x30, der(0x17, "200101000000Z".toByteArray()), der(0x17, "491231235959Z".toByteArray())),
            name,
            public,
        )
        val signature = Signature.getInstance("SHA256withRSA").run { initSign(key); update(body); sign() }
        val all = der(0x30, body, sha256Rsa, der(0x03, byteArrayOf(0) + signature))
        CertificateFactory.getInstance("X.509").generateCertificate(all.inputStream()) as X509Certificate
    }

    private fun der(tag: Int, vararg parts: ByteArray): ByteArray {
        val size = parts.sumOf { it.size }
        val length = when {
            size < 0x80 -> byteArrayOf(size.toByte())
            size < 0x100 -> byteArrayOf(0x81.toByte(), size.toByte())
            else -> byteArrayOf(0x82.toByte(), (size shr 8).toByte(), size.toByte())
        }
        return parts.fold(byteArrayOf(tag.toByte()) + length) { all, part -> all + part }
    }

    /** The token is signed as if it were a SHA-1 hash, which is what Android expects. */
    fun sign(token: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        return cipher.doFinal(SHA1_PREFIX + token)
    }

    /** Android's own layout of an RSA public key, in Base64, followed by a name. */
    fun publicKey(name: String): String {
        val r32 = BigInteger.ONE.shiftLeft(32)
        val n = key.modulus
        val n0inv = r32 - n.mod(r32).modInverse(r32)
        val rr = BigInteger.ONE.shiftLeft(KEY_BYTES * 8 * 2).mod(n)
        val out = ByteBuffer.allocate(4 + 4 + KEY_BYTES * 2 + 4).order(ByteOrder.LITTLE_ENDIAN)
        out.putInt(KEY_BYTES / 4)
        out.putInt(n0inv.toInt())
        out.put(littleEndian(n))
        out.put(littleEndian(rr))
        out.putInt(key.publicExponent.toInt())
        return Base64.getEncoder().encodeToString(out.array()) + " " + name
    }

    private fun littleEndian(value: BigInteger): ByteArray {
        val out = ByteArray(KEY_BYTES)
        val big = value.toByteArray()
        for (i in 0 until minOf(big.size, KEY_BYTES)) out[i] = big[big.size - 1 - i]
        return out
    }

    companion object {
        private const val KEY_BYTES = 256
        private val SHA1_PREFIX = byteArrayOf(
            0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05, 0x00, 0x04, 0x14,
        )

        fun create(): AdbKey {
            val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(KEY_BYTES * 8) }.generateKeyPair()
            return AdbKey(pair.private as RSAPrivateCrtKey)
        }

        fun read(pkcs8: ByteArray): AdbKey =
            AdbKey(KeyFactory.getInstance("RSA").generatePrivate(PKCS8EncodedKeySpec(pkcs8)) as RSAPrivateCrtKey)

        /** Reads the key from [file], or makes a new one. */
        fun at(file: File): AdbKey {
            if (file.exists()) runCatching { return read(file.readBytes()) }
            val key = create()
            val temp = File(file.path + ".new")
            temp.writeBytes(key.encoded)
            temp.renameTo(file)
            return key
        }
    }
}
