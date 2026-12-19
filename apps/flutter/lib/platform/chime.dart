// The website's chimes (src/core/sound.ts), the same as the Android app's ui/Chime.kt: a few soft bell notes, made here
// instead of loaded from files.
import 'dart:io';
import 'dart:math' as math;

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';

class _Note {
  const _Note(this.hz, this.at, this.len, [this.gain = 1]);
  final double hz, at, len, gain;
}

enum Chime {
  received([_Note(1046.5, 0, 0.5), _Note(1318.5, 0.09, 0.5), _Note(1568, 0.18, 1)]),
  request([_Note(880, 0, 0.7), _Note(659.3, 0.22, 0.9)]),
  sent([_Note(784, 0, 0.25, 0.7), _Note(1046.5, 0.07, 0.6, 0.8)]),
  connected([_Note(659.3, 0, 0.2, 0.6), _Note(880, 0.06, 0.35, 0.6)]),
  failed([_Note(440, 0, 0.35, 0.7), _Note(349.2, 0.16, 0.6, 0.7)]);

  const Chime(this._notes);
  final List<_Note> _notes;

  static const _rate = 44100;
  static final _wav = <Chime, Uint8List>{};
  static AudioPlayer? _player;

  /// 16-bit mono WAV of the notes. Quick attack, long fade; a quiet octave on top gives the bell colour.
  Uint8List get wav => _wav[this] ??= () {
        final n = ((_notes.map((x) => x.at + x.len).reduce(math.max) + 0.05) * _rate).toInt();
        final out = Float64List(n);
        for (final note in _notes) {
          for (var i = 0; i < (note.len * _rate).toInt(); i++) {
            final t = i / _rate;
            final volume = math.min(1.0, t / 0.012) * math.exp(-5.5 * t / note.len) * note.gain * 0.2;
            final at = (note.at * _rate).toInt() + i;
            if (at < n) out[at] += volume * (math.sin(2 * math.pi * note.hz * t) + 0.18 * math.sin(4 * math.pi * note.hz * t));
          }
        }
        final b = ByteData(44 + n * 2);
        void str(int o, String s) {
          for (var k = 0; k < s.length; k++) {
            b.setUint8(o + k, s.codeUnitAt(k));
          }
        }

        str(0, 'RIFF');
        b.setUint32(4, 36 + n * 2, Endian.little);
        str(8, 'WAVE');
        str(12, 'fmt ');
        b.setUint32(16, 16, Endian.little);
        b.setUint16(20, 1, Endian.little);
        b.setUint16(22, 1, Endian.little);
        b.setUint32(24, _rate, Endian.little);
        b.setUint32(28, _rate * 2, Endian.little);
        b.setUint16(32, 2, Endian.little);
        b.setUint16(34, 16, Endian.little);
        str(36, 'data');
        b.setUint32(40, n * 2, Endian.little);
        for (var i = 0; i < n; i++) {
          b.setInt16(44 + i * 2, (out[i].clamp(-1.0, 1.0) * 32767).round(), Endian.little);
        }
        return b.buffer.asUint8List();
      }();

  /// Plays it like a notification sound: it follows the notification volume and silent mode.
  Future<void> play() async {
    // Not in the browser build, and not in widget tests, which have no audio.
    if (kIsWeb || Platform.environment.containsKey('FLUTTER_TEST')) return;
    try {
      final p = _player ??= AudioPlayer()
        ..setAudioContext(AudioContext(
          android: const AudioContextAndroid(usageType: AndroidUsageType.notificationEvent, contentType: AndroidContentType.sonification, audioFocus: AndroidAudioFocus.none),
          iOS: AudioContextIOS(category: AVAudioSessionCategory.ambient),
        ));
      await p.stop();
      await p.play(BytesSource(wav, mimeType: 'audio/wav'));
    } catch (_) {
      // Sound is a nicety: never let it break anything.
    }
  }
}
