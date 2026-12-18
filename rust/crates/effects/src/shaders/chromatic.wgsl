struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    scalars: vec4f,
}

@group(0) @binding(0) var input_texture: texture_2d<f32>;
@group(0) @binding(1) var input_sampler: sampler;
@group(1) @binding(0) var<uniform> uniforms: EffectUniforms;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;

    // intensite du decalage en pixels (scalars[0])
    let intensite = uniforms.scalars.x;

    // axe de decalage normalise (direction)
    let axe = uniforms.direction;

    // decalage en UV : intensite pixels / resolution
    let delta = axe * intensite / uniforms.resolution;

    // canal R decale vers l'avant, B vers l'arriere, G intact
    let r = textureSample(input_texture, input_sampler, uv + delta).r;
    let g = textureSample(input_texture, input_sampler, uv).g;
    let b = textureSample(input_texture, input_sampler, uv - delta).b;
    let a = textureSample(input_texture, input_sampler, uv).a;

    return vec4f(r, g, b, a);
}
