package com.arghadeep.autopalax.link

import java.math.BigInteger
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * The password check that Android uses when it pairs over Wi-Fi: SPAKE2 on edwards25519, in the
 * form that BoringSSL has. Both sides prove that they know the code without showing it.
 */
class Spake2(private val client: Boolean, private val myName: ByteArray, private val theirName: ByteArray, password: ByteArray) {
    private val passwordHash = MessageDigest.getInstance("SHA-512").digest(password)
    private val w: BigInteger = run {
        var value = fromLittle(passwordHash).mod(ORDER)
        // BoringSSL makes the last three bits zero by adding the order of the group.
        for (bit in 0..2) if (value.testBit(bit)) value += ORDER.shiftLeft(bit)
        value
    }
    private val secret: BigInteger = fromLittle(ByteArray(64).also { SecureRandom().nextBytes(it) }).mod(ORDER).shiftLeft(3)

    /** The message for the other side. */
    val message: ByteArray = (BASE * secret + (if (client) M else N) * w).encode()

    /** The key that both sides share, if both had the same password. */
    fun finish(theirs: ByteArray): ByteArray {
        val point = Point.decode(theirs) ?: throw IllegalArgumentException("The other side sent something unexpected")
        val shared = ((point + (-(if (client) N else M)) * w) * secret).encode()
        val hash = MessageDigest.getInstance("SHA-512")
        fun add(data: ByteArray) {
            hash.update(ByteArray(8) { i -> (data.size.toLong() ushr (8 * i)).toByte() })
            hash.update(data)
        }
        if (client) {
            add(myName); add(theirName); add(message); add(theirs)
        } else {
            add(theirName); add(myName); add(theirs); add(message)
        }
        add(shared)
        add(passwordHash)
        return hash.digest()
    }

    private class Point(val x: BigInteger, val y: BigInteger, val z: BigInteger, val t: BigInteger) {
        operator fun plus(o: Point): Point {
            val a = (y - x) * (o.y - o.x) % P
            val b = (y + x) * (o.y + o.x) % P
            val c = t * o.t % P * D2 % P
            val d = z * o.z.shiftLeft(1) % P
            val e = b - a
            val f = d - c
            val g = d + c
            val h = b + a
            return Point((e * f).mod(P), (g * h).mod(P), (f * g).mod(P), (e * h).mod(P))
        }

        operator fun unaryMinus() = Point((P - x).mod(P), y, z, (P - t).mod(P))

        operator fun times(k: BigInteger): Point {
            var sum = ZERO
            for (i in k.bitLength() - 1 downTo 0) {
                sum += sum
                if (k.testBit(i)) sum += this
            }
            return sum
        }

        fun encode(): ByteArray {
            val inverse = z.modInverse(P)
            val ax = (x * inverse).mod(P)
            val ay = (y * inverse).mod(P)
            val big = (if (ax.testBit(0)) ay.setBit(255) else ay).toByteArray()
            return ByteArray(32) { i -> if (i < big.size) big[big.size - 1 - i] else 0 }
        }

        companion object {
            val ZERO = Point(BigInteger.ZERO, BigInteger.ONE, BigInteger.ONE, BigInteger.ZERO)

            fun decode(data: ByteArray): Point? {
                if (data.size != 32) return null
                val n = fromLittle(data)
                val y = n.clearBit(255)
                if (y >= P) return null
                val yy = y * y % P
                val xx = (yy - BigInteger.ONE).mod(P) * (D * yy + BigInteger.ONE).mod(P).modInverse(P) % P
                var x = xx.modPow((P + BigInteger.valueOf(3)).shiftRight(3), P)
                if (x * x % P != xx) x = x * ROOT % P
                if (x * x % P != xx) return null
                if (x.testBit(0) != n.testBit(255)) x = (P - x).mod(P)
                return Point(x, y, BigInteger.ONE, x * y % P)
            }
        }
    }

    companion object {
        private val P = BigInteger.ONE.shiftLeft(255) - BigInteger.valueOf(19)
        private val D = (BigInteger.valueOf(-121665) * BigInteger.valueOf(121666).modInverse(P)).mod(P)
        private val D2 = D.shiftLeft(1).mod(P)
        private val ROOT = BigInteger.valueOf(2).modPow((P - BigInteger.ONE).shiftRight(2), P)
        private val ORDER = BigInteger.ONE.shiftLeft(252) + BigInteger("27742317777372353535851937790883648493")
        private val BASE = Point.decode(hex("5866666666666666666666666666666666666666666666666666666666666666"))!!

        // SHA-256 of "edwards25519 point generation seed (M)" and "(N)".
        private val M = Point.decode(hex("5ada7e4bf6ddd9adb6626d32131c6b5c51a1e347a3478f53cfcf441b88eed12e"))!!
        private val N = Point.decode(hex("10e3df0ae37d8e7a99b5fe74b44672103dbddcbd06af680d71329a11693bc778"))!!

        private fun hex(text: String) = ByteArray(text.length / 2) { text.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
        private fun fromLittle(data: ByteArray) = BigInteger(1, data.reversedArray())
    }
}
