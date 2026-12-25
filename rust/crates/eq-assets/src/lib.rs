//! Compact binary map loader (`EQM2`) for Ember Quay's ultra-light Rust engine.
//!
//! Each map stores exact AABB collision hulls, spawn points, `layoutVersion`,
//! district lighting/fog/sky configuration, static scene PointLights,
//! canonical deterministic gate cameras (`vista`, `lane`, `facade`), and
//! frustum-cullable 16m×16m world chunks using a cache-aligned 24-byte vertex
//! format with offline-baked soft solar shadows, crevice/contact AO, and sky visibility.

use bytemuck::{Pod, Zeroable};
use serde::{Deserialize, Serialize};
use std::io::Read;

pub const MAGIC: [u8; 4] = *b"EQM2";
pub const FORMAT_VERSION: u32 = 2;

pub const FLAG_EMISSIVE: u8 = 1 << 0;
pub const FLAG_WET_PAVE: u8 = 1 << 1;
pub const FLAG_METAL: u8 = 1 << 2;
pub const FLAG_WATER: u8 = 1 << 3;
pub const FLAG_GLASS: u8 = 1 << 4;
pub const FLAG_FOLIAGE: u8 = 1 << 5;
pub const FLAG_CURTAIN_WALL: u8 = 1 << 6;
pub const FLAG_ACTOR: u8 = 1 << 7;

pub const MAX_POINT_LIGHTS: usize = 12;
pub const DISTRICT_IDS: &[&str] = &["arcade", "cyber", "harbor", "ridge", "ruins", "garden", "solstice"];

/// 24-byte GPU-ready vertex format.
/// Eliminates runtime shadow maps, GTAO passes, and multi-tap procedural texture fetches.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, Pod, Zeroable)]
pub struct BakedVertex {
    pub pos: [f32; 3],
    /// Quantized unit normal `[nx, ny, nz]` in `[-127, 127]` + material bitflags in `normal_flags[3]`.
    pub normal_flags: [u8; 4],
    /// sRGB vertex albedo `[r, g, b]` + roughness `[0..255]`.
    pub color_rough: [u8; 4],
    /// Offline-baked `[sun_vis (or packed emissive boost), ao, metalness, sky_vis]` in `[0..255]`.
    pub light_meta: [u8; 4],
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct MapBounds {
    pub min_x: f32,
    pub max_x: f32,
    pub min_z: f32,
    pub max_z: f32,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct CollisionBox {
    pub min_x: f32,
    pub max_x: f32,
    pub min_z: f32,
    pub max_z: f32,
    pub bottom: f32,
    pub top: f32,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct SpawnPoint {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct VistaCamera {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub fov: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MapPointLight {
    pub pos: [f32; 3],
    pub range: f32,
    pub color: [f32; 3],
    pub intensity: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MapLighting {
    pub sun_dir: [f32; 3],
    pub sun_color: [f32; 3],
    pub sun_intensity: f32,
    pub hemi_sky: [f32; 3],
    pub hemi_ground: [f32; 3],
    pub hemi_intensity: f32,
    pub fog_color: [f32; 3],
    pub fog_near: f32,
    pub fog_far: f32,
    pub fog_density: f32,
    pub sky_zenith: [f32; 3],
    pub sky_horizon: [f32; 3],
    pub sky_ground: [f32; 3],
    pub accent_color: [f32; 3],
    pub is_cyber: bool,
}

#[derive(Clone, Debug)]
pub struct WorldChunk {
    pub min: [f32; 3],
    pub max: [f32; 3],
    pub vertices: Vec<BakedVertex>,
    pub indices: Vec<u16>,
}

#[derive(Clone, Debug)]
pub struct BakedMap {
    pub id: String,
    pub name_zh: String,
    pub name_en: String,
    pub layout_version: String,
    pub bounds: MapBounds,
    pub default_spawn: SpawnPoint,
    pub vista: VistaCamera,
    pub lane: VistaCamera,
    pub facade: VistaCamera,
    pub lighting: MapLighting,
    pub point_lights: Vec<MapPointLight>,
    pub blocks: Vec<CollisionBox>,
    pub spawns: Vec<SpawnPoint>,
    pub chunks: Vec<WorldChunk>,
}

impl BakedMap {
    pub fn total_triangles(&self) -> usize {
        self.chunks.iter().map(|c| c.indices.len() / 3).sum()
    }

    pub fn total_vertices(&self) -> usize {
        self.chunks.iter().map(|c| c.vertices.len()).sum()
    }

    pub fn gpu_geometry_bytes(&self) -> usize {
        self.chunks
            .iter()
            .map(|c| {
                c.vertices.len() * std::mem::size_of::<BakedVertex>()
                    + c.indices.len() * std::mem::size_of::<u16>()
            })
            .sum()
    }

    /// Parse raw `.eqmap` bytes (auto-detecting gzip if compressed).
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() >= 2 && bytes[0] == 0x1f && bytes[1] == 0x8b {
            let mut decoder = flate2::read::GzDecoder::new(bytes);
            let mut out = Vec::new();
            decoder
                .read_to_end(&mut out)
                .map_err(|e| format!("gzip decode failed: {e}"))?;
            return Self::parse_raw(&out);
        }
        Self::parse_raw(bytes)
    }

    fn parse_raw(data: &[u8]) -> Result<Self, String> {
        let mut r = Reader { data, off: 0 };
        let magic = r.bytes(4)?;
        if magic != MAGIC {
            return Err(format!("invalid .eqmap magic: {magic:?}"));
        }
        let ver = r.u32()?;
        if ver != FORMAT_VERSION {
            return Err(format!("unsupported .eqmap version: {ver}"));
        }

        let id = r.str()?;
        let name_zh = r.str()?;
        let name_en = r.str()?;
        let layout_version = r.str()?;

        let bounds = MapBounds {
            min_x: r.f32()?,
            max_x: r.f32()?,
            min_z: r.f32()?,
            max_z: r.f32()?,
        };
        let default_spawn = SpawnPoint {
            x: r.f32()?,
            y: r.f32()?,
            z: r.f32()?,
            yaw: r.f32()?,
        };
        let vista = r.cam()?;
        let lane = r.cam()?;
        let facade = r.cam()?;

        let lighting = MapLighting {
            sun_dir: [r.f32()?, r.f32()?, r.f32()?],
            sun_color: [r.f32()?, r.f32()?, r.f32()?],
            sun_intensity: r.f32()?,
            hemi_sky: [r.f32()?, r.f32()?, r.f32()?],
            hemi_ground: [r.f32()?, r.f32()?, r.f32()?],
            hemi_intensity: r.f32()?,
            fog_color: [r.f32()?, r.f32()?, r.f32()?],
            fog_near: r.f32()?,
            fog_far: r.f32()?,
            fog_density: r.f32()?,
            sky_zenith: [r.f32()?, r.f32()?, r.f32()?],
            sky_horizon: [r.f32()?, r.f32()?, r.f32()?],
            sky_ground: [r.f32()?, r.f32()?, r.f32()?],
            accent_color: [r.f32()?, r.f32()?, r.f32()?],
            is_cyber: r.u8()? != 0,
        };

        let light_count = r.u32()? as usize;
        let mut point_lights = Vec::with_capacity(light_count);
        for _ in 0..light_count {
            point_lights.push(MapPointLight {
                pos: [r.f32()?, r.f32()?, r.f32()?],
                range: r.f32()?,
                color: [r.f32()?, r.f32()?, r.f32()?],
                intensity: r.f32()?,
            });
        }

        let block_count = r.u32()? as usize;
        let mut blocks = Vec::with_capacity(block_count);
        for _ in 0..block_count {
            blocks.push(CollisionBox {
                min_x: r.f32()?,
                max_x: r.f32()?,
                min_z: r.f32()?,
                max_z: r.f32()?,
                bottom: r.f32()?,
                top: r.f32()?,
            });
        }

        let spawn_count = r.u32()? as usize;
        let mut spawns = Vec::with_capacity(spawn_count);
        for _ in 0..spawn_count {
            spawns.push(SpawnPoint {
                x: r.f32()?,
                y: r.f32()?,
                z: r.f32()?,
                yaw: r.f32()?,
            });
        }

        let chunk_count = r.u32()? as usize;
        let mut chunks = Vec::with_capacity(chunk_count);
        for _ in 0..chunk_count {
            let min = [r.f32()?, r.f32()?, r.f32()?];
            let max = [r.f32()?, r.f32()?, r.f32()?];
            let vert_count = r.u32()? as usize;
            let idx_count = r.u32()? as usize;
            let mut vertices = Vec::with_capacity(vert_count);
            for _ in 0..vert_count {
                let pos = [r.f32()?, r.f32()?, r.f32()?];
                let normal_flags = [r.u8()?, r.u8()?, r.u8()?, r.u8()?];
                let color_rough = [r.u8()?, r.u8()?, r.u8()?, r.u8()?];
                let light_meta = [r.u8()?, r.u8()?, r.u8()?, r.u8()?];
                vertices.push(BakedVertex {
                    pos,
                    normal_flags,
                    color_rough,
                    light_meta,
                });
            }
            let mut indices = Vec::with_capacity(idx_count);
            for _ in 0..idx_count {
                indices.push(r.u16()?);
            }
            chunks.push(WorldChunk {
                min,
                max,
                vertices,
                indices,
            });
        }

        Ok(BakedMap {
            id,
            name_zh,
            name_en,
            layout_version,
            bounds,
            default_spawn,
            vista,
            lane,
            facade,
            lighting,
            point_lights,
            blocks,
            spawns,
            chunks,
        })
    }
}

/// Embedded gzip-compressed baked maps for single-binary portability (Native & WASM).
pub fn load_embedded_map(id: &str) -> Result<BakedMap, String> {
    let bytes: &[u8] = match id {
        "arcade" => include_bytes!("../../../assets/maps/arcade.eqmap.gz"),
        "cyber" => include_bytes!("../../../assets/maps/cyber.eqmap.gz"),
        "harbor" => include_bytes!("../../../assets/maps/harbor.eqmap.gz"),
        "ridge" => include_bytes!("../../../assets/maps/ridge.eqmap.gz"),
        "ruins" => include_bytes!("../../../assets/maps/ruins.eqmap.gz"),
        "garden" => include_bytes!("../../../assets/maps/garden.eqmap.gz"),
        "solstice" => include_bytes!("../../../assets/maps/solstice.eqmap.gz"),
        other => return Err(format!("unknown district: {other}")),
    };
    BakedMap::from_bytes(bytes)
}

/// Exact FNV-1a 64-bit `layoutVersion` hash matching `src/lan-world.js`.
pub fn compute_layout_version(
    bounds: &MapBounds,
    blocks: &[CollisionBox],
    spawns: &[SpawnPoint],
) -> String {
    let q = |n: f32| -> i64 { ((n as f64) * 1e6).round() as i64 };
    let mut text = String::with_capacity(blocks.len() * 48 + spawns.len() * 24 + 64);
    text.push_str("[[");
    text.push_str(&format!(
        "{},{},{},{}",
        q(bounds.min_x),
        q(bounds.max_x),
        q(bounds.min_z),
        q(bounds.max_z)
    ));
    text.push_str("],[");
    for (i, b) in blocks.iter().enumerate() {
        if i > 0 {
            text.push(',');
        }
        text.push_str(&format!(
            "[{},{},{},{},{},{}]",
            q(b.min_x),
            q(b.max_x),
            q(b.min_z),
            q(b.max_z),
            q(b.bottom),
            q(b.top)
        ));
    }
    text.push_str("],[");
    for (i, s) in spawns.iter().enumerate() {
        if i > 0 {
            text.push(',');
        }
        text.push_str(&format!("[{},{},{}]", q(s.x), q(s.z), q(s.yaw)));
    }
    text.push_str("]]");

    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.bytes() {
        hash = (hash ^ (byte as u64)).wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("eq-layout-v1-{hash:016x}")
}

struct Reader<'a> {
    data: &'a [u8],
    off: usize,
}

impl<'a> Reader<'a> {
    fn bytes(&mut self, n: usize) -> Result<&'a [u8], String> {
        if self.off + n > self.data.len() {
            return Err("unexpected EOF in .eqmap".into());
        }
        let s = &self.data[self.off..self.off + n];
        self.off += n;
        Ok(s)
    }
    fn u8(&mut self) -> Result<u8, String> {
        Ok(self.bytes(1)?[0])
    }
    fn u16(&mut self) -> Result<u16, String> {
        let b = self.bytes(2)?;
        Ok(u16::from_le_bytes([b[0], b[1]]))
    }
    fn u32(&mut self) -> Result<u32, String> {
        let b = self.bytes(4)?;
        Ok(u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn f32(&mut self) -> Result<f32, String> {
        let b = self.bytes(4)?;
        Ok(f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    }
    fn cam(&mut self) -> Result<VistaCamera, String> {
        Ok(VistaCamera {
            x: self.f32()?,
            y: self.f32()?,
            z: self.f32()?,
            yaw: self.f32()?,
            pitch: self.f32()?,
            fov: self.f32()?,
        })
    }
    fn str(&mut self) -> Result<String, String> {
        let len = self.u16()? as usize;
        let b = self.bytes(len)?;
        String::from_utf8(b.to_vec()).map_err(|e| format!("invalid utf8: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_six_embedded_maps_load_within_budget() {
        for id in DISTRICT_IDS {
            let map = load_embedded_map(id).expect("embedded map loads");
            assert_eq!(map.id, *id);
            assert!(map.total_triangles() > 1_000, "{id} should have real geometry");
            let max_tris = if *id == "solstice" { 235_000 } else { 210_000 };
            let max_gpu_mb = if *id == "solstice" { 10 } else { 8 };
            assert!(
                map.total_triangles() <= max_tris,
                "{id} exceeded office-laptop triangle budget: {} > {max_tris}",
                map.total_triangles()
            );
            assert!(!map.blocks.is_empty(), "{id} has collision blocks");
            assert!(!map.spawns.is_empty(), "{id} has spawns");
            assert!(
                map.gpu_geometry_bytes() < max_gpu_mb * 1024 * 1024,
                "{id} GPU footprint < {max_gpu_mb}MB"
            );
            assert!(map.point_lights.len() <= MAX_POINT_LIGHTS);
        }
        // Verify neon/turbine/solstice maps retained their real scene point lights
        assert!(load_embedded_map("arcade").unwrap().point_lights.len() >= 8);
        assert!(load_embedded_map("cyber").unwrap().point_lights.len() >= 8);
        assert!(load_embedded_map("solstice").unwrap().point_lights.len() >= 8);
    }
}
