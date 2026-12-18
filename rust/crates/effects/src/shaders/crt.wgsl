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

    // intensite de l'effet CRT (scalars[0]) ; 0 = image inchangee
    let intensite = uniforms.scalars.x;

    // intensite nulle : retourner l'image inchangee sans calcul
    if intensite <= 0.0 {
        return textureSample(input_texture, input_sampler, uv);
    }

    // --- Courbure en barillet ---
    // passer en coordonnees centrees [-1, 1]
    let uv_centre = uv * 2.0 - vec2f(1.0, 1.0);

    // courbure : dosee par l'intensite (au max ~0.15 de distorsion)
    let courbure = intensite * 0.15;
    let uv_courbe_centre = uv_centre + uv_centre * dot(uv_centre, uv_centre) * courbure;

    // repasser en coordonnees UV [0, 1]
    let uv_courbe = uv_courbe_centre * 0.5 + vec2f(0.5, 0.5);

    // bords d'ecran : noir hors cadre
    if uv_courbe.x < 0.0 || uv_courbe.x > 1.0 || uv_courbe.y < 0.0 || uv_courbe.y > 1.0 {
        return vec4f(0.0, 0.0, 0.0, 1.0);
    }

    // echantillonner avec l'UV courbe
    let couleur = textureSample(input_texture, input_sampler, uv_courbe);

    // --- Scanlines ---
    // assombrissement periodique sur l'axe Y, une ligne sur deux
    // 0.5 + 0.5*sin(...) oscille entre 0 et 1
    let ligne = uv_courbe.y * uniforms.resolution.y;
    let scanline = 0.5 + 0.5 * sin(ligne * 3.14159265359);
    // amplitude des scanlines dosee par l'intensite (au max 0.4 d'assombrissement)
    let facteur_scan = 1.0 - intensite * 0.4 * (1.0 - scanline);

    // --- Vignette ---
    // assombrissement des bords : distance au centre, lissee
    let dist_bord = uv_courbe * (vec2f(1.0, 1.0) - uv_courbe);
    let vignette = clamp(dist_bord.x * dist_bord.y * 15.0, 0.0, 1.0);
    // melanger la vignette avec l'intensite (au max 0.3 de reduction)
    let facteur_vignette = 1.0 - intensite * 0.3 * (1.0 - vignette);

    // --- Resultat final ---
    let rvb = couleur.rgb * facteur_scan * facteur_vignette;
    return vec4f(clamp(rvb, vec3f(0.0), vec3f(1.0)), couleur.a);
}
