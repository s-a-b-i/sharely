package app.hopdrop.ui

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.sin

/** The website's chimes (src/core/sound.ts): a few soft bell notes, made here instead of loaded from files. */
enum class Chime(private vararg val notes: Note) {
    Received(Note(1046.5, 0.0, 0.5), Note(1318.5, 0.09, 0.5), Note(1568.0, 0.18, 1.0)),
    Request(Note(880.0, 0.0, 0.7), Note(659.3, 0.22, 0.9)),
    Sent(Note(784.0, 0.0, 0.25, 0.7), Note(1046.5, 0.07, 0.6, 0.8)),
    Connected(Note(659.3, 0.0, 0.2, 0.6), Note(880.0, 0.06, 0.35, 0.6)),
    Failed(Note(440.0, 0.0, 0.35, 0.7), Note(349.2, 0.16, 0.6, 0.7)),
    ;

    class Note(val hz: Double, val at: Double, val len: Double, val gain: Double = 1.0)

    private val samples by lazy {
        val out = FloatArray(((notes.maxOf { it.at + it.len } + 0.05) * RATE).toInt())
        for (n in notes) for (i in 0 until (n.len * RATE).toInt()) {
            val t = i / RATE.toDouble()
            // Quick attack, long fade; a quiet octave on top gives the bell colour.
            val volume = min(1.0, t / 0.012) * exp(-5.5 * t / n.len) * n.gain * 0.2
            val at = (n.at * RATE).toInt() + i
            if (at < out.size) out[at] += (volume * (sin(2 * PI * n.hz * t) + 0.18 * sin(4 * PI * n.hz * t))).toFloat()
        }
        out
    }

    fun play() {
        thread(name = "hopdrop-chime") {
            runCatching {
                val track = AudioTrack.Builder()
                    // Follows the notification volume and silent mode.
                    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                    .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(samples.size * 4).build()
                track.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
                track.play()
                Thread.sleep(samples.size * 1000L / RATE + 120)
                track.release()
            }
        }
    }
}

private const val RATE = 44100
