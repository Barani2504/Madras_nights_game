class_name MarinaAudioManager
extends Node

## Phase 9 Audio Bus Controller & Procedural SFX Synthesizer (`Master`, `Music`, `SFX`, `Ambience`).
## Zero unlicensed audio files — generates clean short tones via `AudioStreamGenerator`.

const BUS_NAMES: Array[String] = ["Master", "Music", "SFX", "Ambience"]
const MIX_RATE_HZ: float = 22050.0


static func set_bus_volume(bus_name: String, linear_0_to_1: float) -> void:
	var idx: int = AudioServer.get_bus_index(bus_name)
	if idx < 0:
		return
	var clamped: float = clampf(linear_0_to_1, 0.0, 1.0)
	AudioServer.set_bus_mute(idx, clamped <= 0.001)
	if clamped > 0.001:
		AudioServer.set_bus_volume_db(idx, linear_to_db(clamped))


static func set_bus_muted(bus_name: String, muted: bool) -> void:
	var idx: int = AudioServer.get_bus_index(bus_name)
	if idx >= 0:
		AudioServer.set_bus_mute(idx, muted)


static func is_bus_muted(bus_name: String) -> bool:
	var idx: int = AudioServer.get_bus_index(bus_name)
	return AudioServer.is_bus_mute(idx) if idx >= 0 else false


static func ensure_buses_registered() -> void:
	for bname: String in ["Music", "SFX", "Ambience"]:
		if AudioServer.get_bus_index(bname) < 0:
			AudioServer.add_bus()
			var idx: int = AudioServer.bus_count - 1
			AudioServer.set_bus_name(idx, bname)
			AudioServer.set_bus_send(idx, "Master")


func play_tone(freq_hz: float = 520.0, duration_s: float = 0.09, bus_name: String = "SFX") -> void:
	if DisplayServer.get_name() == "headless":
		return
	var player: AudioStreamPlayer = AudioStreamPlayer.new()
	var gen: AudioStreamGenerator = AudioStreamGenerator.new()
	gen.mix_rate = MIX_RATE_HZ
	gen.buffer_length = maxf(0.1, duration_s + 0.05)
	player.stream = gen
	player.bus = bus_name if AudioServer.get_bus_index(bus_name) >= 0 else "Master"
	add_child(player)
	player.play()
	var pb: AudioStreamGeneratorPlayback = player.get_stream_playback() as AudioStreamGeneratorPlayback
	if pb != null:
		var frames: int = int(MIX_RATE_HZ * duration_s)
		var inc: float = freq_hz / MIX_RATE_HZ
		var phase: float = 0.0
		for i: int in range(frames):
			var env: float = 1.0 - (float(i) / float(max(1, frames)))
			var s: float = sin(phase * TAU) * env * 0.22
			pb.push_frame(Vector2(s, s))
			phase = fmod(phase + inc, 1.0)
	get_tree().create_timer(duration_s + 0.12).timeout.connect(func() -> void: player.queue_free())


func play_ui_tick() -> void:
	play_tone(640.0, 0.05, "SFX")


func play_horn() -> void:
	play_tone(310.0, 0.22, "SFX")


func play_toast_chime() -> void:
	play_tone(784.0, 0.12, "SFX")
