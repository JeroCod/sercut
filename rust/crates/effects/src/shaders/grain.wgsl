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

// Hash pseudo-aleatoire borne (fract/sin standard).
// Hache uv ET le temps (scalars[1]) pour que le grain change a chaque image.
fn hash(p: vec2f, t: f32) -> f32 {
    let q = vec3f(p.x, p.y, t);
    return fract(sin(dot(q, vec3f(127.1, 311.7, 74.7))) * 43758.5453123);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;
    let intensite = uniforms.scalars.x;
    let temps = uniforms.scalars.y;

    let couleur_originale = textureSample(input_texture, input_sampler, uv);

    // Bruit unique par pixel et par image
    let bruit = hash(uv * uniforms.resolution, temps) * 2.0 - 1.0;

    // Melange lineaire : intensite=0 -> image inchangee
    let r = clamp(couleur_originale.r + bruit * intensite, 0.0, 1.0);
    let g = clamp(couleur_originale.g + bruit * intensite, 0.0, 1.0);
    let b = clamp(couleur_originale.b + bruit * intensite, 0.0, 1.0);

    return vec4f(r, g, b, couleur_originale.a);
}
