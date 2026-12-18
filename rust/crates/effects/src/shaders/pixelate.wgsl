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
    // taille des blocs en pixels (minimum 1 pour eviter la division par zero)
    let taille = max(uniforms.scalars.x, 1.0);

    // coordonnees en pixels du fragment courant
    let pos_px = input.tex_coord * uniforms.resolution;

    // centre du bloc de taille x taille auquel appartient ce fragment
    let bloc_x = floor(pos_px.x / taille) * taille + taille * 0.5;
    let bloc_y = floor(pos_px.y / taille) * taille + taille * 0.5;

    // UV du centre du bloc
    let centre_uv = vec2f(bloc_x, bloc_y) / uniforms.resolution;

    return textureSample(input_texture, input_sampler, centre_uv);
}
