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

// Nombre d'echantillons constant (borne de boucle WGSL ne peut pas dependre d'un uniforme)
const SAMPLES: i32 = 16;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;

    // intensite du flou en pixels (scalars[0])
    let intensite = uniforms.scalars.x;

    // axe de flou normalise (direction)
    let axe = normalize(uniforms.direction);

    // pas d'un echantillon en UV : longueur totale / (N - 1) echantillons
    let delta = axe * intensite / uniforms.resolution / f32(SAMPLES - 1);

    // offset de depart : on centre la boucle sur le pixel courant
    // de -intensite/2 a +intensite/2 en pixels
    let debut = uv - axe * (intensite * 0.5) / uniforms.resolution;

    var couleur = vec4f(0.0);
    for (var i: i32 = 0; i < SAMPLES; i++) {
        let coord = debut + delta * f32(i);
        couleur += textureSample(input_texture, input_sampler, coord);
    }

    return couleur / f32(SAMPLES);
}
