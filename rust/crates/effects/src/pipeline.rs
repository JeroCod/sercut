use std::collections::HashMap;

use bytemuck::{Pod, Zeroable};
use gpu::{FULLSCREEN_SHADER_SOURCE, GpuContext};
use thiserror::Error;
use wgpu::util::DeviceExt;

use crate::{EffectPass, UniformValue};

const GAUSSIAN_BLUR_SHADER_ID: &str = "gaussian-blur";
const GAUSSIAN_BLUR_SHADER_SOURCE: &str = include_str!("shaders/gaussian_blur.wgsl");

const PIXELATE_SHADER_ID: &str = "pixelate";
const PIXELATE_SHADER_SOURCE: &str = include_str!("shaders/pixelate.wgsl");

const CHROMATIC_SHADER_ID: &str = "chromatic";
const CHROMATIC_SHADER_SOURCE: &str = include_str!("shaders/chromatic.wgsl");

const SHARPEN_SHADER_ID: &str = "sharpen";
const SHARPEN_SHADER_SOURCE: &str = include_str!("shaders/sharpen.wgsl");

const MOTION_BLUR_SHADER_ID: &str = "motion-blur";
const MOTION_BLUR_SHADER_SOURCE: &str = include_str!("shaders/motion-blur.wgsl");

const RADIAL_BLUR_SHADER_ID: &str = "radial-blur";
const RADIAL_BLUR_SHADER_SOURCE: &str = include_str!("shaders/radial-blur.wgsl");

const GRAIN_SHADER_ID: &str = "grain";
const GRAIN_SHADER_SOURCE: &str = include_str!("shaders/grain.wgsl");

const GLITCH_SHADER_ID: &str = "glitch";
const GLITCH_SHADER_SOURCE: &str = include_str!("shaders/glitch.wgsl");

const BLOOM_SHADER_ID: &str = "bloom";
const BLOOM_SHADER_SOURCE: &str = include_str!("shaders/bloom.wgsl");

const CRT_SHADER_ID: &str = "crt";
const CRT_SHADER_SOURCE: &str = include_str!("shaders/crt.wgsl");

const LUT_SHADER_ID: &str = "lut";
const LUT_SHADER_SOURCE: &str = include_str!("shaders/lut.wgsl");

pub struct ApplyEffectsOptions<'a> {
    pub source: &'a wgpu::Texture,
    pub width: u32,
    pub height: u32,
    pub passes: &'a [EffectPass],
}

pub struct EffectPipeline {
    uniform_bind_group_layout: wgpu::BindGroupLayout,
    pipelines: HashMap<String, wgpu::RenderPipeline>,
    // Pipeline LUT a part : il porte un 3e groupe de liaison (la 2e texture)
    // et un `pipeline_layout` distinct, pour ne PAS melanger les layouts des
    // 10 effets existants (qui n'ont que les groupes 0 et 1).
    lut_bind_group_layout: wgpu::BindGroupLayout,
    lut_pipeline: wgpu::RenderPipeline,
}

#[derive(Debug, Error)]
pub enum EffectsError {
    #[error("At least one effect pass is required")]
    MissingEffectPasses,
    #[error("Unknown effect shader '{shader}'")]
    UnknownEffectShader { shader: String },
    #[error("Missing uniform '{uniform}' for shader '{shader}'")]
    MissingUniform { shader: String, uniform: String },
    #[error("Uniform '{uniform}' for shader '{shader}' must be a number")]
    InvalidNumberUniform { shader: String, uniform: String },
    #[error(
        "Uniform '{uniform}' for shader '{shader}' must be a vector of length {expected_length}"
    )]
    InvalidVectorUniform {
        shader: String,
        uniform: String,
        expected_length: usize,
    },
    #[error("Shader '{shader}' does not support uniform '{uniform}'")]
    UnsupportedUniform { shader: String, uniform: String },
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
struct EffectUniformBuffer {
    resolution: [f32; 2],
    direction: [f32; 2],
    scalars: [f32; 4],
}

impl EffectPipeline {
    pub fn new(context: &GpuContext) -> Self {
        let uniform_bind_group_layout =
            context
                .device()
                .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                    label: Some("effects-uniform-bind-group-layout"),
                    entries: &[wgpu::BindGroupLayoutEntry {
                        binding: 0,
                        visibility: wgpu::ShaderStages::FRAGMENT,
                        ty: wgpu::BindingType::Buffer {
                            ty: wgpu::BufferBindingType::Uniform,
                            has_dynamic_offset: false,
                            min_binding_size: None,
                        },
                        count: None,
                    }],
                });
        let vertex_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-fullscreen-shader"),
                    source: wgpu::ShaderSource::Wgsl(FULLSCREEN_SHADER_SOURCE.into()),
                });
        let gaussian_blur_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-gaussian-blur-shader"),
                    source: wgpu::ShaderSource::Wgsl(GAUSSIAN_BLUR_SHADER_SOURCE.into()),
                });
        let pipeline_layout =
            context
                .device()
                .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some("effects-pipeline-layout"),
                    bind_group_layouts: &[
                        Some(context.texture_sampler_bind_group_layout()),
                        Some(&uniform_bind_group_layout),
                    ],
                    immediate_size: 0,
                });
        let gaussian_blur_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-gaussian-blur-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &gaussian_blur_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let pixelate_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-pixelate-shader"),
                    source: wgpu::ShaderSource::Wgsl(PIXELATE_SHADER_SOURCE.into()),
                });
        let pixelate_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-pixelate-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &pixelate_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let chromatic_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-chromatic-shader"),
                    source: wgpu::ShaderSource::Wgsl(CHROMATIC_SHADER_SOURCE.into()),
                });
        let chromatic_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-chromatic-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &chromatic_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let sharpen_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-sharpen-shader"),
                    source: wgpu::ShaderSource::Wgsl(SHARPEN_SHADER_SOURCE.into()),
                });
        let sharpen_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-sharpen-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &sharpen_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let motion_blur_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-motion-blur-shader"),
                    source: wgpu::ShaderSource::Wgsl(MOTION_BLUR_SHADER_SOURCE.into()),
                });
        let motion_blur_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-motion-blur-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &motion_blur_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let radial_blur_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-radial-blur-shader"),
                    source: wgpu::ShaderSource::Wgsl(RADIAL_BLUR_SHADER_SOURCE.into()),
                });
        let radial_blur_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-radial-blur-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &radial_blur_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let grain_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-grain-shader"),
                    source: wgpu::ShaderSource::Wgsl(GRAIN_SHADER_SOURCE.into()),
                });
        let grain_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-grain-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &grain_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let glitch_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-glitch-shader"),
                    source: wgpu::ShaderSource::Wgsl(GLITCH_SHADER_SOURCE.into()),
                });
        let glitch_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-glitch-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &glitch_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let bloom_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-bloom-shader"),
                    source: wgpu::ShaderSource::Wgsl(BLOOM_SHADER_SOURCE.into()),
                });
        let bloom_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-bloom-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &bloom_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        let crt_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-crt-shader"),
                    source: wgpu::ShaderSource::Wgsl(CRT_SHADER_SOURCE.into()),
                });
        let crt_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-crt-pipeline"),
                    layout: Some(&pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &crt_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });
        // --- Pipeline LUT (2e texture HALD) : layout dedie a 3 groupes ---
        // Groupe 2 : texture D2 filtrable (binding 0) + sampler filtering (binding 1).
        let lut_bind_group_layout =
            context
                .device()
                .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                    label: Some("effects-lut-bind-group-layout"),
                    entries: &[
                        wgpu::BindGroupLayoutEntry {
                            binding: 0,
                            visibility: wgpu::ShaderStages::FRAGMENT,
                            ty: wgpu::BindingType::Texture {
                                multisampled: false,
                                view_dimension: wgpu::TextureViewDimension::D2,
                                sample_type: wgpu::TextureSampleType::Float { filterable: true },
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
        // Layout de pipeline SEPARE : groupe 0 commun (texture source + sampler),
        // groupe 1 uniformes, groupe 2 LUT. Ne touche pas au `pipeline_layout`
        // partage par les 10 effets existants.
        let lut_pipeline_layout =
            context
                .device()
                .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some("effects-lut-pipeline-layout"),
                    bind_group_layouts: &[
                        Some(context.texture_sampler_bind_group_layout()),
                        Some(&uniform_bind_group_layout),
                        Some(&lut_bind_group_layout),
                    ],
                    immediate_size: 0,
                });
        let lut_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-lut-shader"),
                    source: wgpu::ShaderSource::Wgsl(LUT_SHADER_SOURCE.into()),
                });
        let lut_pipeline =
            context
                .device()
                .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label: Some("effects-lut-pipeline"),
                    layout: Some(&lut_pipeline_layout),
                    vertex: wgpu::VertexState {
                        module: &vertex_shader_module,
                        entry_point: Some("vertex_main"),
                        buffers: &[wgpu::VertexBufferLayout {
                            array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                            step_mode: wgpu::VertexStepMode::Vertex,
                            attributes: &[wgpu::VertexAttribute {
                                format: wgpu::VertexFormat::Float32x2,
                                offset: 0,
                                shader_location: 0,
                            }],
                        }],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    },
                    fragment: Some(wgpu::FragmentState {
                        module: &lut_shader_module,
                        entry_point: Some("fragment_main"),
                        targets: &[Some(wgpu::ColorTargetState {
                            format: context.texture_format(),
                            blend: None,
                            write_mask: wgpu::ColorWrites::ALL,
                        })],
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    }),
                    primitive: wgpu::PrimitiveState::default(),
                    depth_stencil: None,
                    multisample: wgpu::MultisampleState::default(),
                    multiview_mask: None,
                    cache: None,
                });

        let pipelines = HashMap::from([
            (GAUSSIAN_BLUR_SHADER_ID.to_string(), gaussian_blur_pipeline),
            (PIXELATE_SHADER_ID.to_string(), pixelate_pipeline),
            (CHROMATIC_SHADER_ID.to_string(), chromatic_pipeline),
            (SHARPEN_SHADER_ID.to_string(), sharpen_pipeline),
            (MOTION_BLUR_SHADER_ID.to_string(), motion_blur_pipeline),
            (RADIAL_BLUR_SHADER_ID.to_string(), radial_blur_pipeline),
            (GRAIN_SHADER_ID.to_string(), grain_pipeline),
            (GLITCH_SHADER_ID.to_string(), glitch_pipeline),
            (BLOOM_SHADER_ID.to_string(), bloom_pipeline),
            (CRT_SHADER_ID.to_string(), crt_pipeline),
        ]);

        Self {
            uniform_bind_group_layout,
            pipelines,
            lut_bind_group_layout,
            lut_pipeline,
        }
    }

    pub fn apply(
        &self,
        context: &GpuContext,
        options: ApplyEffectsOptions<'_>,
        lut_texture: Option<&wgpu::Texture>,
    ) -> Result<wgpu::Texture, EffectsError> {
        let mut encoder =
            context
                .device()
                .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                    label: Some("effects-command-encoder"),
                });
        let output = self.apply_with_encoder(context, &mut encoder, options, lut_texture)?;
        context.queue().submit([encoder.finish()]);
        Ok(output)
    }

    pub fn apply_with_encoder(
        &self,
        context: &GpuContext,
        encoder: &mut wgpu::CommandEncoder,
        ApplyEffectsOptions {
            source,
            width,
            height,
            passes,
        }: ApplyEffectsOptions<'_>,
        lut_texture: Option<&wgpu::Texture>,
    ) -> Result<wgpu::Texture, EffectsError> {
        let mut current_texture: Option<wgpu::Texture> = None;

        for pass in passes {
            let input_texture = current_texture.as_ref().unwrap_or(source);

            // Chemin LUT : si la passe est "lut" mais qu'aucune 2e texture n'est
            // fournie, on renvoie l'entree telle quelle pour cette passe (pas de
            // plantage : un effet LUT sans fichier de table ne doit rien casser).
            // Le TS n'est pas cense soumettre une passe "lut" sans `lutSource`,
            // mais on reste robuste cote moteur.
            if pass.shader == LUT_SHADER_ID && lut_texture.is_none() {
                // On recopie l'entree dans une texture de sortie pour garder
                // l'invariant "chaque passe produit une nouvelle texture".
                let output_texture =
                    context.create_render_texture(width, height, "effects-pass-output");
                let output_view =
                    output_texture.create_view(&wgpu::TextureViewDescriptor::default());
                context.encode_texture_blit_to_view(
                    encoder,
                    input_texture,
                    &output_view,
                    "effects-lut-passthrough",
                );
                current_texture = Some(output_texture);
                continue;
            }

            let output_texture =
                context.create_render_texture(width, height, "effects-pass-output");
            let input_view = input_texture.create_view(&wgpu::TextureViewDescriptor::default());
            let output_view = output_texture.create_view(&wgpu::TextureViewDescriptor::default());
            let texture_bind_group =
                context
                    .device()
                    .create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some("effects-texture-bind-group"),
                        layout: context.texture_sampler_bind_group_layout(),
                        entries: &[
                            wgpu::BindGroupEntry {
                                binding: 0,
                                resource: wgpu::BindingResource::TextureView(&input_view),
                            },
                            wgpu::BindGroupEntry {
                                binding: 1,
                                resource: wgpu::BindingResource::Sampler(context.linear_sampler()),
                            },
                        ],
                    });
            let uniform_buffer =
                context
                    .device()
                    .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some("effects-uniform-buffer"),
                        contents: bytemuck::bytes_of(&pack_effect_uniforms(pass, width, height)?),
                        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    });
            let uniform_bind_group =
                context
                    .device()
                    .create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some("effects-uniform-bind-group"),
                        layout: &self.uniform_bind_group_layout,
                        entries: &[wgpu::BindGroupEntry {
                            binding: 0,
                            resource: uniform_buffer.as_entire_binding(),
                        }],
                    });

            // Si LUT disponible pour cette passe, on prepare le bind group du
            // groupe 2 (vue de la LUT + sampler lineaire) et on choisit le
            // pipeline LUT (layout a 3 groupes). Sinon, chemin EXISTANT inchange.
            let is_lut = pass.shader == LUT_SHADER_ID;
            let lut_bind_group = if is_lut {
                let lut_texture = lut_texture.expect("lut_texture present verifie plus haut");
                let lut_view = lut_texture.create_view(&wgpu::TextureViewDescriptor::default());
                Some(context.device().create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("effects-lut-bind-group"),
                    layout: &self.lut_bind_group_layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: wgpu::BindingResource::TextureView(&lut_view),
                        },
                        wgpu::BindGroupEntry {
                            binding: 1,
                            resource: wgpu::BindingResource::Sampler(context.linear_sampler()),
                        },
                    ],
                }))
            } else {
                None
            };

            let pipeline = if is_lut {
                &self.lut_pipeline
            } else {
                self.pipelines.get(&pass.shader).ok_or_else(|| {
                    EffectsError::UnknownEffectShader {
                        shader: pass.shader.clone(),
                    }
                })?
            };

            {
                let mut render_pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("effects-render-pass"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &output_view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: None,
                    occlusion_query_set: None,
                    timestamp_writes: None,
                    multiview_mask: None,
                });
                render_pass.set_pipeline(pipeline);
                render_pass.set_vertex_buffer(0, context.fullscreen_quad().slice(..));
                render_pass.set_bind_group(0, &texture_bind_group, &[]);
                render_pass.set_bind_group(1, &uniform_bind_group, &[]);
                if let Some(lut_bind_group) = lut_bind_group.as_ref() {
                    render_pass.set_bind_group(2, lut_bind_group, &[]);
                }
                render_pass.draw(0..6, 0..1);
            }

            current_texture = Some(output_texture);
        }

        current_texture.ok_or(EffectsError::MissingEffectPasses)
    }
}

fn pack_effect_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    match pass.shader.as_str() {
        GAUSSIAN_BLUR_SHADER_ID => pack_gaussian_blur_uniforms(pass, width, height),
        PIXELATE_SHADER_ID => pack_pixelate_uniforms(pass, width, height),
        CHROMATIC_SHADER_ID => pack_chromatic_uniforms(pass, width, height),
        SHARPEN_SHADER_ID => pack_sharpen_uniforms(pass, width, height),
        MOTION_BLUR_SHADER_ID => pack_motion_blur_uniforms(pass, width, height),
        RADIAL_BLUR_SHADER_ID => pack_radial_blur_uniforms(pass, width, height),
        GRAIN_SHADER_ID => pack_grain_uniforms(pass, width, height),
        GLITCH_SHADER_ID => pack_glitch_uniforms(pass, width, height),
        BLOOM_SHADER_ID => pack_bloom_uniforms(pass, width, height),
        CRT_SHADER_ID => pack_crt_uniforms(pass, width, height),
        LUT_SHADER_ID => pack_lut_uniforms(pass, width, height),
        _ => Err(EffectsError::UnknownEffectShader {
            shader: pass.shader.clone(),
        }),
    }
}

fn pack_pixelate_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let taille = read_number_uniform(pass, "u_taille")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_taille" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [taille, 0.0, 0.0, 0.0],
    })
}

fn pack_chromatic_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;
    let direction = read_vec2_uniform(pass, "u_direction")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" || uniform == "u_direction" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction,
        scalars: [intensite, 0.0, 0.0, 0.0],
    })
}

fn pack_sharpen_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [intensite, 0.0, 0.0, 0.0],
    })
}

fn pack_motion_blur_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;
    let direction = read_vec2_uniform(pass, "u_direction")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" || uniform == "u_direction" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction,
        scalars: [intensite, 0.0, 0.0, 0.0],
    })
}

fn pack_gaussian_blur_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let sigma = read_number_uniform(pass, "u_sigma")?;
    let step = read_number_uniform(pass, "u_step")?;
    let direction = read_vec2_uniform(pass, "u_direction")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_sigma" || uniform == "u_step" || uniform == "u_direction" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction,
        scalars: [sigma, step, 0.0, 0.0],
    })
}

fn pack_radial_blur_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;
    let centre = read_vec2_uniform(pass, "u_centre")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" || uniform == "u_centre" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: centre,
        scalars: [intensite, 0.0, 0.0, 0.0],
    })
}

fn pack_grain_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;
    let temps = read_number_uniform(pass, "u_temps")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" || uniform == "u_temps" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [intensite, temps, 0.0, 0.0],
    })
}

fn pack_glitch_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;
    let temps = read_number_uniform(pass, "u_temps")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" || uniform == "u_temps" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [intensite, temps, 0.0, 0.0],
    })
}

fn pack_bloom_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [intensite, 0.0, 0.0, 0.0],
    })
}

fn pack_crt_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [intensite, 0.0, 0.0, 0.0],
    })
}

fn pack_lut_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<EffectUniformBuffer, EffectsError> {
    let shader = pass.shader.as_str();
    let intensite = read_number_uniform(pass, "u_intensite")?;
    let taille = read_number_uniform(pass, "u_taille")?;

    for uniform in pass.uniforms.keys() {
        if uniform == "u_intensite" || uniform == "u_taille" {
            continue;
        }
        return Err(EffectsError::UnsupportedUniform {
            shader: shader.to_string(),
            uniform: uniform.clone(),
        });
    }

    Ok(EffectUniformBuffer {
        resolution: [width as f32, height as f32],
        direction: [0.0, 0.0],
        scalars: [intensite, taille, 0.0, 0.0],
    })
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;
    use crate::{EffectPass, UniformValue};

    fn flou_complet() -> EffectPass {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_sigma".to_string(), UniformValue::Number(2.5));
        uniforms.insert("u_step".to_string(), UniformValue::Number(1.0));
        uniforms.insert(
            "u_direction".to_string(),
            UniformValue::Vector(vec![1.0, 0.0]),
        );
        EffectPass {
            shader: "gaussian-blur".to_string(),
            uniforms,
        }
    }

    #[test]
    fn packe_le_flou() {
        let pass = flou_complet();
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 2.5, "sigma");
        assert_eq!(buf.scalars[1], 1.0, "step");
        assert_eq!(buf.direction, [1.0, 0.0], "direction");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
    }

    #[test]
    fn shader_inconnu_erreur() {
        let pass = EffectPass {
            shader: "n-existe-pas".to_string(),
            uniforms: HashMap::new(),
        };
        let err = pack_effect_uniforms(&pass, 1280, 720).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::UnknownEffectShader { .. }),
            "attendu UnknownEffectShader, obtenu : {err:?}"
        );
    }

    #[test]
    fn flou_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_sigma absent intentionnellement
        uniforms.insert("u_step".to_string(), UniformValue::Number(1.0));
        uniforms.insert(
            "u_direction".to_string(),
            UniformValue::Vector(vec![1.0, 0.0]),
        );
        let pass = EffectPass {
            shader: "gaussian-blur".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_pixelate() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_taille".to_string(), UniformValue::Number(12.0));
        let pass = EffectPass {
            shader: "pixelate".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 12.0, "u_taille dans scalars[0]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn pixelate_uniforme_manquant() {
        let pass = EffectPass {
            shader: "pixelate".to_string(),
            uniforms: HashMap::new(),
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_chromatic() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(4.0));
        uniforms.insert(
            "u_direction".to_string(),
            UniformValue::Vector(vec![1.0, 0.0]),
        );
        let pass = EffectPass {
            shader: "chromatic".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 4.0, "u_intensite dans scalars[0]");
        assert_eq!(buf.direction, [1.0, 0.0], "direction");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
    }

    #[test]
    fn chromatic_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_intensite absent intentionnellement
        uniforms.insert(
            "u_direction".to_string(),
            UniformValue::Vector(vec![1.0, 0.0]),
        );
        let pass = EffectPass {
            shader: "chromatic".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_sharpen() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.5));
        let pass = EffectPass {
            shader: "sharpen".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.5, "u_intensite dans scalars[0]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn sharpen_uniforme_manquant() {
        let pass = EffectPass {
            shader: "sharpen".to_string(),
            uniforms: HashMap::new(),
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_motion_blur() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(10.0));
        uniforms.insert(
            "u_direction".to_string(),
            UniformValue::Vector(vec![1.0, 0.0]),
        );
        let pass = EffectPass {
            shader: "motion-blur".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 10.0, "u_intensite dans scalars[0]");
        assert_eq!(buf.direction, [1.0, 0.0], "direction");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
    }

    #[test]
    fn motion_blur_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_intensite absent intentionnellement
        uniforms.insert(
            "u_direction".to_string(),
            UniformValue::Vector(vec![1.0, 0.0]),
        );
        let pass = EffectPass {
            shader: "motion-blur".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_radial_blur() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.2));
        uniforms.insert(
            "u_centre".to_string(),
            UniformValue::Vector(vec![0.5, 0.5]),
        );
        let pass = EffectPass {
            shader: "radial-blur".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.2, "u_intensite dans scalars[0]");
        assert_eq!(buf.direction, [0.5, 0.5], "centre dans direction");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
    }

    #[test]
    fn radial_blur_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_intensite absent intentionnellement
        uniforms.insert(
            "u_centre".to_string(),
            UniformValue::Vector(vec![0.5, 0.5]),
        );
        let pass = EffectPass {
            shader: "radial-blur".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_grain() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.3));
        uniforms.insert("u_temps".to_string(), UniformValue::Number(2.0));
        let pass = EffectPass {
            shader: "grain".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.3, "u_intensite dans scalars[0]");
        assert_eq!(buf.scalars[1], 2.0, "u_temps dans scalars[1]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn grain_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_intensite absent intentionnellement
        uniforms.insert("u_temps".to_string(), UniformValue::Number(1.0));
        let pass = EffectPass {
            shader: "grain".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_crt() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.5));
        let pass = EffectPass {
            shader: "crt".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.5, "u_intensite dans scalars[0]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn crt_uniforme_manquant() {
        let pass = EffectPass {
            shader: "crt".to_string(),
            uniforms: HashMap::new(),
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_bloom() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.4));
        let pass = EffectPass {
            shader: "bloom".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.4, "u_intensite dans scalars[0]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn bloom_uniforme_manquant() {
        let pass = EffectPass {
            shader: "bloom".to_string(),
            uniforms: HashMap::new(),
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_glitch() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.4));
        uniforms.insert("u_temps".to_string(), UniformValue::Number(3.0));
        let pass = EffectPass {
            shader: "glitch".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.4, "u_intensite dans scalars[0]");
        assert_eq!(buf.scalars[1], 3.0, "u_temps dans scalars[1]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn glitch_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_intensite absent intentionnellement
        uniforms.insert("u_temps".to_string(), UniformValue::Number(1.0));
        let pass = EffectPass {
            shader: "glitch".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }

    #[test]
    fn packe_lut() {
        let mut uniforms = HashMap::new();
        uniforms.insert("u_intensite".to_string(), UniformValue::Number(0.8));
        uniforms.insert("u_taille".to_string(), UniformValue::Number(64.0));
        let pass = EffectPass {
            shader: "lut".to_string(),
            uniforms,
        };
        let buf = pack_effect_uniforms(&pass, 1920, 1080).expect("doit reussir");
        assert_eq!(buf.scalars[0], 0.8, "u_intensite dans scalars[0]");
        assert_eq!(buf.scalars[1], 64.0, "u_taille dans scalars[1]");
        assert_eq!(buf.resolution, [1920.0, 1080.0], "resolution");
        assert_eq!(buf.direction, [0.0, 0.0], "direction inutilisee");
    }

    #[test]
    fn lut_uniforme_manquant() {
        let mut uniforms = HashMap::new();
        // u_intensite absent intentionnellement
        uniforms.insert("u_taille".to_string(), UniformValue::Number(64.0));
        let pass = EffectPass {
            shader: "lut".to_string(),
            uniforms,
        };
        let err = pack_effect_uniforms(&pass, 1920, 1080).expect_err("doit echouer");
        assert!(
            matches!(err, EffectsError::MissingUniform { .. }),
            "attendu MissingUniform, obtenu : {err:?}"
        );
    }
}

fn read_number_uniform(pass: &EffectPass, uniform: &str) -> Result<f32, EffectsError> {
    let Some(value) = pass.uniforms.get(uniform) else {
        return Err(EffectsError::MissingUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        });
    };
    match value {
        UniformValue::Number(value) => Ok(*value),
        UniformValue::Vector(_) => Err(EffectsError::InvalidNumberUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        }),
    }
}

fn read_vec2_uniform(pass: &EffectPass, uniform: &str) -> Result<[f32; 2], EffectsError> {
    let Some(value) = pass.uniforms.get(uniform) else {
        return Err(EffectsError::MissingUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        });
    };
    let UniformValue::Vector(values) = value else {
        return Err(EffectsError::InvalidVectorUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
            expected_length: 2,
        });
    };
    if values.len() != 2 {
        return Err(EffectsError::InvalidVectorUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
            expected_length: 2,
        });
    }
    Ok([values[0], values[1]])
}
