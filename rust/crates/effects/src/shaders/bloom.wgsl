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

// Rayon du halo en pixels
const RAYON_PIXELS: f32 = 20.0;

// Seuil de luminance a partir duquel la part lumineuse est extraite
const SEUIL: f32 = 0.6;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;

    // intensite du halo (scalars[0]) ; 0 = pas de halo
    let intensite = uniforms.scalars.x;

    // couleur du pixel courant (centre)
    let couleur_centre = textureSample(input_texture, input_sampler, uv);

    // si intensite nulle, retourner l'image inchangee
    if intensite <= 0.0 {
        return couleur_centre;
    }

    // rayon en coordonnees UV (en pixels / resolution)
    let rayon_uv = vec2f(RAYON_PIXELS / uniforms.resolution.x, RAYON_PIXELS / uniforms.resolution.y);

    // echantillons en cercle autour du pixel courant, angle constant
    // 16 points regulierement espaces sur le cercle
    var halo = vec3f(0.0);
    for (var i: i32 = 0; i < SAMPLES; i++) {
        let angle = (f32(i) / f32(SAMPLES)) * 6.28318530718; // 2 * pi
        let offset = vec2f(cos(angle), sin(angle)) * rayon_uv;
        let coord = uv + offset;
        let echantillon = textureSample(input_texture, input_sampler, coord);
        // part lumineuse : composantes au-dessus du seuil
        let part_lumineuse = max(echantillon.rgb - vec3f(SEUIL), vec3f(0.0));
        halo += part_lumineuse;
    }

    // moyenne des parts lumineuses
    halo = halo / f32(SAMPLES);

    // additionner le halo dose par l'intensite au pixel courant
    let resultat = couleur_centre.rgb + halo * intensite;

    // clamp dans [0, 1] et preserver l'alpha du centre
    return vec4f(clamp(resultat, vec3f(0.0), vec3f(1.0)), couleur_centre.a);
}
