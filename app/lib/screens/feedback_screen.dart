import 'package:flutter/material.dart';

class FeedbackScreen extends StatefulWidget {
  const FeedbackScreen({Key? key}) : super(key: key);

  @override
  _FeedbackScreenState createState() => _FeedbackScreenState();
}

class _FeedbackScreenState extends State<FeedbackScreen> {
  final _formKey = GlobalKey<FormState>();
  String feedbackType = 'general';
  final TextEditingController _messageController = TextEditingController();

  void submit() {
    if (_formKey.currentState!.validate()) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Report submitted successfully.')),
      );
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Feedback & Reporting')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Report an Issue', style: Theme.of(context).textTheme.titleLarge?.copyWith(color: const Color(0xFF002D62))),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                value: feedbackType,
                decoration: const InputDecoration(labelText: 'Type of Report'),
                items: const [
                  DropdownMenuItem(value: 'general', child: Text('General Feedback')),
                  DropdownMenuItem(value: 'antiragging', child: Text('Anti-Ragging Report', style: TextStyle(color: Colors.red, fontWeight: FontWeight.bold))),
                ],
                onChanged: (val) => setState(() => feedbackType = val!),
              ),
              const SizedBox(height: 24),
              TextFormField(
                controller: _messageController,
                maxLines: 6,
                decoration: InputDecoration(
                  labelText: feedbackType == 'antiragging' ? 'Describe the incident...' : 'Share your feedback...',
                  alignLabelWithHint: true,
                ),
                validator: (val) => val == null || val.isEmpty ? 'Required' : null,
              ),
              const SizedBox(height: 32),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: feedbackType == 'antiragging' ? Colors.red : const Color(0xFF002D62),
                  ),
                  onPressed: submit,
                  child: Text('Submit Securely', style: const TextStyle(color: Colors.white, fontSize: 16)),
                ),
              )
            ],
          ),
        ),
      ),
    );
  }
}
