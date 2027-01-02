class_name TNagarLandmarks
extends Node3D

## Places real custom Chennai `.glb` hero buildings/props around the T. Nagar pilot slice
## (`env_hindu_temple`, `env_dao_garage`, `env_dao_coffeeshop`, `env_old_bazaar_2`, `env_heritage_block_03`).


static func populate_around_spawn(parent: Node3D, base_pos: Vector3) -> int:
	var placements: Array[Array] = [
		["env_dao_garage", Vector3(-18.0, 0.0, -22.0), 6.2, 16.0, 0.0],
		["env_dao_coffeeshop", Vector3(19.0, 0.0, -18.0), 7.5, 14.0, 90.0],
		["env_old_bazaar_2", Vector3(-22.0, 0.0, 14.0), 9.5, 18.0, 0.0],
		["env_heritage_block_03", Vector3(24.0, 0.0, 18.0), 10.5, 20.0, 180.0],
		["env_hindu_temple", Vector3(0.0, 0.0, -56.0), 18.0, 26.0, 0.0],
	]
	var loaded: int = 0
	for item: Array in placements:
		var glb: Node3D = GlbModelLoader.load_grounded_glb(
			str(item[0]),
			float(item[2]),
			float(item[3]),
			float(item[4])
		)
		if glb != null:
			glb.position = base_pos + (item[1] as Vector3)
			parent.add_child(glb)
			loaded += 1
	return loaded
