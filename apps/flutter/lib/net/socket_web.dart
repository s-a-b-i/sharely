import 'package:web_socket_channel/web_socket_channel.dart';

/// Browsers keep their sockets alive themselves.
WebSocketChannel openSocket(Uri url) => WebSocketChannel.connect(url);
