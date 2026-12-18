struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    scalars: vec4f,
}

// Groupe 0 : texture source + sampler (identique a tous les autres effets).
@group(0) @binding(0) var input_texture: texture_2d<f32>;
@group(0) @binding(1) var input_sampler: sampler;

// Groupe 1 : uniformes communs. scalars[0] = intensite, scalars[1] = taille N de la LUT.
@group(1) @binding(0) var<uniform> uniforms: EffectUniforms;

// Groupe 2 : 2e texture = image HALD 2D de la LUT + son sampler.
@group(2) @binding(0) var lut_tex: texture_2d<f32>;
@group(2) @binding(1) var lut_samp: sampler;

// ---------------------------------------------------------------------------
// CONVENTION HALD 2D (DOIT matcher le TS de Task 2) :
//   - La LUT de taille N (N niveaux par canal) est encodee en une bande
//     HORIZONTALE de N tuiles. Chaque tuile est un carre de N x N pixels.
//   - Dimensions de l'image HALD : largeur = N*N, hauteur = N.
//   - La tuile d'indice b (0 <= b < N) represente une tranche de bleu fixe
//     b/(N-1) ; elle occupe les colonnes de pixels [b*N, b*N + N).
//   - A l'interieur d'une tuile : axe X = rouge (0..N-1), axe Y = vert (0..N-1).
//   - Centre des texels a +0.5 pixel ; echantillonnage lineaire.
//   - Interpolation LINEAIRE sur l'axe bleu entre les deux tuiles voisines
//     (b0 = floor(b), b0+1), facteur = fract(b).
// ---------------------------------------------------------------------------

// Coordonnee UV du centre du texel (r, g) dans la tuile d'indice bleu `tile`,
// pour une LUT de taille N encodee sur une image de largeur N*N et hauteur N.
fn hald_uv(r: f32, g: f32, tile: f32, n: f32) -> vec2f {
    // position en texels (0..N-1) dans la tuile, decalee au centre du texel
    let tx = clamp(r * (n - 1.0), 0.0, n - 1.0) + 0.5;
    let ty = clamp(g * (n - 1.0), 0.0, n - 1.0) + 0.5;
    // colonne de depart de la tuile (en texels) + position rouge
    let px = tile * n + tx;
    // largeur totale = N*N, hauteur = N
    return vec2f(px / (n * n), ty / n);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;

    let intensite = uniforms.scalars.x;
    let n = uniforms.scalars.y; // taille N de la LUT

    // couleur source
    let c = textureSample(input_texture, input_sampler, uv);

    // garde-fous : intensite nulle ou taille invalide -> image inchangee
    if intensite <= 0.0 || n < 2.0 {
        return c;
    }

    // position sur l'axe bleu en unites de tuiles (0..N-1)
    let b = clamp(c.b, 0.0, 1.0) * (n - 1.0);
    let b0 = floor(b);
    let b1 = min(b0 + 1.0, n - 1.0);
    let f = b - b0; // facteur d'interpolation entre les deux tuiles

    let uv0 = hald_uv(c.r, c.g, b0, n);
    let uv1 = hald_uv(c.r, c.g, b1, n);

    let col0 = textureSample(lut_tex, lut_samp, uv0).rgb;
    let col1 = textureSample(lut_tex, lut_samp, uv1).rgb;

    // couleur finale de la LUT, interpolee sur le bleu
    let lut_rgb = mix(col0, col1, f);

    // melange avec la source dose par l'intensite ; alpha source preserve
    let resultat = mix(c.rgb, lut_rgb, clamp(intensite, 0.0, 1.0));
    return vec4f(resultat, c.a);
}
