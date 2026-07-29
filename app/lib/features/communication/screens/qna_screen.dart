import 'package:flutter/material.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'dart:convert';
import 'package:app/core/api_config.dart';

class QnAScreen extends StatefulWidget {
  const QnAScreen({Key? key}) : super(key: key);

  @override
  _QnAScreenState createState() => _QnAScreenState();
}

class _QnAScreenState extends State<QnAScreen> {
  late WebSocketChannel channel;
  List<dynamic> questions = [];
  final TextEditingController _controller = TextEditingController();

  @override
  void initState() {
    super.initState();
    channel = WebSocketChannel.connect(Uri.parse('${ApiConfig.wsBaseUrl}/ws'));
    
    channel.stream.listen((message) {
      final data = jsonDecode(message);
      setState(() {
        if (data['type'] == 'qna_init') {
          questions = data['data'];
        } else if (data['type'] == 'qna_new') {
          questions.add(data['data']);
        } else if (data['type'] == 'qna_upvote') {
          final q = questions.firstWhere((q) => q['id'] == data['id']);
          q['upvotes'] = data['upvotes'];
        }
        
        // Sort by upvotes
        questions.sort((a, b) => b['upvotes'].compareTo(a['upvotes']));
      });
    });
  }

  @override
  void dispose() {
    channel.sink.close();
    super.dispose();
  }

  void askQuestion() {
    if (_controller.text.isNotEmpty) {
      channel.sink.add(jsonEncode({
        'type': 'qna_new',
        'text': _controller.text,
        'author': 'Student'
      }));
      _controller.clear();
    }
  }

  void upvote(String id) {
    channel.sink.add(jsonEncode({
      'type': 'qna_upvote',
      'id': id,
    }));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Live Q&A')),
      body: Column(
        children: [
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: questions.length,
              itemBuilder: (context, index) {
                final q = questions[index];
                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: ListTile(
                    title: Text(q['text']),
                    subtitle: Text('Asked by ${q['author']}'),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text('${q['upvotes']}'),
                        IconButton(
                          icon: const Icon(Icons.thumb_up, color: Colors.blue),
                          onPressed: () => upvote(q['id']),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _controller,
                    decoration: const InputDecoration(
                      hintText: 'Ask a question...',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  icon: const Icon(Icons.send, color: Colors.blue),
                  onPressed: askQuestion,
                )
              ],
            ),
          )
        ],
      ),
    );
  }
}
