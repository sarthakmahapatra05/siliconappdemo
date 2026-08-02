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
        if (mounted) {
          setState(() {
            nodes = jsonDecode(nodesRes.body);
            edges = jsonDecode(edgesRes.body);
            isLoading = false;
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => isLoading = false);
      }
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
        backgroundColor: Colors.transparent,
        builder: (context) => Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.only(topLeft: Radius.circular(24), topRight: Radius.circular(24)),
          ),
          padding: const EdgeInsets.only(top: 12, left: 24, right: 24, bottom: 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFEEF3FF),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(Icons.location_on, color: Color(0xFF002D62), size: 28),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          closestNode['id'] ?? 'Unknown',
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Campus Location',
                          style: TextStyle(fontSize: 14, color: Color(0xFF475569)),
                        ),
                        const SizedBox(height: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF1F5F9),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            (closestNode['type'] ?? 'Unknown').toString().toUpperCase(),
                            style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Color(0xFF475569), letterSpacing: 0.5),
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    width: 48,
                    height: 48,
                    decoration: const BoxDecoration(
                      color: Color(0xFF002D62),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.directions, color: Colors.white),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              const Divider(color: Color(0xFFE2E8F0)),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Directions', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
                  const Text('3 min walk', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF002D62))),
                ],
              ),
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
      ..color = Colors.blue.withOpacity(0.5)
      ..strokeWidth = 2
      ..style = PaintingStyle.stroke;

    final nodePaint = Paint()
      ..color = Colors.blue
      ..style = PaintingStyle.fill;

    // Draw edges
    for (var edge in edges) {
      final fromNode = nodes.firstWhere((n) => n['id'] == edge['from'], orElse: () => null);
      final toNode = nodes.firstWhere((n) => n['id'] == edge['to'], orElse: () => null);
      
      if (fromNode != null && toNode != null && 
          fromNode['x'] != null && fromNode['y'] != null &&
          toNode['x'] != null && toNode['y'] != null) {
        canvas.drawLine(
          Offset((fromNode['x'] as num).toDouble(), (fromNode['y'] as num).toDouble()),
          Offset((toNode['x'] as num).toDouble(), (toNode['y'] as num).toDouble()),
          edgePaint,
        );
      }
    }

    // Draw nodes
    for (var node in nodes) {
      if (node['x'] != null && node['y'] != null) {
        canvas.drawCircle(
          Offset((node['x'] as num).toDouble(), (node['y'] as num).toDouble()),
          5,
          nodePaint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}
