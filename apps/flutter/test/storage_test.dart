// Typing a code, and where received files go: the chosen folder, the fallback when it is gone (a memory card taken
// out), and a resume that finds its partial file after the folder was changed. Real files in a temporary folder.
import 'dart:io';

import 'package:dropkiwi/core/codes.dart';
import 'package:dropkiwi/core/models.dart';
import 'package:dropkiwi/platform/files_io.dart';
import 'package:dropkiwi/platform/native.dart';
import 'package:dropkiwi/ui/sheets.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

Transfer _t(String id, List<TransferFile> files) =>
    Transfer(id: id, direction: Direction.incoming, kind: Kind.files, peer: 'AAAA2222', peerName: 'Phone', files: files, status: Status.active, createdAt: 0);

Future<void> _write(IoFileStore s, String id, int index, List<int> bytes, {int offset = 0}) async {
  final sink = await s.open(id, index, 'x', offset);
  await sink.write(Uint8List.fromList(bytes));
  await sink.close();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('typing a code', () {
    test('adds the dash after the fourth character and upper-cases', () {
      expect(typingCode(''), '');
      expect(typingCode('k7q'), 'K7Q');
      expect(typingCode('k7qm'), 'K7QM');
      expect(typingCode('k7qm2'), 'K7QM-2');
      expect(typingCode('k7qm2xpa'), 'K7QM-2XPA');
      expect(typingCode('K7QM-2XPA'), 'K7QM-2XPA');
      expect(typingCode('k7 qm 2x pa'), 'K7QM-2XPA');
      expect(normalizeCode(typingCode('k7qm2xpa')), 'K7QM2XPA');
    });

    test('leaves a pasted link alone; one character too many keeps the dash (and is refused as a code)', () {
      const link = 'https://dropkiwi.vercel.app/#c=K7QM2XPA';
      expect(typingCode(link), link);
      expect(typingCode('k7qm2xpaz'), 'K7QM-2XPAZ');
      expect(normalizeCode('K7QM-2XPAZ'), isNull);
    });

    test('keeps the cursor after the same character', () {
      final f = CodeInput();
      // Typing the fifth character at the end: the dash comes in and the cursor goes after the new character.
      var v = f.formatEditUpdate(const TextEditingValue(text: 'K7QM'), const TextEditingValue(text: 'K7QM2', selection: TextSelection.collapsed(offset: 5)));
      expect(v.text, 'K7QM-2');
      expect(v.selection.baseOffset, 6);
      // Deleting the dash puts it back and moves the cursor before it, so the next delete takes the M.
      v = f.formatEditUpdate(const TextEditingValue(text: 'K7QM-2'), const TextEditingValue(text: 'K7QM2', selection: TextSelection.collapsed(offset: 4)));
      expect(v.text, 'K7QM-2');
      expect(v.selection.baseOffset, 4);
      // Typing in the middle: the cursor stays after the typed character.
      v = f.formatEditUpdate(const TextEditingValue(text: 'K7QM-2XPA'), const TextEditingValue(text: 'K7aQM-2XPA', selection: TextSelection.collapsed(offset: 3)));
      expect(v.text, 'K7AQ-M2XPA');
      expect(v.selection.baseOffset, 3);
    });
  });

  test('settings keep the chosen folder and the first-run mark', () {
    final s = Settings(saveTo: '/storage/3E08-FAA8/DropKiwi', saveName: 'SD card, in the DropKiwi folder', welcomed: true);
    final back = Settings.fromJson(s.toJson());
    expect(back.saveTo, '/storage/3E08-FAA8/DropKiwi');
    expect(back.saveLabel, 'SD card, in the DropKiwi folder');
    expect(back.welcomed, isTrue);
    // Settings saved before this existed: Downloads, and the first-run screen still to come.
    final old = Settings.fromJson({'site': ''});
    expect(old.saveTo, '');
    expect(old.saveLabel, 'Downloads, in the DropKiwi folder');
    expect(old.welcomed, isFalse);
  });

  group('where received files go', () {
    late Directory tmp;
    late Directory root;
    setUp(() {
      tmp = Directory.systemTemp.createTempSync('dk-store-');
      root = Directory('${tmp.path}/Download/DropKiwi')..createSync(recursive: true);
      storageNotice.value = null;
    });
    tearDown(() => tmp.deleteSync(recursive: true));

    test('to Downloads when nothing was chosen', () async {
      final s = IoFileStore.at(root, () => '');
      await _write(s, 't1', 0, [1, 2, 3]);
      final saved = await s.save(_t('t1', [TransferFile(name: 'a.txt', size: 3)]), 0, ['a.txt']);
      expect(saved, '${root.path}/a.txt');
      expect(File(saved).readAsBytesSync(), [1, 2, 3]);
      expect(Directory('${root.path}/.partial').listSync(), isEmpty);
    });

    test('to the chosen folder, with folders inside it, never overwriting', () async {
      final card = '${tmp.path}/card/DropKiwi';
      final s = IoFileStore.at(root, () => card);
      final t = _t('t2', [TransferFile(name: 'p.jpg', dir: 'Camera', size: 2), TransferFile(name: 'p.jpg', dir: 'Camera', size: 2)]);
      await _write(s, 't2', 0, [7, 7]);
      expect(await s.save(t, 0, ['Camera', 'p.jpg']), '$card/Camera/p.jpg');
      await _write(s, 't2', 1, [8, 8]);
      expect(await s.save(t, 1, ['Camera', 'p.jpg']), '$card/Camera/p (1).jpg');
      expect(File('$card/Camera/p (1).jpg').readAsBytesSync(), [8, 8]);
      expect(storageNotice.value, isNull);
      expect(root.listSync().whereType<File>(), isEmpty);
    });

    test('to Downloads, and says so once, when the chosen folder is not there', () async {
      // A path under a file can never be made: like a memory card that was taken out.
      File('${tmp.path}/blocked').writeAsStringSync('x');
      final gone = '${tmp.path}/blocked/DropKiwi';
      final s = IoFileStore.at(root, () => gone);
      await _write(s, 't3', 0, [5]);
      final saved = await s.save(_t('t3', [TransferFile(name: 'b.bin', size: 1)]), 0, ['b.bin']);
      expect(saved, '${root.path}/b.bin');
      expect(storageNotice.value, contains('Downloads'));
      storageNotice.value = null;
      await _write(s, 't4', 0, [6]);
      await s.save(_t('t4', [TransferFile(name: 'c.bin', size: 1)]), 0, ['c.bin']);
      expect(storageNotice.value, isNull, reason: 'told once, not for every file');
    });

    test('a resume finds the partial file after the folder was changed', () async {
      var where = '';
      final before = IoFileStore.at(root, () => where);
      await _write(before, 't5', 0, [1, 2, 3, 4]);
      // The app restarts with another folder chosen; the sender resumes at the 4 bytes acknowledged.
      where = '${tmp.path}/usb/DropKiwi';
      final after = IoFileStore.at(root, () => where);
      final sink = await after.open('t5', 0, 'd.bin', 4);
      expect(sink.written, 4, reason: 'continues the same partial file, not a new empty one');
      await sink.write(Uint8List.fromList([5, 6]));
      await sink.close();
      final saved = await after.save(_t('t5', [TransferFile(name: 'd.bin', size: 6)]), 0, ['d.bin']);
      expect(saved, '$where/d.bin');
      expect(File(saved).readAsBytesSync(), [1, 2, 3, 4, 5, 6]);
    });

    test('remove deletes the partial file wherever it is', () async {
      final s = IoFileStore.at(root, () => '');
      await _write(s, 't6', 0, [1]);
      expect(File('${root.path}/.partial/t6-0.part').existsSync(), isTrue);
      await s.remove('t6', 0);
      expect(File('${root.path}/.partial/t6-0.part').existsSync(), isFalse);
    });
  });
}
