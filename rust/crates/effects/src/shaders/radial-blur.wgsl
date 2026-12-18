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

    // force du zoom : scalars[0] (0 = pas de flou, 1 = zoom maximal)
    let intensite = uniforms.scalars.x;

    // centre du zoom en UV 0-1 : lu dans direction
    let centre = uniforms.direction;

    // vecteur depuis le pixel courant vers le centre
    let vers_centre = centre - uv;

    var couleur = vec4f(0.0);
    for (var i: i32 = 0; i < SAMPLES; i++) {
        // fraction croissante de 0 (pixel courant) a intensite (pres du centre)
        // i=0 => coord = uv, i=SAMPLES-1 => coord = uv + intensite * vers_centre
        let t = intensite * f32(i) / f32(SAMPLES - 1);
        let coord = uv + vers_centre * t;
        couleur += textureSample(input_texture, input_sampler, coord);
    }

    return couleur / f32(SAMPLES);
}
