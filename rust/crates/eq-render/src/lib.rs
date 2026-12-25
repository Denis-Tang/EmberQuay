//! Ultra-lightweight single-pass Forward `wgpu` renderer designed to run native 2K
//! (`2560×1440`) smoothly on thin-and-light office laptops with integrated GPUs,
//! as well as WebGPU/WebGL2 in browsers and headless offscreen Vulkan/DX12 for CI gates.

#[cfg(not(target_arch = "wasm32"))]
pub mod gates;
pub mod hud;
pub mod models;

use bytemuck::{Pod, Zeroable};
use eq_assets::{BakedMap, BakedVertex, MapLighting, MapPointLight, MAX_POINT_LIGHTS};
use eq_core::protocol::ActorSnapshot;
use eq_core::weapons::{gameplay_fov, WeaponKind};
use glam::{Mat4, Vec3, Vec4};
use hud::{build_hud, HudBatch, HudState, HudVertex};
use models::{append_actors_mesh, build_viewmodel_mesh, MeshBuilder};
use wgpu::util::DeviceExt;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RenderPreset {
    /// Native 2K (`2560×1440` or full monitor resolution), 100% scale, zero-copy direct swapchain.
    Native2K,
    /// Office-laptop Eco 2K: 78% 3D world resolution (~1.65× fewer pixels) + crisp native 2K HUD.
    OfficeEco2K,
    /// Competitive 1080p cap for 144Hz+ panels on older integrated GPUs + crisp native 2K HUD.
    MaxFps1080p,
}

impl RenderPreset {
    pub fn label(self) -> &'static str {
        match self {
            RenderPreset::Native2K => "NATIVE 2K ULTRA-LIGHT",
            RenderPreset::OfficeEco2K => "2K OFFICE ECO (78% + 2K HUD)",
            RenderPreset::MaxFps1080p => "1080P MAX FPS + 2K HUD",
        }
    }

    pub fn detail_strength(self) -> f32 {
        match self {
            RenderPreset::Native2K => 1.0,
            RenderPreset::OfficeEco2K => 0.85,
            RenderPreset::MaxFps1080p => 0.72,
        }
    }

    pub fn scene_size(self, out_w: u32, out_h: u32) -> (u32, u32) {
        match self {
            RenderPreset::Native2K => (out_w.max(1), out_h.max(1)),
            RenderPreset::OfficeEco2K => (
                ((out_w as f32 * 0.78).round() as u32).max(320),
                ((out_h as f32 * 0.78).round() as u32).max(180),
            ),
            RenderPreset::MaxFps1080p => {
                if out_h <= 1080 {
                    (out_w.max(1), out_h.max(1))
                } else {
                    let s = 1080.0 / out_h as f32;
                    (
                        ((out_w as f32 * s).round() as u32).max(320),
                        1080,
                    )
                }
            }
        }
    }
}

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
struct FrameUniforms {
    view_proj: [[f32; 4]; 4],
    inv_view_proj: [[f32; 4]; 4],
    camera_pos: [f32; 4],
    sun_dir: [f32; 4],
    sun_color: [f32; 4],
    hemi_sky: [f32; 4],
    hemi_ground: [f32; 4],
    fog_color: [f32; 4],
    fog_params: [f32; 4],
    sky_zenith: [f32; 4],
    sky_horizon: [f32; 4],
    sky_ground: [f32; 4],
    accent_color: [f32; 4],
    muzzle_pos: [f32; 4],
    diag_params: [f32; 4],
    light_pos_range: [[f32; 4]; MAX_POINT_LIGHTS],
    light_col_int: [[f32; 4]; MAX_POINT_LIGHTS],
}

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
struct VmUniforms {
    view_proj: [[f32; 4]; 4],
    model: [[f32; 4]; 4],
    rim_color: [f32; 4],
}

pub struct RenderStats {
    pub draw_calls: u32,
    pub visible_triangles: u32,
    pub visible_chunks: u32,
    pub total_chunks: u32,
}

struct GpuChunk {
    min: Vec3,
    max: Vec3,
    vbuf: wgpu::Buffer,
    ibuf: wgpu::Buffer,
    index_count: u32,
}

struct GpuMesh {
    vbuf: wgpu::Buffer,
    ibuf: wgpu::Buffer,
    index_count: u32,
}

pub const WORLD_MSAA_SAMPLES: u32 = 4;

struct SceneTargets {
    width: u32,
    height: u32,
    is_scaled: bool,
    _msaa_color_tex: wgpu::Texture,
    msaa_color_view: wgpu::TextureView,
    _msaa_depth_tex: wgpu::Texture,
    msaa_depth_view: wgpu::TextureView,
    _resolved_color_tex: Option<wgpu::Texture>,
    resolved_color_view: Option<wgpu::TextureView>,
    blit_bind: Option<wgpu::BindGroup>,
}

#[derive(Clone, Copy, Debug)]
pub struct TracerFx {
    pub start: Vec3,
    pub end: Vec3,
    pub color: [u8; 3],
    pub radius: f32,
}

pub struct ViewmodelState {
    pub visible: bool,
    pub weapon: WeaponKind,
    pub ads_blend: f32,
    pub bob_phase: f32,
    pub move_speed: f32,
    pub recoil_kick: f32,
    pub reload_progress: f32,
    pub equip_progress: f32,
    pub slash_progress: f32,
    pub muzzle_flash: f32,
}

pub struct CameraView {
    pub pos: Vec3,
    pub yaw: f32,
    pub pitch: f32,
    pub fov_deg: f32,
}

impl CameraView {
    pub fn from_actor(pos: Vec3, yaw: f32, pitch: f32, weapon: WeaponKind, ads_blend: f32) -> Self {
        Self {
            pos,
            yaw,
            pitch,
            fov_deg: gameplay_fov(weapon, ads_blend),
        }
    }

    pub fn view_matrix(&self) -> Mat4 {
        let rot = Mat4::from_rotation_y(self.yaw) * Mat4::from_rotation_x(self.pitch);
        let cam_world = Mat4::from_translation(self.pos) * rot;
        cam_world.inverse()
    }
}

struct Frustum {
    planes: [Vec4; 6],
}

impl Frustum {
    fn from_view_proj(vp: Mat4) -> Self {
        let m = vp.transpose();
        let r0 = m.x_axis;
        let r1 = m.y_axis;
        let r2 = m.z_axis;
        let r3 = m.w_axis;
        let mut planes = [
            r3 + r0, // Left
            r3 - r0, // Right
            r3 + r1, // Bottom
            r3 - r1, // Top
            r2,      // Near (WebGPU [0..1] Z!)
            r3 - r2, // Far
        ];
        for p in &mut planes {
            let l = p.truncate().length().max(1e-6);
            *p /= l;
        }
        Self { planes }
    }

    #[inline]
    fn intersects_aabb(&self, min: Vec3, max: Vec3) -> bool {
        for p in &self.planes {
            let px = if p.x >= 0.0 { max.x } else { min.x };
            let py = if p.y >= 0.0 { max.y } else { min.y };
            let pz = if p.z >= 0.0 { max.z } else { min.z };
            if p.x * px + p.y * py + p.z * pz + p.w < -0.5 {
                return false;
            }
        }
        true
    }
}

#[inline]
fn srgb_to_linear_f32(c: f32) -> f32 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

/// Core single-pass forward renderer usable on native window swapchains,
/// WASM canvas surfaces, and headless offscreen 2K verification textures.
pub struct WorldRenderer {
    color_format: wgpu::TextureFormat,
    msaa_samples: u32,
    vm_subpixel_offset: [f32; 2],
    diag_mode: u32,
    festival_twilight: f32,
    is_open_world: bool,
    sky_only: bool,
    sky_pipeline: wgpu::RenderPipeline,
    world_pipeline: wgpu::RenderPipeline,
    vm_pipeline: wgpu::RenderPipeline,
    blit_pipeline: wgpu::RenderPipeline,
    hud_pipeline: wgpu::RenderPipeline,

    frame_buf: wgpu::Buffer,
    frame_bind: wgpu::BindGroup,
    vm_buf: wgpu::Buffer,
    vm_bind: wgpu::BindGroup,
    blit_layout: wgpu::BindGroupLayout,
    blit_sampler: wgpu::Sampler,

    depth_tex: wgpu::Texture,
    depth_view: wgpu::TextureView,
    scene_targets: Option<SceneTargets>,
    width: u32,
    height: u32,

    chunks: Vec<GpuChunk>,
    lighting: MapLighting,
    point_lights: Vec<MapPointLight>,
    viewmodels: [GpuMesh; 4],

    dyn_builder: MeshBuilder,
    dyn_vbuf: wgpu::Buffer,
    dyn_ibuf: wgpu::Buffer,
    dyn_vcap: usize,
    dyn_icap: usize,

    hud_batch: HudBatch,
    hud_vbuf: wgpu::Buffer,
    hud_vcap: usize,
}

impl WorldRenderer {
    pub fn preferred_msaa_samples(adapter: &wgpu::Adapter, format: wgpu::TextureFormat) -> u32 {
        let flags = adapter.get_texture_format_features(format).flags;
        if flags.contains(wgpu::TextureFormatFeatureFlags::MULTISAMPLE_X4) {
            WORLD_MSAA_SAMPLES
        } else {
            1
        }
    }

    pub fn new(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        color_format: wgpu::TextureFormat,
        width: u32,
        height: u32,
        map: &BakedMap,
    ) -> Self {
        Self::new_with_samples(device, queue, color_format, width, height, map, WORLD_MSAA_SAMPLES)
    }

    pub fn new_with_samples(
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        color_format: wgpu::TextureFormat,
        width: u32,
        height: u32,
        map: &BakedMap,
        msaa_samples: u32,
    ) -> Self {
        let msaa_samples = if msaa_samples >= 4 { 4 } else { 1 };
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("eq-forward-shaders"),
            source: wgpu::ShaderSource::Wgsl(include_str!("shaders.wgsl").into()),
        });

        let (grain_view, grain_samp) = create_micro_grain_texture(device, queue);

        let frame_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("frame-bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });

        let vm_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("vm-bgl"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });

        let blit_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("blit-bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let blit_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("eq-blit-samp"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });

        let frame_buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("frame-ubo"),
            size: std::mem::size_of::<FrameUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let frame_bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("frame-bg"),
            layout: &frame_layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: frame_buf.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&grain_view) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(&grain_samp) },
            ],
        });

        let vm_buf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("vm-ubo"),
            size: std::mem::size_of::<VmUniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let vm_bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("vm-bg"),
            layout: &vm_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: vm_buf.as_entire_binding(),
            }],
        });

        let world_vlayout = wgpu::VertexBufferLayout {
            array_stride: std::mem::size_of::<BakedVertex>() as u64,
            step_mode: wgpu::VertexStepMode::Vertex,
            attributes: &[
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x3, offset: 0, shader_location: 0 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Uint8x4, offset: 12, shader_location: 1 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Unorm8x4, offset: 16, shader_location: 2 },
                wgpu::VertexAttribute { format: wgpu::VertexFormat::Unorm8x4, offset: 20, shader_location: 3 },
            ],
        };

        let sky_pipe_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("sky-pl"),
            bind_group_layouts: &[&frame_layout],
            push_constant_ranges: &[],
        });
        let sky_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("sky-pipeline"),
            layout: Some(&sky_pipe_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_sky"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_sky"),
                targets: &[Some(wgpu::ColorTargetState {
                    format: color_format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: false,
                depth_compare: wgpu::CompareFunction::LessEqual,
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: msaa_samples,
                mask: !0,
                alpha_to_coverage_enabled: false,
            },
            multiview: None,
            cache: None,
        });

        let world_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("world-pipeline"),
            layout: Some(&sky_pipe_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_world"),
                buffers: &[world_vlayout.clone()],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_world"),
                targets: &[Some(wgpu::ColorTargetState {
                    format: color_format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                cull_mode: Some(wgpu::Face::Back),
                front_face: wgpu::FrontFace::Ccw,
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: true,
                depth_compare: wgpu::CompareFunction::Less,
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: wgpu::MultisampleState {
                count: msaa_samples,
                mask: !0,
                alpha_to_coverage_enabled: false,
            },
            multiview: None,
            cache: None,
        });

        let vm_pipe_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("vm-pl"),
            bind_group_layouts: &[&frame_layout, &vm_layout],
            push_constant_ranges: &[],
        });
        let vm_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("vm-pipeline"),
            layout: Some(&vm_pipe_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_viewmodel"),
                buffers: &[world_vlayout],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_viewmodel"),
                targets: &[Some(wgpu::ColorTargetState {
                    format: color_format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                cull_mode: Some(wgpu::Face::Back),
                front_face: wgpu::FrontFace::Ccw,
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth32Float,
                depth_write_enabled: true,
                depth_compare: wgpu::CompareFunction::Less,
                stencil: Default::default(),
                bias: Default::default(),
            }),
            multisample: Default::default(),
            multiview: None,
            cache: None,
        });

        let blit_pipe_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("blit-pl"),
            bind_group_layouts: &[&blit_layout],
            push_constant_ranges: &[],
        });
        let blit_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("blit-pipeline"),
            layout: Some(&blit_pipe_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_blit"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_blit"),
                targets: &[Some(wgpu::ColorTargetState {
                    format: color_format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview: None,
            cache: None,
        });

        let hud_pipe_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("hud-pl"),
            bind_group_layouts: &[],
            push_constant_ranges: &[],
        });
        let hud_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("hud-pipeline"),
            layout: Some(&hud_pipe_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_hud"),
                buffers: &[wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<HudVertex>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &[
                        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x2, offset: 0, shader_location: 0 },
                        wgpu::VertexAttribute { format: wgpu::VertexFormat::Float32x4, offset: 8, shader_location: 1 },
                    ],
                }],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_hud"),
                targets: &[Some(wgpu::ColorTargetState {
                    format: color_format,
                    blend: Some(wgpu::BlendState::ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview: None,
            cache: None,
        });

        let (depth_tex, depth_view) = create_depth_target(device, width, height, 1);

        let viewmodels = [
            upload_mesh(device, &build_viewmodel_mesh(WeaponKind::Rifle)),
            upload_mesh(device, &build_viewmodel_mesh(WeaponKind::Sniper)),
            upload_mesh(device, &build_viewmodel_mesh(WeaponKind::Knife)),
            upload_mesh(device, &build_viewmodel_mesh(WeaponKind::Pistol)),
        ];

        let dyn_vcap = 24_576;
        let dyn_icap = 49_152;
        let dyn_vbuf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("dyn-vbuf"),
            size: (dyn_vcap * std::mem::size_of::<BakedVertex>()) as u64,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let dyn_ibuf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("dyn-ibuf"),
            size: (dyn_icap * std::mem::size_of::<u16>()) as u64,
            usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let hud_vcap = 98_304;
        let hud_vbuf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("hud-vbuf"),
            size: (hud_vcap * std::mem::size_of::<HudVertex>()) as u64,
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let mut renderer = Self {
            color_format,
            msaa_samples,
            vm_subpixel_offset: [0.0, 0.0],
            diag_mode: 0,
            festival_twilight: 0.0,
            is_open_world: false,
            sky_only: false,
            sky_pipeline,
            world_pipeline,
            vm_pipeline,
            blit_pipeline,
            hud_pipeline,
            frame_buf,
            frame_bind,
            vm_buf,
            vm_bind,
            blit_layout,
            blit_sampler,
            depth_tex,
            depth_view,
            scene_targets: None,
            width: width.max(1),
            height: height.max(1),
            chunks: Vec::new(),
            lighting: map.lighting,
            point_lights: map.point_lights.clone(),
            viewmodels,
            dyn_builder: MeshBuilder::default(),
            dyn_vbuf,
            dyn_ibuf,
            dyn_vcap,
            dyn_icap,
            hud_batch: HudBatch::default(),
            hud_vbuf,
            hud_vcap,
        };
        renderer.load_map(device, map);
        renderer
    }

    pub fn set_viewmodel_subpixel_offset(&mut self, dx_px: f32, dy_px: f32) {
        self.vm_subpixel_offset = [dx_px, dy_px];
    }

    pub fn set_diag_mode(&mut self, mode: u32) {
        self.diag_mode = mode.min(4);
    }

    pub fn diag_mode(&self) -> u32 {
        self.diag_mode
    }

    pub fn set_festival_twilight(&mut self, amount: f32) {
        self.festival_twilight = amount.clamp(0.0, 1.0);
    }

    pub fn festival_twilight(&self) -> f32 {
        self.festival_twilight
    }

    pub fn set_sky_only(&mut self, sky_only: bool) {
        self.sky_only = sky_only;
    }

    pub fn load_map(&mut self, device: &wgpu::Device, map: &BakedMap) {
        self.lighting = map.lighting;
        self.point_lights = map.point_lights.clone();
        let span_x = map.bounds.max_x - map.bounds.min_x;
        let span_z = map.bounds.max_z - map.bounds.min_z;
        self.is_open_world = span_x >= 100.0 || span_z >= 100.0;
        self.chunks = map
            .chunks
            .iter()
            .filter(|c| !c.indices.is_empty())
            .map(|c| {
                let vbuf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("chunk-vbuf"),
                    contents: bytemuck::cast_slice(&c.vertices),
                    usage: wgpu::BufferUsages::VERTEX,
                });
                let ibuf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("chunk-ibuf"),
                    contents: bytemuck::cast_slice(&c.indices),
                    usage: wgpu::BufferUsages::INDEX,
                });
                GpuChunk {
                    min: Vec3::from_array(c.min),
                    max: Vec3::from_array(c.max),
                    vbuf,
                    ibuf,
                    index_count: c.indices.len() as u32,
                }
            })
            .collect();
    }

    pub fn resize(&mut self, device: &wgpu::Device, width: u32, height: u32) {
        let w = width.max(1);
        let h = height.max(1);
        if w == self.width && h == self.height {
            return;
        }
        self.width = w;
        self.height = h;
        let (tex, view) = create_depth_target(device, w, h, 1);
        self.depth_tex = tex;
        self.depth_view = view;
        self.scene_targets = None;
    }

    fn ensure_scene_targets(&mut self, device: &wgpu::Device, sw: u32, sh: u32, is_scaled: bool) {
        let needs_new = match &self.scene_targets {
            Some(t) => t.width != sw || t.height != sh || t.is_scaled != is_scaled,
            None => true,
        };
        if !needs_new {
            return;
        }
        let msaa_color_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("eq-msaa-color"),
            size: wgpu::Extent3d { width: sw, height: sh, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: self.msaa_samples,
            dimension: wgpu::TextureDimension::D2,
            format: self.color_format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });
        let msaa_color_view = msaa_color_tex.create_view(&Default::default());
        let (msaa_depth_tex, msaa_depth_view) = create_depth_target(device, sw, sh, self.msaa_samples);

        let (resolved_color_tex, resolved_color_view, blit_bind) = if is_scaled {
            let tex = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("eq-scaled-resolved"),
                size: wgpu::Extent3d { width: sw, height: sh, depth_or_array_layers: 1 },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: self.color_format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            });
            let view = tex.create_view(&Default::default());
            let bg = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("eq-blit-bg"),
                layout: &self.blit_layout,
                entries: &[
                    wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) },
                    wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&self.blit_sampler) },
                ],
            });
            (Some(tex), Some(view), Some(bg))
        } else {
            (None, None, None)
        };

        self.scene_targets = Some(SceneTargets {
            width: sw,
            height: sh,
            is_scaled,
            _msaa_color_tex: msaa_color_tex,
            msaa_color_view,
            _msaa_depth_tex: msaa_depth_tex,
            msaa_depth_view,
            _resolved_color_tex: resolved_color_tex,
            resolved_color_view,
            blit_bind,
        });
    }

    #[allow(clippy::too_many_arguments)]
    pub fn render_frame(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        target_view: &wgpu::TextureView,
        camera: &CameraView,
        actors: &[ActorSnapshot],
        self_id: Option<&str>,
        tracers: &[TracerFx],
        vm_state: &ViewmodelState,
        hud_state: Option<&HudState<'_>>,
        preset: RenderPreset,
        time: f32,
    ) -> RenderStats {
        let (scene_w, scene_h) = preset.scene_size(self.width, self.height);
        let use_scaled = scene_w != self.width || scene_h != self.height;
        self.ensure_scene_targets(device, scene_w, scene_h, use_scaled);

        let aspect = (self.width as f32) / (self.height as f32).max(1.0);
        let proj = Mat4::perspective_rh(camera.fov_deg.to_radians(), aspect, 0.14, 560.0);
        let view = camera.view_matrix();
        let vp = proj * view;
        let inv_vp = vp.inverse();
        let frustum = Frustum::from_view_proj(vp);

        let mut light_pos_range = [[0.0f32; 4]; MAX_POINT_LIGHTS];
        let mut light_col_int = [[0.0f32; 4]; MAX_POINT_LIGHTS];
        let num_lights = self.point_lights.len().min(MAX_POINT_LIGHTS);
        for (i, pl) in self.point_lights.iter().take(num_lights).enumerate() {
            light_pos_range[i] = [pl.pos[0], pl.pos[1], pl.pos[2], pl.range];
            light_col_int[i] = [
                srgb_to_linear_f32(pl.color[0]),
                srgb_to_linear_f32(pl.color[1]),
                srgb_to_linear_f32(pl.color[2]),
                pl.intensity,
            ];
        }

        let l = self.lighting;
        let frame_u = FrameUniforms {
            view_proj: vp.to_cols_array_2d(),
            inv_view_proj: inv_vp.to_cols_array_2d(),
            camera_pos: [camera.pos.x, camera.pos.y, camera.pos.z, time],
            sun_dir: [l.sun_dir[0], l.sun_dir[1], l.sun_dir[2], l.sun_intensity],
            sun_color: [l.sun_color[0], l.sun_color[1], l.sun_color[2], if l.is_cyber { 1.0 } else { 0.0 }],
            hemi_sky: [l.hemi_sky[0], l.hemi_sky[1], l.hemi_sky[2], l.hemi_intensity],
            hemi_ground: [l.hemi_ground[0], l.hemi_ground[1], l.hemi_ground[2], preset.detail_strength()],
            fog_color: [l.fog_color[0], l.fog_color[1], l.fog_color[2], l.fog_density],
            fog_params: [l.fog_near, l.fog_far, vm_state.muzzle_flash * 2.4, 1.08],
            sky_zenith: [l.sky_zenith[0], l.sky_zenith[1], l.sky_zenith[2], scene_w as f32],
            sky_horizon: [l.sky_horizon[0], l.sky_horizon[1], l.sky_horizon[2], scene_h as f32],
            sky_ground: [l.sky_ground[0], l.sky_ground[1], l.sky_ground[2], if self.is_open_world { 1.0 } else { 0.0 }],
            accent_color: [l.accent_color[0], l.accent_color[1], l.accent_color[2], 1.0],
            muzzle_pos: [camera.pos.x, camera.pos.y - 0.1, camera.pos.z, num_lights as f32],
            diag_params: [
                self.diag_mode as f32,
                self.festival_twilight,
                if self.color_format.is_srgb() { 0.0 } else { 1.0 },
                0.0,
            ],
            light_pos_range,
            light_col_int,
        };
        queue.write_buffer(&self.frame_buf, 0, bytemuck::bytes_of(&frame_u));

        // Build dynamic actors + tracers batch (1 single draw call!)
        self.dyn_builder.clear();
        append_actors_mesh(&mut self.dyn_builder, actors, self_id, time);
        for tr in tracers {
            self.dyn_builder.add_tracer(tr.start, tr.end, tr.radius, tr.color);
        }
        let dyn_indices = self.dyn_builder.indices.len() as u32;
        if dyn_indices > 0 {
            if self.dyn_builder.vertices.len() > self.dyn_vcap {
                self.dyn_vcap = self.dyn_builder.vertices.len().next_power_of_two();
                self.dyn_vbuf = device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("dyn-vbuf"),
                    size: (self.dyn_vcap * std::mem::size_of::<BakedVertex>()) as u64,
                    usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                });
            }
            if self.dyn_builder.indices.len() > self.dyn_icap {
                self.dyn_icap = self.dyn_builder.indices.len().next_power_of_two();
                self.dyn_ibuf = device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("dyn-ibuf"),
                    size: (self.dyn_icap * std::mem::size_of::<u16>()) as u64,
                    usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
                    mapped_at_creation: false,
                });
            }
            queue.write_buffer(&self.dyn_vbuf, 0, bytemuck::cast_slice(&self.dyn_builder.vertices));
            queue.write_buffer(&self.dyn_ibuf, 0, bytemuck::cast_slice(&self.dyn_builder.indices));
        }

        // Viewmodel transform
        if vm_state.visible {
            let base_vm_proj = Mat4::perspective_rh(51.0_f32.to_radians(), aspect, 0.015, 12.0);
            let vm_proj = if self.vm_subpixel_offset[0] != 0.0 || self.vm_subpixel_offset[1] != 0.0 {
                Mat4::from_translation(Vec3::new(
                    2.0 * self.vm_subpixel_offset[0] / self.width as f32,
                    -2.0 * self.vm_subpixel_offset[1] / self.height as f32,
                    0.0,
                )) * base_vm_proj
            } else {
                base_vm_proj
            };
            let bob_amt = (vm_state.move_speed / 5.5).min(1.2) * (1.0 - vm_state.ads_blend * 0.72);
            let bx = (vm_state.bob_phase * 0.5).cos() * 0.009 * bob_amt;
            let by = vm_state.bob_phase.sin().abs() * -0.011 * bob_amt;
            let hip = match vm_state.weapon {
                WeaponKind::Rifle => Vec3::new(0.185, -0.185, -0.34),
                WeaponKind::Sniper => Vec3::new(0.195, -0.195, -0.32),
                WeaponKind::Pistol => Vec3::new(0.145, -0.165, -0.31),
                WeaponKind::Knife => Vec3::new(0.165, -0.175, -0.34),
            };
            let ads = match vm_state.weapon {
                WeaponKind::Rifle => Vec3::new(0.0, -0.088, -0.25),
                WeaponKind::Pistol => Vec3::new(0.0, -0.046, -0.24),
                _ => hip,
            };
            let pos = hip.lerp(ads, vm_state.ads_blend)
                + Vec3::new(
                    bx - vm_state.slash_progress * 0.14,
                    by - vm_state.reload_progress * 0.15 - (1.0 - vm_state.equip_progress) * 0.24,
                    vm_state.recoil_kick * 0.055 - vm_state.slash_progress * 0.16,
                );
            let rot = Mat4::from_rotation_x(
                vm_state.recoil_kick * 0.14 - vm_state.reload_progress * 0.45 - vm_state.slash_progress * 0.55,
            ) * Mat4::from_rotation_z(vm_state.reload_progress * 0.38 + vm_state.slash_progress * 0.65);
            let model = Mat4::from_translation(pos) * rot;
            let vm_u = VmUniforms {
                view_proj: vm_proj.to_cols_array_2d(),
                model: model.to_cols_array_2d(),
                rim_color: [l.accent_color[0], l.accent_color[1], l.accent_color[2], vm_state.muzzle_flash],
            };
            queue.write_buffer(&self.vm_buf, 0, bytemuck::bytes_of(&vm_u));
        }

        // HUD vertex batch (always native 2K crispness!)
        let mut hud_verts = 0u32;
        if let Some(hst) = hud_state {
            build_hud(&mut self.hud_batch, self.width, self.height, hst);
            hud_verts = self.hud_batch.vertices.len() as u32;
            if hud_verts > 0 {
                if self.hud_batch.vertices.len() > self.hud_vcap {
                    self.hud_vcap = self.hud_batch.vertices.len().next_power_of_two();
                    self.hud_vbuf = device.create_buffer(&wgpu::BufferDescriptor {
                        label: Some("hud-vbuf"),
                        size: (self.hud_vcap * std::mem::size_of::<HudVertex>()) as u64,
                        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                        mapped_at_creation: false,
                    });
                }
                queue.write_buffer(&self.hud_vbuf, 0, bytemuck::cast_slice(&self.hud_batch.vertices));
            }
        }

        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("eq-frame-encoder"),
        });

        let mut draw_calls = 0u32;
        let mut visible_tris = 0u32;
        let mut visible_chunks = 0u32;

        let st = self.scene_targets.as_ref().unwrap();
        let resolve_view = st.resolved_color_view.as_ref().unwrap_or(target_view);
        let (pass_color_view, pass_resolve_target, pass_store_op) = if self.msaa_samples > 1 {
            (&st.msaa_color_view, Some(resolve_view), wgpu::StoreOp::Discard)
        } else {
            (resolve_view, None, wgpu::StoreOp::Store)
        };

        // Pass 1: World + Actors + Sky with hardware 4x MSAA (resolves directly into swapchain
        // with StoreOp::Discard on MSAA color & depth -> stays in tile/L2 cache on office iGPUs!)
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("eq-world-pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: pass_color_view,
                    resolve_target: pass_resolve_target,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color { r: 0.08, g: 0.11, b: 0.16, a: 1.0 }),
                        store: pass_store_op,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &st.msaa_depth_view,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Discard,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });

            if !self.sky_only {
                pass.set_pipeline(&self.world_pipeline);
                pass.set_bind_group(0, &self.frame_bind, &[]);
                for ch in &self.chunks {
                    if !frustum.intersects_aabb(ch.min, ch.max) {
                        continue;
                    }
                    pass.set_vertex_buffer(0, ch.vbuf.slice(..));
                    pass.set_index_buffer(ch.ibuf.slice(..), wgpu::IndexFormat::Uint16);
                    pass.draw_indexed(0..ch.index_count, 0, 0..1);
                    draw_calls += 1;
                    visible_tris += ch.index_count / 3;
                    visible_chunks += 1;
                }

                if dyn_indices > 0 {
                    pass.set_vertex_buffer(0, self.dyn_vbuf.slice(..));
                    pass.set_index_buffer(self.dyn_ibuf.slice(..), wgpu::IndexFormat::Uint16);
                    pass.draw_indexed(0..dyn_indices, 0, 0..1);
                    draw_calls += 1;
                    visible_tris += dyn_indices / 3;
                }
            }

            pass.set_pipeline(&self.sky_pipeline);
            pass.set_bind_group(0, &self.frame_bind, &[]);
            pass.draw(0..3, 0..1);
            draw_calls += 1;
        }

        // Optional linear blit from scaled 3D scene buffer to full native 2K swapchain (Eco / 1080p only!)
        if let Some(blit_bg) = &st.blit_bind {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("eq-blit-pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.blit_pipeline);
            pass.set_bind_group(0, blit_bg, &[]);
            pass.draw(0..3, 0..1);
            draw_calls += 1;
        }

        // Pass 2: First-person viewmodel at full native 2K crispness
        if vm_state.visible {
            let mesh = &self.viewmodels[vm_state.weapon.index()];
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("eq-viewmodel-pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &self.depth_view,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Discard,
                    }),
                    stencil_ops: None,
                }),
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.vm_pipeline);
            pass.set_bind_group(0, &self.frame_bind, &[]);
            pass.set_bind_group(1, &self.vm_bind, &[]);
            pass.set_vertex_buffer(0, mesh.vbuf.slice(..));
            pass.set_index_buffer(mesh.ibuf.slice(..), wgpu::IndexFormat::Uint16);
            pass.draw_indexed(0..mesh.index_count, 0, 0..1);
            draw_calls += 1;
            visible_tris += mesh.index_count / 3;
        }

        // Pass 3: Crisp 2D HUD overlay at full native 2K
        if hud_verts > 0 {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("eq-hud-pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
            });
            pass.set_pipeline(&self.hud_pipeline);
            pass.set_vertex_buffer(0, self.hud_vbuf.slice(..));
            pass.draw(0..hud_verts, 0..1);
            draw_calls += 1;
        }

        queue.submit(Some(encoder.finish()));

        RenderStats {
            draw_calls,
            visible_triangles: visible_tris,
            visible_chunks,
            total_chunks: self.chunks.len() as u32,
        }
    }
}

fn upload_mesh(device: &wgpu::Device, b: &MeshBuilder) -> GpuMesh {
    let vbuf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("vm-vbuf"),
        contents: bytemuck::cast_slice(&b.vertices),
        usage: wgpu::BufferUsages::VERTEX,
    });
    let ibuf = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("vm-ibuf"),
        contents: bytemuck::cast_slice(&b.indices),
        usage: wgpu::BufferUsages::INDEX,
    });
    GpuMesh {
        vbuf,
        ibuf,
        index_count: b.indices.len() as u32,
    }
}

fn create_depth_target(
    device: &wgpu::Device,
    width: u32,
    height: u32,
    sample_count: u32,
) -> (wgpu::Texture, wgpu::TextureView) {
    let tex = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("eq-depth"),
        size: wgpu::Extent3d { width: width.max(1), height: height.max(1), depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Depth32Float,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    });
    let view = tex.create_view(&Default::default());
    (tex, view)
}

/// Generate a single 256×256 seamless 2-channel micro-grain + puddle-basin texture (~256 KB VRAM).
fn create_micro_grain_texture(device: &wgpu::Device, queue: &wgpu::Queue) -> (wgpu::TextureView, wgpu::Sampler) {
    let n = 256usize;
    let mut pixels = vec![0u8; n * n * 4];
    let hash = |x: i32, y: i32, s: u32| -> f32 {
        let mut h = ((x as u32).wrapping_mul(374_761_393))
            ^ ((y as u32).wrapping_mul(668_265_263))
            ^ s.wrapping_mul(1_274_126_177);
        h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
        ((h ^ (h >> 16)) as f32) / 4_294_967_296.0
    };
    let value_noise = |u: f32, v: f32, period: i32, seed: u32| -> f32 {
        let fx = u * period as f32;
        let fy = v * period as f32;
        let x0 = fx.floor() as i32;
        let y0 = fy.floor() as i32;
        let tx = fx - x0 as f32;
        let ty = fy - y0 as f32;
        let sx = tx * tx * (3.0 - 2.0 * tx);
        let sy = ty * ty * (3.0 - 2.0 * ty);
        let a = hash(x0.rem_euclid(period), y0.rem_euclid(period), seed);
        let b = hash((x0 + 1).rem_euclid(period), y0.rem_euclid(period), seed);
        let c = hash(x0.rem_euclid(period), (y0 + 1).rem_euclid(period), seed);
        let d = hash((x0 + 1).rem_euclid(period), (y0 + 1).rem_euclid(period), seed);
        (a + (b - a) * sx) * (1.0 - sy) + (c + (d - c) * sx) * sy
    };

    for y in 0..n {
        let v = y as f32 / n as f32;
        for x in 0..n {
            let u = x as f32 / n as f32;
            let fine = value_noise(u, v, 24, 11) * 0.55 + value_noise(u, v, 48, 29) * 0.45;
            let broad = value_noise(u, v, 4, 47) * 0.65 + value_noise(u, v, 8, 73) * 0.35;
            let i = (y * n + x) * 4;
            pixels[i] = (fine * 255.0).clamp(0.0, 255.0) as u8;
            pixels[i + 1] = (broad * 255.0).clamp(0.0, 255.0) as u8;
            pixels[i + 2] = 128;
            pixels[i + 3] = 255;
        }
    }

    let tex = device.create_texture_with_data(
        queue,
        &wgpu::TextureDescriptor {
            label: Some("eq-micro-grain"),
            size: wgpu::Extent3d { width: n as u32, height: n as u32, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        },
        wgpu::util::TextureDataOrder::LayerMajor,
        &pixels,
    );
    let view = tex.create_view(&Default::default());
    let samp = device.create_sampler(&wgpu::SamplerDescriptor {
        label: Some("eq-grain-samp"),
        address_mode_u: wgpu::AddressMode::Repeat,
        address_mode_v: wgpu::AddressMode::Repeat,
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    (view, samp)
}

/// Native headless offscreen renderer for automated 2K visual verification, gates & benchmarking.
#[cfg(not(target_arch = "wasm32"))]
pub struct HeadlessRenderer {
    pub adapter_name: String,
    pub device: wgpu::Device,
    pub queue: wgpu::Queue,
    pub renderer: WorldRenderer,
    color_tex: wgpu::Texture,
    color_view: wgpu::TextureView,
    width: u32,
    height: u32,
}

#[cfg(not(target_arch = "wasm32"))]
impl HeadlessRenderer {
    pub fn new(width: u32, height: u32, map: &BakedMap) -> Result<Self, String> {
        let instance = wgpu::Instance::default();
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::LowPower,
            compatible_surface: None,
            force_fallback_adapter: false,
        }))
        .or_else(|| {
            pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::LowPower,
                compatible_surface: None,
                force_fallback_adapter: true,
            }))
        })
        .ok_or_else(|| "no wgpu adapter available".to_string())?;
        let adapter_name = format!("{} ({:?})", adapter.get_info().name, adapter.get_info().backend);
        let (device, queue) = pollster::block_on(adapter.request_device(
            &wgpu::DeviceDescriptor {
                label: Some("eq-headless-device"),
                required_features: wgpu::Features::empty(),
                required_limits: wgpu::Limits::downlevel_webgl2_defaults()
                    .using_resolution(adapter.limits()),
                memory_hints: wgpu::MemoryHints::MemoryUsage,
            },
            None,
        ))
        .map_err(|e| format!("request_device failed: {e}"))?;

        let format = wgpu::TextureFormat::Rgba8UnormSrgb;
        let msaa_samples = WorldRenderer::preferred_msaa_samples(&adapter, format);
        let color_tex = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("headless-color"),
            size: wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let color_view = color_tex.create_view(&Default::default());
        let renderer = WorldRenderer::new_with_samples(&device, &queue, format, width, height, map, msaa_samples);
        Ok(Self {
            adapter_name,
            device,
            queue,
            renderer,
            color_tex,
            color_view,
            width,
            height,
        })
    }

    pub fn render_to_rgba(
        &mut self,
        camera: &CameraView,
        actors: &[ActorSnapshot],
        self_id: Option<&str>,
        tracers: &[TracerFx],
        vm_state: &ViewmodelState,
        hud_state: Option<&HudState<'_>>,
        preset: RenderPreset,
        time: f32,
    ) -> (Vec<u8>, RenderStats) {
        let stats = self.renderer.render_frame(
            &self.device,
            &self.queue,
            &self.color_view,
            camera,
            actors,
            self_id,
            tracers,
            vm_state,
            hud_state,
            preset,
            time,
        );

        let bytes_per_pixel = 4u32;
        let unpadded_bpr = self.width * bytes_per_pixel;
        let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let padded_bpr = ((unpadded_bpr + align - 1) / align) * align;

        let readback = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("headless-readback"),
            size: (padded_bpr * self.height) as u64,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });

        let mut enc = self.device.create_command_encoder(&Default::default());
        enc.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &self.color_tex,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &readback,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded_bpr),
                    rows_per_image: Some(self.height),
                },
            },
            wgpu::Extent3d { width: self.width, height: self.height, depth_or_array_layers: 1 },
        );
        self.queue.submit(Some(enc.finish()));

        let slice = readback.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(wgpu::MapMode::Read, move |res| {
            let _ = tx.send(res);
        });
        self.device.poll(wgpu::Maintain::Wait);
        rx.recv().unwrap().unwrap();

        let mapped = slice.get_mapped_range();
        let mut rgba = Vec::with_capacity((self.width * self.height * 4) as usize);
        for row in 0..self.height as usize {
            let start = row * padded_bpr as usize;
            rgba.extend_from_slice(&mapped[start..start + unpadded_bpr as usize]);
        }
        drop(mapped);
        readback.unmap();
        (rgba, stats)
    }

    pub fn save_png(&self, path: &std::path::Path, rgba: &[u8]) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("mkdir failed: {e}"))?;
        }
        let file = std::fs::File::create(path).map_err(|e| format!("create png failed: {e}"))?;
        let mut encoder = png::Encoder::new(std::io::BufWriter::new(file), self.width, self.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|e| format!("png header failed: {e}"))?;
        writer.write_image_data(rgba).map_err(|e| format!("png write failed: {e}"))
    }
}
