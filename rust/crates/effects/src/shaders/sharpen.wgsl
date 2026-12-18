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

    // intensite du renforcement (scalars[0]) : 0 = image inchangee
    let intensite = uniforms.scalars.x;

    // pas d un texel en UV
    let texel = vec2f(1.0, 1.0) / uniforms.resolution;

    // pixel central
    let centre = textureSample(input_texture, input_sampler, uv);

    // 4 voisins cardinaux (noyau unsharp 3x3 reduit)
    let haut    = textureSample(input_texture, input_sampler, uv + vec2f( 0.0,  texel.y));
    let bas     = textureSample(input_texture, input_sampler, uv + vec2f( 0.0, -texel.y));
    let gauche  = textureSample(input_texture, input_sampler, uv + vec2f(-texel.x,  0.0));
    let droite  = textureSample(input_texture, input_sampler, uv + vec2f( texel.x,  0.0));

    // moyenne des voisins
    let moyenne = (haut + bas + gauche + droite) * 0.25;

    // unsharp : centre + intensite * (centre - moyenne)
    let rgb = clamp(centre.rgb + intensite * (centre.rgb - moyenne.rgb), vec3f(0.0), vec3f(1.0));

    return vec4f(rgb, centre.a);
}
