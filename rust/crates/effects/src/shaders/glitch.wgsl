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
// Produit une valeur dans [0, 1) pour un scalaire.
fn hash1(v: f32) -> f32 {
    return fract(sin(v * 127.1 + 311.7) * 43758.5453123);
}

// Hash 2D -> scalaire.
fn hash2(p: vec2f) -> f32 {
    return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453123);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;
    let intensite = uniforms.scalars.x;
    let temps = uniforms.scalars.y;

    // Hauteur de bande : varie avec le temps (12 bandes a t=0, entre 6 et 20 selon l'instant).
    // On quantifie uv.y en indices de bandes dont la hauteur change a chaque image.
    let nb_bandes = mix(6.0, 20.0, hash1(floor(temps * 7.3)));
    let indice_bande = floor(uv.y * nb_bandes);

    // Seuil d'activation de la bande : varie par bande ET par temps.
    let seuil = hash2(vec2f(indice_bande, temps));

    // Amplitude du decalage horizontal de la bande (en UV, 0 a ~0.08 max).
    let amp_max = 0.08;
    let amplitude = hash2(vec2f(indice_bande + 0.5, temps + 0.3)) * amp_max;

    // La bande glitche si son seuil est inferieur a intensite.
    // intensite=0 -> aucune bande ne glitche, image inchangee.
    // intensite=1 -> toutes les bandes glitchent.
    let glitch_actif = step(seuil, intensite);

    // Decalage horizontal applique uniquement dans les zones glitchees.
    let decalage = amplitude * glitch_actif;

    let uv_decale = vec2f(fract(uv.x + decalage), uv.y);

    // Canal G : sans decalage supplementaire.
    let couleur_g = textureSample(input_texture, input_sampler, uv_decale);

    // Canaux R et B : leger decalage supplementaire en sens oppose (aberration RGB),
    // scale par intensite pour qu'a intensite=0 tout soit nul.
    let decalage_rb = 0.012 * glitch_actif * intensite;
    let uv_r = vec2f(fract(uv_decale.x + decalage_rb), uv_decale.y);
    let uv_b = vec2f(fract(uv_decale.x - decalage_rb), uv_decale.y);

    let r = textureSample(input_texture, input_sampler, uv_r).r;
    let b = textureSample(input_texture, input_sampler, uv_b).b;

    // Melange lineaire : intensite=0 -> image originale exacte (decalage nul).
    let couleur_originale = textureSample(input_texture, input_sampler, uv);
    let rouge = mix(couleur_originale.r, r, glitch_actif * intensite);
    let vert  = mix(couleur_originale.g, couleur_g.g, glitch_actif * intensite);
    let bleu  = mix(couleur_originale.b, b, glitch_actif * intensite);

    return vec4f(rouge, vert, bleu, couleur_originale.a);
}
