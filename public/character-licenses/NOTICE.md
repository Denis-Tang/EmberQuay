# Third-person character assets

The game ships locally transformed **CC0 1.0 Universal** artwork. See `MakeHuman-CC0.txt` for the license text. No remote fetches or MakeHuman/Blender runtime are required. No Valve models, textures, rigs or animations are included.

| Shipped derivative | Source / original author | Changes |
| --- | --- | --- |
| `src/characters/hm08-data.js` | [MakeHuman hm08 `base.obj`, revision a8bc2d54ff0ac92e78ff71431b1023eda42bf482](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj). Upstream file explicitly dedicates the mesh to CC0; names Data Collection AB, Joel Palmius and Jonas Hauquier. [Bundled asset policy](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md). | The `body` head/neck region is cropped, triangulated and reduced to 3,899 triangles. A cropped `helper-tights` fitting block supplies 4,436 triangles. Both are quantized indexed data; no upstream application code is included. Runtime tailoring adds garment ease, posed elbow/knee creases and original weights. Source OBJ SHA-256: `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c`. |
| `src/characters/face-atlas.js`, palette 0 | [Aksel Skin — Mindfront](https://www.makehumancommunity.org/node/850), `Aksel_Skin_diffuse.png` | Head-only cylindrical rebake, indexed to 256 colors at 384 × 224. No other body regions or maps distributed. |
| Same, palette 1 | [Skin male African middleage — Mindfront](https://www.makehumancommunity.org/node/526), `skin_male_african_middleage.png` | Same adaptation. |
| Same, palette 2 | [Old Eurasian Male — OnlyTheGhosts](https://www.makehumancommunity.org/node/1581), `old_eurasian_male_diffuse.png` | Same adaptation. |

The official [Skins 02 manifest](https://static.makehumancommunity.org/assets/assetpacks/skins02.html) lists each of those three skins, its author, source and **CC0** status individually. The files in the rebake came from its [CC0 archive](https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip). The original textures and archive are not part of this distribution.

**Visual study only, no files reused:** Blender Studio [Snow v4](https://studio.blender.org/characters/snow/v4/) and [Rain v2](https://studio.blender.org/characters/rain/v2/) (both character pages list CC-BY). The preview images informed neck-to-shoulder flow, brow/cheek readability and sleeve overlap; neither meshes, rigs nor image pixels from those characters are used in the game. Garment cuts, field gear, hats, boots, prop, rig behavior and rendering are local work.
