# MISSION_DESIGN.md — Marina Nights (1987 Greater Chennai Campaign)

> **Content Notice:** All characters, gangs, crews, officials, and plots are strictly **fictional**.
> Real Chennai landmarks and neighbourhoods are used purely as geographic locations. No real people,
> caste/religion/community groups, or real informal settlements are portrayed as criminal turf.

## Campaign Overview
- **Setting:** 1987 Chennai (Madras) — all 36 missions use strictly `openingYear <= 1987` landmarks.
- **Structure:** 6 Chapters × 6 Missions = **36 Story Missions** (each chapter unlocks the next region).
- **Cast:** 12 fictional characters across mentor, fixer, rival, corrupt-official, film-industry, and harbour-smuggling arcs.
- **New Objective Types Included:** `TAIL_VEHICLE`, `CHASE_ON_TRAIN`, `SABOTAGE`, `SMUGGLE_BY_BOAT`, `PHOTO_SURVEILLANCE`, `BLEND_IN_CROWD`, `FLY_TO`.

## Complete 36-Mission Table

| ID | Ch | Region | Giver | Style | Objective Chain | Start → End | Reward | Unlock |
|---|---|---|---|---|---|---|---:|---|
| `c1_m01` | 1 | `marina_mylapore` | Mani Annadurai | driving | `GO_TO → DELIVER` | `lm_marina_beach → lm_marina_lighthouse` | ₹800 | — |
| `c1_m02` | 1 | `marina_mylapore` | Kavya Nair | stealth_social | `BLEND_IN_CROWD → PHOTO_SURVEILLANCE` | `lm_marina_lighthouse → lm_kapaleeshwarar` | ₹1,200 | — |
| `c1_m03` | 1 | `marina_mylapore` | Kavya Nair | on_foot | `STEALTH → DELIVER` | `lm_kapaleeshwarar → lm_santhome_basilica` | ₹1,500 | — |
| `c1_m04` | 1 | `marina_mylapore` | Mani Annadurai | driving | `TIMED_MULTI_DELIVERY → GO_TO` | `lm_marina_promenade → lm_chepauk_stadium` | ₹1,800 | — |
| `c1_m05` | 1 | `marina_mylapore` | Kavya Nair | set_piece | `SMUGGLE_BY_BOAT → ESCORT` | `lm_besant_nagar_beach → lm_marina_beach` | ₹2,500 | — |
| `c1_m06` | 1 | `marina_mylapore` | Mani Annadurai | set_piece | `RACE_CHECKPOINTS → DEFEND_WAVES → GO_TO` | `lm_marina_lighthouse → lm_lic_building` | ₹4,000 | `central_commerce` |
| `c2_m01` | 2 | `central_commerce` | Selvam Rao | driving | `TIMED_MULTI_DELIVERY → GO_TO` | `lm_pondy_bazaar → lm_lic_building` | ₹2,200 | — |
| `c2_m02` | 2 | `central_commerce` | Kavya Nair | stealth_social | `TAIL_VEHICLE → PHOTO_SURVEILLANCE` | `lm_lic_building → lm_gemini_flyover` | ₹2,600 | — |
| `c2_m03` | 2 | `central_commerce` | Selvam Rao | on_foot | `STEALTH → GO_TO` | `lm_spencers_plaza → lm_pondy_bazaar` | ₹2,800 | — |
| `c2_m04` | 2 | `central_commerce` | Revathi Menon | driving | `RACE_CHECKPOINTS → GO_TO` | `lm_gemini_flyover → lm_madras_hotel_z0` | ₹3,200 | — |
| `c2_m05` | 2 | `central_commerce` | Revathi Menon | stealth_social | `BLEND_IN_CROWD → SABOTAGE` | `lm_madras_hotel_z0 → lm_spencers_plaza` | ₹3,600 | — |
| `c2_m06` | 2 | `central_commerce` | Selvam Rao | set_piece | `DEFEND_WAVES → ESCORT` | `lm_pondy_bazaar → lm_egmore_station` | ₹6,000 | `egmore_transit` |
| `c3_m01` | 3 | `egmore_transit` | Dev Karthik | set_piece | `CHASE_ON_TRAIN → DELIVER` | `lm_egmore_station → lm_chennai_central` | ₹4,200 | — |
| `c3_m02` | 3 | `egmore_transit` | Kavya Nair | stealth_social | `STEALTH → PHOTO_SURVEILLANCE` | `lm_ripon_building → lm_egmore_station` | ₹4,500 | — |
| `c3_m03` | 3 | `egmore_transit` | Dev Karthik | driving | `TIMED_MULTI_DELIVERY` | `lm_cooum_bridge_chintadripet → lm_chennai_central` | ₹4,000 | — |
| `c3_m04` | 3 | `egmore_transit` | Dev Karthik | on_foot | `FOLLOW → KILL_TARGET` | `lm_chennai_central → lm_ripon_building` | ₹4,800 | — |
| `c3_m05` | 3 | `egmore_transit` | Kavya Nair | on_foot | `SABOTAGE → GO_TO` | `lm_egmore_station → lm_cooum_bridge_chintadripet` | ₹5,200 | — |
| `c3_m06` | 3 | `egmore_transit` | Dev Karthik | set_piece | `DEFEND_WAVES → GO_TO` | `lm_chennai_central → lm_parrys_corner` | ₹8,000 | `harbour_george_town` |
| `c4_m01` | 4 | `harbour_george_town` | Inspector V. Doss | stealth_social | `BLEND_IN_CROWD → DELIVER` | `lm_parrys_corner → lm_fort_st_george` | ₹5,500 | — |
| `c4_m02` | 4 | `harbour_george_town` | Inspector V. Doss | on_foot | `STEALTH → PHOTO_SURVEILLANCE` | `lm_fort_st_george → lm_chennai_harbour` | ₹6,000 | — |
| `c4_m03` | 4 | `harbour_george_town` | Captain Murugan | driving | `ESCORT → GO_TO` | `lm_chennai_harbour → lm_parrys_corner` | ₹6,400 | — |
| `c4_m04` | 4 | `harbour_george_town` | Kavya Nair | on_foot | `SABOTAGE → KILL_TARGET` | `lm_chennai_harbour → lm_fort_st_george` | ₹6,800 | — |
| `c4_m05` | 4 | `harbour_george_town` | Captain Murugan | set_piece | `SMUGGLE_BY_BOAT → GO_TO` | `lm_chennai_harbour → lm_marina_beach` | ₹7,500 | — |
| `c4_m06` | 4 | `harbour_george_town` | Inspector V. Doss | set_piece | `KILL_TARGET → RACE_CHECKPOINTS → GO_TO` | `lm_chennai_harbour → lm_anna_nagar_tower` | ₹10,000 | `anna_nagar_north` |
| `c5_m01` | 5 | `anna_nagar_north` | Victor Das | driving | `RACE_CHECKPOINTS` | `lm_anna_nagar_tower → lm_perambur_works` | ₹7,500 | — |
| `c5_m02` | 5 | `anna_nagar_north` | Deepa Sharma | set_piece | `CHASE_ON_TRAIN → DELIVER` | `lm_perambur_works → lm_perambur_crossing` | ₹8,000 | — |
| `c5_m03` | 5 | `anna_nagar_north` | Deepa Sharma | stealth_social | `STEALTH → PHOTO_SURVEILLANCE` | `lm_perambur_works → lm_anna_nagar_tower` | ₹8,200 | — |
| `c5_m04` | 5 | `anna_nagar_north` | Victor Das | stealth_social | `TAIL_VEHICLE → BLEND_IN_CROWD` | `lm_anna_nagar_tower → lm_perambur_crossing` | ₹8,600 | — |
| `c5_m05` | 5 | `anna_nagar_north` | Deepa Sharma | on_foot | `DEFEND_WAVES → SABOTAGE` | `lm_perambur_works → lm_anna_nagar_tower` | ₹9,200 | — |
| `c5_m06` | 5 | `anna_nagar_north` | Victor Das | set_piece | `RACE_CHECKPOINTS → GO_TO` | `lm_anna_nagar_tower → lm_guindy_estate` | ₹12,000 | `guindy_south` |
| `c6_m01` | 6 | `guindy_south` | P. Rathnavel | stealth_social | `STEALTH → SABOTAGE` | `lm_guindy_estate → lm_adyar_bus_depot` | ₹9,500 | — |
| `c6_m02` | 6 | `guindy_south` | Mani Annadurai | driving | `ESCORT → TIMED_MULTI_DELIVERY` | `lm_adyar_bus_depot → lm_adyar_bridge` | ₹10,500 | — |
| `c6_m03` | 6 | `guindy_south` | Kavya Nair | on_foot | `PHOTO_SURVEILLANCE → KILL_TARGET` | `lm_st_thomas_mount → lm_guindy_estate` | ₹11,000 | — |
| `c6_m04` | 6 | `guindy_south` | Captain Leela | set_piece | `FLY_TO → FLY_TO → FLY_TO` | `lm_chennai_airport → lm_marina_lighthouse` | ₹13,500 | — |
| `c6_m05` | 6 | `guindy_south` | Victor Das | driving | `FOLLOW → DEFEND_WAVES` | `lm_madhya_kailash → lm_adyar_bridge` | ₹14,500 | — |
| `c6_m06` | 6 | `guindy_south` | Kavya Nair | set_piece | `KILL_TARGET → FLY_TO → GO_TO` | `lm_guindy_estate → lm_marina_beach` | ₹25,000 | `outer_corridor` |
