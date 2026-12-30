import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

/// The connection to the signalling server. The ping notices a dead one (Wi-Fi gone, a router that forgot it) within
/// 40 seconds; without it the app believes it is online for many minutes while nobody can reach it.
WebSocketChannel openSocket(Uri url) => IOWebSocketChannel.connect(url, pingInterval: const Duration(seconds: 20), connectTimeout: const Duration(seconds: 10));
