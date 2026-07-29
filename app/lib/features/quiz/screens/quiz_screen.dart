import 'package:flutter/material.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'dart:convert';
import 'package:app/core/api_config.dart';

class QuizScreen extends StatefulWidget {
  const QuizScreen({Key? key}) : super(key: key);

  @override
  _QuizScreenState createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  late WebSocketChannel channel;
  String? currentQuestion;
  List<String> options = [];
  bool waitingForHost = true;

  @override
  void initState() {
    super.initState();
    channel = WebSocketChannel.connect(Uri.parse('${ApiConfig.wsBaseUrl}/ws'));
    
    channel.stream.listen((message) {
      final data = jsonDecode(message);
      if (data['type'] == 'quiz_start') {
        setState(() {
          waitingForHost = false;
          currentQuestion = data['question'];
          options = List<String>.from(data['options']);
        });
      }
    });
  }

  @override
  void dispose() {
    channel.sink.close();
    super.dispose();
  }

  void submitAnswer(int index) {
    channel.sink.add(jsonEncode({
      'type': 'quiz_answer',
      'answerIndex': index,
    }));
    setState(() {
      waitingForHost = true;
      currentQuestion = "Answer submitted! Waiting for next question...";
      options = [];
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF1E1E2C),
      appBar: AppBar(
        title: const Text('Live Kahoot Quiz'),
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      body: Center(
        child: waitingForHost && currentQuestion == null
            ? const Text('Waiting for Host to start Quiz...', style: TextStyle(color: Colors.white, fontSize: 20))
            : Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(32.0),
                    child: Text(
                      currentQuestion ?? '',
                      style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
                      textAlign: TextAlign.center,
                    ),
                  ),
                  ...List.generate(options.length, (index) {
                    final colors = [Colors.red, Colors.blue, Colors.orange, Colors.green];
                    return Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                      child: SizedBox(
                        width: double.infinity,
                        height: 80,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: colors[index % colors.length],
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          onPressed: () => submitAnswer(index),
                          child: Text(options[index], style: const TextStyle(fontSize: 24, color: Colors.white)),
                        ),
                      ),
                    );
                  })
                ],
              ),
      ),
    );
  }
}
