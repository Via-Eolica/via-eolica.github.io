# Via-Eolica 3D wind turbine geometry

The supplied SketchUp COLLADA files `Base_04.dae` and `Blade_04.dae`
are separate parts of the same model: tower plus nacelle and three-bladed rotor.
Both declare inch units (0.0254 m) and Z-up, with no external image textures.
The web asset retains their transformed indexed triangles and diffuse colors.
Its metadata records the SHA-256 of each original without publishing local user paths.
Construction linework/cameras are omitted.

The original supplied Qgis2threejs settings use terrain-relative altitude
+180 m for individual blade models; base scale 0.0456, blade scale 0.045 or
0.0456, Z rotation −270°, variable rotor phase. These are visualization
settings for a reference scene, not measurements of every mapped turbine.
Because its layer settings do not include the geographic feature geometries
or verified CRS for the scene, none of its WTG layer identifiers are matched
to Via-Eolica turbines. Individual blade phase is not matched or animated.

## Dimensions

* Display RD: explicit positive `rotor_diameter_m` / `rd_m` when available,
  otherwise 90 m existing or 185 m project (the established 2D visual sizes).
* Hub height: `hub_height_m` when available; otherwise
  `tip_height_m` / upstream `height_m` minus half the display RD.
  Upstream obstacle height is maximum tip height, not hub height.
* When no height is available, project models use the reference scene hub
  height of 180 m at RD 185 m (scaled by RD for other missing-height records).
  This is marked as a model estimate in the popup, not a technical parameter.
* Maximum swept tip height: hub + RD/2, not the instantaneous height of a
  stationary blade. The rotor is scaled by its maximum measured radial extent.
  Tower height is scaled independently; the nacelle and rotor remain
  connected at the hub. Yaw is a fixed visual convention, not wind direction.
* Ground placement follows the exaggerated DEM relative elevation in the
  pinned MapLibre 4.7.1 custom-layer coordinate system; tower and rotor
  dimensions are not multiplied by terrain exaggeration.

The custom layer is enabled in 3D mode at detail zoom 12.5 and above.
Below it, or if models cannot load, the existing map symbols remain.
Both park toggles and project filters control the model instances independently.
The viewport is culled with a geographic pad; one instanced mesh per
material and model part avoids creating separate full render objects for each
turbine.

To regenerate the model asset from the supplied source files:
```sh
python3 scripts/convert_wind_dae.py Base_04.dae Blade_04.dae data/models/wind-turbine-04.json.gz
```

Tests: `tests/wind-turbines-3d.cjs` uses real MapLibre 4.7.1 and Three.js
0.160.1, with a small deterministic fixture and WebGL.
