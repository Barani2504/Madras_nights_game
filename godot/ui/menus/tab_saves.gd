class_name PauseTabSaves
extends Control

## Pause Menu Tab: 3 manual save slots + autosave placeholder wired to HudState.
## Full web-save JSON importer & disk persistence arrive in Phase 5+.

const SLOTS: Array[Array] = [
	["slot_1", "Slot 1"],
	["slot_2", "Slot 2"],
	["slot_3", "Slot 3"],
	["autosave", "Autosave"],
]

var _status_label: Label
var _slot_summaries: Dictionary = {
	"slot_1": "Marina Beach · ₹ 4,150 · Ch 1",
	"slot_2": "Empty",
	"slot_3": "Empty",
	"autosave": "T. Nagar · ₹ 12,800 · Ch 1",
}


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _build_ui() -> void:
	var vb: VBoxContainer = VBoxContainer.new()
	vb.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(vb)

	_status_label = Label.new()
	_status_label.theme_type_variation = "CaptionLabel"
	_status_label.text = "Select a slot to save, load, or clear progress (preview state until Saves phase)."
	vb.add_child(_status_label)

	for pair: Array in SLOTS:
		var slot_id: String = str(pair[0])
		var slot_name: String = str(pair[1])
		var card: PanelContainer = PanelContainer.new()
		card.theme_type_variation = "HudPanel"
		var row: HBoxContainer = HBoxContainer.new()
		var info_vb: VBoxContainer = VBoxContainer.new()
		info_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var name_lbl: Label = Label.new()
		name_lbl.theme_type_variation = "TitleLabel"
		name_lbl.text = slot_name
		var sum_lbl: Label = Label.new()
		sum_lbl.theme_type_variation = "CaptionLabel"
		sum_lbl.text = str(_slot_summaries.get(slot_id, "Empty"))
		info_vb.add_child(name_lbl)
		info_vb.add_child(sum_lbl)
		row.add_child(info_vb)

		var save_btn: Button = Button.new()
		save_btn.text = "Save"
		save_btn.disabled = slot_id == "autosave"
		save_btn.focus_mode = Control.FOCUS_ALL
		save_btn.pressed.connect(func() -> void:
			var summary: String = "%s · ₹ %d" % [HudState.current.district_label, HudState.current.cash]
			_slot_summaries[slot_id] = summary
			sum_lbl.text = summary
			HudState.current.active_slot_id = slot_id
			_status_label.text = "Saved preview snapshot to %s." % slot_name
		)
		var load_btn: Button = Button.new()
		load_btn.text = "Load"
		load_btn.focus_mode = Control.FOCUS_ALL
		load_btn.pressed.connect(func() -> void:
			HudState.current.active_slot_id = slot_id
			_status_label.text = "Loaded %s (stub until disk saves phase)." % slot_name
		)
		var del_btn: Button = Button.new()
		del_btn.text = "Delete"
		del_btn.disabled = slot_id == "autosave"
		del_btn.focus_mode = Control.FOCUS_ALL
		del_btn.pressed.connect(func() -> void:
			_slot_summaries[slot_id] = "Empty"
			sum_lbl.text = "Empty"
			_status_label.text = "Cleared %s." % slot_name
		)
		row.add_child(save_btn)
		row.add_child(load_btn)
		row.add_child(del_btn)
		card.add_child(row)
		vb.add_child(card)
