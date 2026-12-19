# Third-Party Data & Asset Licenses

## Map & Geospatial Data

### OpenStreetMap (ODbL 1.0)
- **Attribution:** Map data © OpenStreetMap contributors
- **License:** Open Database License (ODbL) 1.0 — https://opendatacommons.org/licenses/odbl/1-0/
- **Coverage:** Greater Chennai Corporation boundary (`relation/1766358`), highways, footpaths, building footprints, water bodies (Bay of Bengal coastline, Cooum River, Adyar River, Buckingham Canal), railway tracks/stations, parks, landuse polygons, and civic POIs cached under `public/geo/`.
- **Notice:** Derived binary game layers (`roads.bin`, `footpaths.bin`, `buildings.bin`, `water.bin`, `rail.bin`, `landuse.bin`) are compiled offline from OpenStreetMap Overpass API extracts via `tools/fetch_chennai_geo.py` and `tools/build_chennai_geo.py`.

### DataMeet Municipal Spatial Data (CC-BY)
- **Source:** https://github.com/datameet/Municipal_Spatial_Data (`Chennai/Zones.geojson`, `Chennai/Wards.geojson`)
- **License:** Creative Commons Attribution 4.0 International (CC-BY-4.0) — https://creativecommons.org/licenses/by/4.0/
- **Usage:** Greater Chennai Corporation zone/ward polygons and normalized ward population density weights (`public/geo/ward_population.json`).

### MapTiler (Optional External Tile Overlay)
- MapTiler vector/raster tiles are **not** bundled by default. If MapTiler tiles are enabled in a custom build, retain the required attribution: `© MapTiler © OpenStreetMap contributors`.

## Software Libraries & 3D Assets
- **Three.js**, **React**, **Vite**, **Tailwind CSS**, **Vitest**, **lucide-react**, **motion**: respective MIT/open-source licenses in `node_modules/`.
- **Custom 3D GLB assets (`public/models/custom/`)**: compiled locally from source assets in `3d models/` with metadata and checksums tracked in `public/models/custom_manifest.json`.
