import 'package:flutter/material.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'dart:math';
import 'package:app/core/api_config.dart';

class NavigatorScreen extends StatefulWidget {
  const NavigatorScreen({Key? key}) : super(key: key);

  @override
  _NavigatorScreenState createState() => _NavigatorScreenState();
}

class _NavigatorScreenState extends State<NavigatorScreen> {
  List<dynamic> nodes = [];
  List<dynamic> edges = [];
  bool isLoading = true;

  @override
  void initState() {
    super.initState();
    fetchGraph();
  }

  Future<void> fetchGraph() async {
    try {
      final nodesRes = await http.get(Uri.parse('${ApiConfig.baseUrl}/api/campus/nodes'));
      final edgesRes = await http.get(Uri.parse('${ApiConfig.baseUrl}/api/campus/edges'));
      
      if (nodesRes.statusCode == 200 && edgesRes.statusCode == 200) {
        setState(() {
          nodes = jsonDecode(nodesRes.body);
          edges = jsonDecode(edgesRes.body);
          isLoading = false;
        });
      }
    } catch (e) {
      setState(() => isLoading = false);
    }
  }

  void _handleTap(TapUpDetails details) {
    if (nodes.isEmpty) return;
    
    // Find closest node to tap
    final tapPosition = details.localPosition;
    var closestNode;
    var minDistance = double.infinity;
    
    for (var n in nodes) {
      if (n['x'] != null && n['y'] != null) {
        final dx = n['x'] - tapPosition.dx;
        final dy = n['y'] - tapPosition.dy;
        final distance = sqrt(dx * dx + dy * dy);
        if (distance < 20 && distance < minDistance) {
          minDistance = distance;
          closestNode = n;
        }
      }
    }
    
    if (closestNode != null) {
      showModalBottomSheet(
        context: context,
        builder: (context) => Container(
          padding: const EdgeInsets.all(24),
          height: 250,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(closestNode['id'], style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              Text('Type: ${closestNode['type']}'),
              const Spacer(),
              ElevatedButton(
                onPressed: () {},
                child: const Text('View Floor Plan'),
              ),
              const SizedBox(height: 8),
              ElevatedButton(
                onPressed: () {},
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF002D62)),
                child: const Text('Navigate Here', style: TextStyle(color: Colors.white)),
              )
            ],
          ),
        )
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Campus Navigator', style: TextStyle(color: Colors.black)),
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: const IconThemeData(color: Colors.black),
      ),
      body: isLoading
          ? const Center(child: CircularProgressIndicator())
          : InteractiveViewer(
              minScale: 0.5,
              maxScale: 4.0,
              child: GestureDetector(
                onTapUp: _handleTap,
                child: CustomPaint(
                  size: Size.infinite,
                  painter: MapPainter(nodes, edges),
                ),
              ),
            ),
    );
  }
}

class MapPainter extends CustomPainter {
  final List<dynamic> nodes;
  final List<dynamic> edges;

  MapPainter(this.nodes, this.edges);

  @override
  void paint(Canvas canvas, Size size) {
    final edgePaint = Paint()
      ..color = Colors.grey.withOpacity(0.5)
      ..strokeWidth = 2;
    
    final nodePaint = Paint()..color = const Color(0xFF002D62);
    final textPainter = TextPainter(textDirection: TextDirection.ltr);

    Map<String, dynamic> nodeMap = {};
    for (var n in nodes) {
      if (n['x'] != null && n['y'] != null) {
        nodeMap[n['id']] = n;
      }
    }

    // Draw edges
    for (var edge in edges) {
      final n1 = nodeMap[edge[0]];
      final n2 = nodeMap[edge[1]];
      if (n1 != null && n2 != null) {
        canvas.drawLine(
          Offset(n1['x'].toDouble(), n1['y'].toDouble()),
          Offset(n2['x'].toDouble(), n2['y'].toDouble()),
          edgePaint,
        );
      }
    }

    // Draw nodes
    for (var n in nodes) {
      if (n['x'] != null && n['y'] != null) {
        final offset = Offset(n['x'].toDouble(), n['y'].toDouble());
        canvas.drawCircle(offset, 6, nodePaint);
        
        textPainter.text = TextSpan(
          text: n['id'],
          style: const TextStyle(color: Colors.black, fontSize: 10, backgroundColor: Colors.white70),
        );
        textPainter.layout();
        textPainter.paint(canvas, Offset(offset.dx + 8, offset.dy - 8));
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}
