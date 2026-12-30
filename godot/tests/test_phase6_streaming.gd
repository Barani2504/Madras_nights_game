extends SceneTree

## Headless Phase 6 verification test (chunk streaming, tier thresholds, pedestrians).
## Run with: godot --headless --path godot -s res://tests/test_phase6_streaming.gd


func _init() -> void:
	var ok: bool = true

	# 1. Quadtree tier thresholds match quadtreeStreaming.ts
	if ChennaiChunkStreamer.classify_tier(150.0) != 0:
		push_error("Expected tier 0 at 150 m")
		ok = false
	if ChennaiChunkStreamer.classify_tier(600.0) != 1:
		push_error("Expected tier 1 at 600 m")
		ok = false
	if ChennaiChunkStreamer.classify_tier(2500.0) != 2:
		push_error("Expected tier 2 at 2500 m")
		ok = false
	if ChennaiChunkStreamer.classify_tier(8000.0) != 3:
		push_error("Expected tier 3 at 8000 m")
		ok = false

	# 2. Rebuild move threshold (300 m)
	if ChennaiChunkStreamer.should_rebuild(Vector2.ZERO, Vector2(120.0, 0.0), 300.0):
		push_error("Should not rebuild at 120 m < 300 m")
		ok = false
	if not ChennaiChunkStreamer.should_rebuild(Vector2.ZERO, Vector2(310.0, 0.0), 300.0):
		push_error("Expected rebuild at 310 m >= 300 m")
		ok = false

	# 3. Deterministic chunk keys
	if ChennaiChunkStreamer.chunk_key(Vector2(10.0, 10.0)) != Vector2i(0, 0):
		push_error("Expected chunk (0,0) for (10,10)")
		ok = false
	if ChennaiChunkStreamer.chunk_key(Vector2(-10.0, 310.0)) != Vector2i(-1, 1):
		push_error("Expected chunk (-1,1) for (-10,310)")
		ok = false

	# 4. Canonical pedestrian speed (1.4 m/s) & script loading
	if absf(TNagarPedestrians.WALK_SPEED_MPS - 1.4) > 0.01:
		push_error("Expected 1.4 m/s walk speed")
		ok = false
	for p: String in [
		"res://world/chunk_streamer.gd",
		"res://world/tnagar_pedestrians.gd",
	]:
		if load(p) == null:
			push_error("Failed to load script: " + p)
			ok = false

	if ok:
		print("[PASS] test_phase6_streaming: tiers 0-3, 300m rebuild, chunk keys, 1.4 m/s peds ok")
		quit(0)
	else:
		quit(1)
