/**
 * Saca del visor 3D el cielo de la portada: la misma atmósfera y las mismas nubes con volumen que se ven en el diseñador, calculadas por el
 * código de `src/components/configurator/cielo`. Con el servidor de desarrollo andando:
 *
 *   node tools/portada/cielos.cjs <carpeta> <puerto> <horas.json[#parte]> [ancho del recorte en px] [pasos,luz,muestras]
 *
 * `horas.json` (o la parte que se nombra, si el archivo junta varias): { viento: [x, y], cobertura, evolucion, zona: [az0, az1, alt0, alt1], horas: [{ hora, az }] }, con los ángulos en grados. `az` es
 * desde dónde da el sol a la casa (0 = de frente, 90 = desde la derecha): las nubes quedan siempre en el mismo lugar y lo que cambia es la luz.
 *
 * Por cada hora deja dos imágenes en coma flotante (RGBA, de abajo hacia arriba) y una ficha con el sol. El cuarto canal dice cuánto del cielo
 * de atrás dejan ver las nubes, para poner las estrellas:
 *  - `cupula-<hora>.f32`: el cielo entero en 1024 × 512, para alumbrar;
 *  - `vista-<hora>.f32`: la parte que se ve detrás de la casa, con todo el detalle.
 */
const { chromium } = require("playwright");
const fs = require("fs");

const [, , carpeta, puerto = "8080", receta, ancho = "1640", calidad = "96,6,3"] = process.argv;
const [archivo, parte] = receta.split("#");
const leida = JSON.parse(fs.readFileSync(archivo, "utf8"));
const R = parte ? leida[parte] : leida;
const [pasos, luz, muestras] = calidad.split(",").map(Number);

async function enElNavegador({ R, ancho, pasos, luz, muestras, hora, az }) {
  const G = Math.PI / 180;
  const c0 = window.__cielo;
  const { THREE, c, n, cl, gl, motor, cam } = c0;
  const cielo = cl.cieloDeLaHora(hora);
  const sube = Math.asin(Math.max(-1, Math.min(1, cielo.sol[1])));
  const hacia = (a, e) => [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
  cielo.sol = hacia(az * G, sube);
  const deNoche = cielo.sol[1] < -0.02;
  const ep = Math.asin(Math.max(-1, Math.min(1, cielo.principal.hacia[1])));
  cielo.principal.hacia = deNoche ? hacia((R.luna ?? -70) * G, Math.max(ep, 0.5)) : hacia(az * G, ep);
  c.ponerCielo(cielo);
  const pedido = { sol: c.luzDelCielo.clone(), viento: new THREE.Vector2(...R.viento), cobertura: R.cobertura, evolucion: R.evolucion };

  // la cúpula entera, con el mapa de siempre
  motor.empezar(pedido);
  for (;;) {
    if (motor.avanzar() === "lista") break;
    await new Promise((r) => setTimeout(r, 0));
  }
  c.nubesUniforms.nubesA.value = motor.mapa;
  motor.entregar();
  c.nubesUniforms.nubesHay.value = 1;

  const DIRECCION = "vec3 hacia( vec2 v ) { float lon = mix( zona.x, zona.y, v.x ), lat = mix( zona.z, zona.w, v.y ); return vec3( cos( lat ) * sin( lon ), sin( lat ), - cos( lat ) * cos( lon ) ); }";
  const pinta = (W, H, zona, mapa) => {
    const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
    const nubes = mapa ? c.NUBES_GLSL.replace("vec4 n = nubesDelMapa( nubesA, d, nubesCorreA );", "vec4 n = texture2D( recorte, v );") : c.NUBES_GLSL;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...c.uniformsDelCielo(), zona: { value: zona }, recorte: { value: mapa } },
      depthTest: false,
      depthWrite: false,
      defines: { NUBES_SUAVES: 1 },
      vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
      fragmentShader: `varying vec2 v; uniform vec3 sunDir; uniform vec4 zona; uniform sampler2D recorte;\n${c.CIELO_GLSL}\n${nubes}\n${DIRECCION}\nvoid main() { vec3 d = hacia( v ); float queda; vec3 col = conNubes( cieloBase( d ), d, queda ); gl_FragColor = vec4( col, queda ); }`,
    });
    const e = new THREE.Scene();
    e.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
    gl.setRenderTarget(rt);
    gl.render(e, cam);
    const px = new Float32Array(W * H * 4);
    gl.readRenderTargetPixels(rt, 0, 0, W, H, px);
    gl.setRenderTarget(null);
    rt.dispose();
    const u8 = new Uint8Array(px.buffer);
    let s = "";
    for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(s);
  };
  const cupula = pinta(1024, 512, new THREE.Vector4(-Math.PI, Math.PI, -Math.PI / 2, Math.PI / 2), null);

  // el recorte: los mismos rayos, pero derecho a la parte que mira la cámara
  const zona = new THREE.Vector4(...R.zona.map((v) => v * G));
  const W = ancho, H = Math.round((ancho * (R.zona[3] - R.zona[2])) / (R.zona[1] - R.zona[0]));
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const frag = n.NUBES_FRAGMENT.replace("uniform float lado;", `uniform vec2 lado;\nuniform vec4 zona;\n${DIRECCION}`).replace("direccionDelMapa( vUv +", "hacia( vUv +");
  if (frag.includes("direccionDelMapa( vUv")) throw new Error("cambió el rayo de las nubes");
  const m = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: n.PANTALLA_VERTEX,
    fragmentShader: frag,
    uniforms: {
      forma: { value: motor.forma.texture }, detalle: { value: motor.detalle.texture }, sol: { value: pedido.sol.normalize() }, viento: { value: pedido.viento },
      cobertura: { value: R.cobertura }, evolucion: { value: R.evolucion }, muestra: { value: 0 }, lado: { value: new THREE.Vector2(W, H) }, zona: { value: zona },
    },
    defines: { PASOS: pasos, LUZ: luz },
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ConstantAlphaFactor,
    blendDst: THREE.OneMinusConstantAlphaFactor,
    blendSrcAlpha: THREE.ConstantAlphaFactor,
    blendDstAlpha: THREE.OneMinusConstantAlphaFactor,
  });
  const e = new THREE.Scene(), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const tela = new THREE.Mesh(g, m);
  tela.frustumCulled = false;
  e.add(tela);
  gl.autoClear = false;
  rt.scissorTest = true;
  const uno = new Float32Array(4), P = 256;
  for (let q = 0; q < muestras; q++) {
    m.uniforms.muestra.value = q;
    m.blendAlpha = 1 / (q + 1);
    for (let y = 0; y < H; y += P)
      for (let x = 0; x < W; x += P) {
        rt.scissor.set(x, y, Math.min(P, W - x), Math.min(P, H - y));
        gl.setRenderTarget(rt);
        gl.render(e, cam);
        gl.readRenderTargetPixels(rt, x, y, 1, 1, uno); // espera a que termine
        await new Promise((r) => setTimeout(r, 0));
      }
  }
  gl.setRenderTarget(null);
  gl.autoClear = true;
  const vista = pinta(W, H, zona, rt.texture);
  rt.dispose();
  return {
    cupula, vista, medidas: [W, H], sol: [...cielo.sol], alto: (sube * 180) / Math.PI, principal: [...cielo.principal.hacia], color: [...cielo.principal.color],
    cenit: [...cielo.cenit], horizonte: [...cielo.horizonte], exposicion: cielo.exposicion, estrellas: cielo.estado.stars, deNoche,
  };
}

(async () => {
  fs.mkdirSync(carpeta, { recursive: true });
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const p = await (await b.newContext({ viewport: { width: 64, height: 64 } })).newPage();
  p.on("pageerror", (e) => console.log("AVISO", e.message.slice(0, 400)));
  p.on("console", (m) => m.type() === "error" && console.log("AVISO", m.text().slice(0, 900)));
  await p.goto(`http://127.0.0.1:${puerto}/terminos-y-condiciones`, { waitUntil: "load" }).catch(() => {});
  await p.evaluate(`(async () => {
    const [THREE, c, m, n, cl] = await Promise.all(["/node_modules/.vite/deps/three.js", "/src/components/configurator/cieloUniforms.ts", "/src/components/configurator/cielo/motorDeNubes.ts", "/src/components/configurator/cielo/nubesGlsl.ts", "/src/lib/cieloDeLaHora.ts"].map((u) => import(u)));
    const gl = new THREE.WebGLRenderer({ antialias: false });
    gl.getContext().getExtension("EXT_color_buffer_float");
    gl.getContext().getExtension("OES_texture_float_linear");
    const motor = new m.MotorDeNubes(gl, { lado: 512, pasos: 48, luz: 4, muestras: 2 });
    window.__cielo = { THREE, c, n, cl, gl, motor, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  })()`);
  for (const { hora, az } of R.horas) {
    if (fs.existsSync(`${carpeta}/vista-${hora}.f32`) && !process.env.FORZAR) continue;
    const t0 = Date.now();
    const { cupula, vista, ...ficha } = await p.evaluate(enElNavegador, { R, ancho: +ancho, pasos, luz, muestras, hora, az });
    fs.writeFileSync(`${carpeta}/cupula-${hora}.f32`, Buffer.from(cupula, "base64"));
    fs.writeFileSync(`${carpeta}/vista-${hora}.f32`, Buffer.from(vista, "base64"));
    fs.writeFileSync(`${carpeta}/cielo-${hora}.json`, JSON.stringify({ hora, az, zona: R.zona, ...ficha }));
    console.log(hora, ((Date.now() - t0) / 1000).toFixed(1), "s", JSON.stringify(ficha));
  }
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
