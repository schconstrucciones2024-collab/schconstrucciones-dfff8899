import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CHAPA } from "@/config/roofMeshes";
import { BRASAS, CENIZA, lenaAlFuego } from "./brasas";
import { alrededorUniforms, aluminioDeAbertura, crearVidrio } from "./vidrio";
import { cieloUniforms } from "./cieloUniforms";
import { escenarioDe } from "@/config/escenarios";
import { createMarAbierto } from "./landscape/marAbiertoMaterial";
import {
  createBarkMaterial,
  createFoliageMaterial,
  createTerrainMaterial,
} from "./landscape/materials";
import { createPuebloMaterial } from "./landscape/puebloMaterial";
import { createRocaMaterial } from "./landscape/rocaMaterial";
import { SIN_SOMBRA, lejana } from "./landscape/sombraLejana";
import { crearMateriales } from "./parrilleroMateriales";
import { ribShading } from "./ribShading";

/** Lo que three.js le pasa a `onBeforeCompile` en un MeshStandardMaterial. */
const shaderEstandar = () =>
  ({
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    uniforms: {},
  }) as unknown as THREE.WebGLProgramParametersWithUniforms;

/**
 * Estos materiales cambian partes del código de three.js. Si una versión nueva las renombra, el reemplazo no haría nada y no habría
 * ningún error: el vidrio quedaría negro y la chapa sin nervios.
 */
describe("sombreados propios sobre three.js", () => {
  it("la chapa mide los nervios en la pantalla y promedia su pendiente", () => {
    for (const perfil of ["trapezoidal", "acanalada"] as const)
      for (const eje of ["x", "z"] as const) {
        const s = shaderEstandar(),
          m = ribShading({ perfil, paso: CHAPA.paso, alto: CHAPA.alto }, eje);
        m.onBeforeCompile(s);
        expect(s.uniforms).toHaveProperty("altoPantalla");
        for (const usa of [
          "attribute float fase;",
          "vPlano = 1.0 - smoothstep(",
          "vCruce = normalMatrix * ",
        ])
          expect(s.vertexShader, usa).toContain(usa);
        for (const usa of [
          "areaNervio( x + ancho )",
          "float solape = ",
          "flancosNervio( vFase + 0.5 * abarca )",
          "normal = normalize( llana - vCruce * pendiente );",
        ])
          expect(s.fragmentShader, usa).toContain(usa);
        expect(m.customProgramCacheKey()).toContain(`${perfil}-${CHAPA.paso}-${CHAPA.alto}-${eje}`);
      }
  });

  it("el promedio de la pendiente se anula a lo ancho de un nervio entero y conserva la subida de cada flanco", () => {
    // La misma cuenta que hace el sombreado, con el perfil trapezoidal.
    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
      area = (x: number) => {
        const p = x - Math.floor(x),
          sube = clamp(p - 0.3, 0, 0.2),
          baja = clamp(p - 0.8, 0, 0.2);
        return 0.5 * Math.floor(x) + 2.5 * (sube * sube - baja * baja) + Math.max(p - 0.5, 0);
      },
      pendiente = (x: number, ancho: number) =>
        (area(x + ancho) - 2 * area(x) + area(x - ancho)) / (ancho * ancho);
    // de cerca: valle y cresta planos, un flanco que sube y otro que baja (un alto de nervio en 0,2 pasos)
    expect(pendiente(0.1, 0.03)).toBeCloseTo(0, 6);
    expect(pendiente(0.65, 0.03)).toBeCloseTo(0, 6);
    expect(pendiente(0.4, 0.03)).toBeCloseTo(5, 6);
    expect(pendiente(0.9, 0.03)).toBeCloseTo(-5, 6);
    // de lejos: cuando un píxel abarca un nervio entero no queda ninguna línea
    for (let x = 0; x < 1; x += 0.13) expect(pendiente(x, 1)).toBeCloseTo(0, 6);
    // y el área es continua entre un nervio y el siguiente
    expect(area(1 - 1e-9)).toBeCloseTo(area(1), 6);
  });

  it("el vidrio suma el reflejo del cielo del visor a lo que se ve del otro lado", () => {
    const s = shaderEstandar(),
      vidrio = crearVidrio(1);
    vidrio.onBeforeCompile(s, undefined as unknown as THREE.WebGLRenderer);
    // comparte los colores del cielo: cambian con la hora sin volver a compilar
    expect(s.uniforms.zenith).toBe(cieloUniforms.zenith);
    expect(s.uniforms.sueloColor).toBe(alrededorUniforms.sueloColor);
    expect(s.uniforms.cieloTabla).toBe(cieloUniforms.cieloTabla);
    expect(s.uniforms.vidrioAfuera!.value).toBe(1);
    expect(s.vertexShader).toContain("vVidrioLado = objectNormal.z;");
    expect(s.fragmentShader).not.toContain("#include <opaque_fragment>");
    expect(s.fragmentShader).toContain("vidrioAlrededor( vVidrioMundo, reflect(");
    // refleja el suelo con sus sombras: las funciones van después de las de three que usan
    const three = s.fragmentShader.indexOf("#include <shadowmap_pars_fragment>");
    expect(three).toBeGreaterThan(0);
    expect(s.fragmentShader.indexOf("vec3 vidrioSuelo(")).toBeGreaterThan(three);
    expect(vidrio.transparent && !vidrio.depthWrite).toBe(true);
    // lo reflejado se suma entero: si se mezclara por el alfa, el cielo casi no se vería en el vidrio
    expect([vidrio.blending, vidrio.blendSrc, vidrio.blendDst]).toEqual([
      THREE.CustomBlending,
      THREE.OneFactor,
      THREE.OneMinusSrcAlphaFactor,
    ]);
    // y sin postproducción se corrige después de pasar a los colores de la pantalla
    expect(s.fragmentShader.indexOf("quedaFondo")).toBeGreaterThan(
      s.fragmentShader.indexOf("#include <colorspace_fragment>"),
    );
    vidrio.dispose();
  });

  it("las brasas brillan por las grietas y la leña del brasero recibe su resplandor", () => {
    const s = shaderEstandar();
    BRASAS.onBeforeCompile(s);
    expect(s.vertexShader).toContain("vBrasa = vec4( position, calor );");
    expect(s.fragmentShader).toContain("diffuseColor.rgb = mix( vec3( 0.014");
    expect(s.fragmentShader).toContain("* brasaRojo;");
    const c = shaderEstandar();
    CENIZA.onBeforeCompile(c);
    expect(c.vertexShader).toContain("vCeniza = position;");
    expect(c.fragmentShader).toContain("diffuseColor.a = smoothstep(");
    const l = shaderEstandar();
    lenaAlFuego(1).onBeforeCompile(l);
    expect(l.uniforms.fuegoPiso!.value).toBe(1);
    expect(l.vertexShader).toContain("vFuego = vec2( position.y - fuegoPiso");
    expect(l.fragmentShader).toContain("totalEmissiveRadiance += step( 0.0, vFuego.x )");
  });

  it("mientras se despeja la casa, los troncos quedan afuera de la oclusión ambiental, que los dibuja aunque ya no se vean", () => {
    const set = {
        map: new THREE.Texture(),
        normalMap: new THREE.Texture(),
        orm: new THREE.Texture(),
      },
      casa = { value: new THREE.Vector4(0, 0, -20, 6) },
      malla = { value: new THREE.Vector4(0, 0, 0, 0) },
      corteza = createBarkMaterial(set, {
        cerca: { value: 4.5 },
        casa,
        malla,
        plantados: { value: 1 },
      });
    expect(corteza.userData.noAO).toBe(true);
    casa.value.w = 0; // caminando no se despeja nada
    expect(corteza.userData.noAO).toBe(false);
    const s = shaderEstandar();
    corteza.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
    expect(s.fragmentShader).toContain("if ( queda < landscapeBayer( gl_FragCoord.xy ) ) discard;");
    // la malla hecha desde fotos, cuando está al lado, abre su propio hueco además del de la casa
    expect(s.uniforms.uDespeje).toBe(casa);
    expect(s.uniforms.uDespejeMalla).toBe(malla);
    expect(s.fragmentShader).toContain("queda = min( queda, quedaLibre( - vViewPosition ) );");
    expect(s.vertexShader).toContain("quedaDePlanta( pie, eje, uDespejeMalla )");
    corteza.dispose();
  });

  it("las hojas dejan pasar luz y las que miran para el otro lado no reflejan el cielo", () => {
    const s = shaderEstandar(),
      hojas = createFoliageMaterial(new THREE.Texture(), {
        cerca: { value: 4.5 },
        casa: { value: new THREE.Vector4(0, 0, -20, 6) },
        malla: { value: new THREE.Vector4(0, 0, 0, 0) },
        plantados: { value: 1 },
      });
    hojas.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
    for (const usa of [
      "reflectedLight.directDiffuse += leafIrradiance",
      "reflectedLight.indirectSpecular *= smoothstep( - 0.1, 0.5, dot( geometryNormal, geometryViewDir ) );",
      "float hoja = textureLod( map, vMapUv, cutLod ).a",
      "reflectedLight.indirectDiffuse *= 1.320;",
    ])
      expect(s.fragmentShader, usa).toContain(usa);
    expect(s.fragmentShader).not.toContain("normal *= faceDirection;");
    hojas.dispose();
  });

  it("los bordes de las hojas son suaves solo donde hay varias muestras por píxel", () => {
    const s = shaderEstandar(),
      nada = { value: new THREE.Vector4() },
      hojas = createFoliageMaterial(new THREE.Texture(), {
        cerca: { value: 4.5 },
        casa: nada,
        malla: nada,
        plantados: { value: 0 },
      });
    hojas.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
    const con = (destino: { samples: number } | null, antialias: boolean) => {
      const gl = {
        getRenderTarget: () => destino,
        getContextAttributes: () => ({ antialias }),
      } as unknown as THREE.WebGLRenderer;
      (hojas.onBeforeRender as (gl: THREE.WebGLRenderer) => void)(gl);
      return s.uniforms.uVariasMuestras!.value;
    };
    expect(con({ samples: 4 }, false)).toBe(1); // Ultra
    expect(con({ samples: 0 }, true)).toBe(0); // Alto y la captura en 4K
    expect(con(null, true)).toBe(1); // Económico, directo a la pantalla
    expect(con(null, false)).toBe(0);
    expect(hojas.alphaToCoverage).toBe(true);
    // esa transparencia no queda en la imagen: si no, por el borde de las hojas se ve el fondo de la página
    expect(hojas.transparent).toBe(false);
    expect([
      hojas.blending,
      hojas.blendSrc,
      hojas.blendDst,
      hojas.blendSrcAlpha,
      hojas.blendDstAlpha,
    ]).toEqual([
      THREE.CustomBlending,
      THREE.OneFactor,
      THREE.ZeroFactor,
      THREE.ZeroFactor,
      THREE.OneFactor,
    ]);
    // (la postproducción reconoce por `alphaTest` lo que no tiene que entrar en la oclusión)
    expect(hojas.alphaTest).toBeGreaterThan(0);
    hojas.dispose();
  });

  it("al piso de los nichos del parrillero le llega la luz de costado, no la del cielo que le tapa la mesada", () => {
    const s = shaderEstandar(),
      mats = crearMateriales();
    mats.piso.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
    expect(s.vertexShader).toContain("vCostado = normalMatrix * vec3( 1.0, 0.0, 0.0 );");
    expect(s.fragmentShader).toContain("getIBLIrradiance( normalize( vCostado ) )");
    expect(s.fragmentShader).not.toContain("getIBLIrradiance( geometryNormal )");
    expect(s.fragmentShader).toContain("reflectedLight.indirectSpecular *= 0.15;");
    expect(mats.piso.customProgramCacheKey()).not.toBe(mats.losa.customProgramCacheKey());
    for (const m of Object.values(mats)) m.dispose();
  });

  it("el aluminio de una abertura no refleja el cielo hacia adentro de la casa; en un tabique queda como viene", () => {
    const s = shaderEstandar();
    aluminioDeAbertura(-1).onBeforeCompile(s);
    expect(s.uniforms.aluminioAfuera!.value).toBe(-1);
    expect(s.vertexShader).toContain(
      "vAluminioCalle = normalMatrix * vec3( 0.0, 0.0, aluminioAfuera );",
    );
    expect(s.fragmentShader).toMatch(/#include <lights_fragment_maps>\s+radiance \*= mix\(/);
    const t = shaderEstandar(),
      antes = t.fragmentShader;
    aluminioDeAbertura(0).onBeforeCompile(t);
    expect(t.fragmentShader).toBe(antes);
    expect(aluminioDeAbertura(0).customProgramCacheKey()).not.toBe(
      aluminioDeAbertura(1).customProgramCacheKey(),
    );
  });

  /** Los materiales del paisaje que leen la sombra lejana, con texturas vacías. */
  const delPaisaje = () => {
    const t = new THREE.Texture(),
      set = { map: t, normalMap: t, orm: t },
      despeje = {
        cerca: { value: 4.5 },
        casa: { value: new THREE.Vector4(0, 0, -20, 6) },
        malla: { value: new THREE.Vector4(0, 0, 0, 0) },
        plantados: { value: 1 },
      },
      color = new THREE.Color(0.5, 0.4, 0.3),
      fotos = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1);
    const roca = { mar: -6, arena: color, simple: false, pardo: true };
    return {
      terreno: createTerrainMaterial(set, set, set, t, {
        soilTile: 2,
        maskExtent: 100,
        farStart: 40,
        farColor: color,
        meadowTint: color,
        baseTint: { color, verde: 0 },
        lugarTint: { color, verde: 0 },
        manchas: 1,
        soilTint: color,
        sombra: 0.4,
        casa: new THREE.Vector3(0, 0, 8),
        mar: -6,
        simple: false,
        costero: true,
      }),
      lajas: createRocaMaterial(set, despeje, { ...roca, losa: true }),
      bochas: createRocaMaterial(set, despeje, roca),
      pueblo: createPuebloMaterial({ color: fotos, relieve: fotos }, despeje),
      pastos: createFoliageMaterial(t, despeje, { alPie: true }),
    };
  };

  it("el terreno, el granito, el pueblo y las plantas reciben la sombra lejana", () => {
    for (const [nombre, m] of Object.entries(delPaisaje())) {
      const s = shaderEstandar();
      m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
      expect(s.uniforms.uLejana, nombre).toBe(lejana.uLejana);
      expect(s.vertexShader, nombre).toMatch(/vLejana = \( uLejanaM|vSolPlanta = uLejanaHay/);
      expect(s.fragmentShader, nombre).toContain("float solLejano = mix( 1.0, ");
      expect(s.fragmentShader, nombre).toMatch(
        /getDirectionalLightInfo\( directionalLight, directLight \);\s+directLight\.color \*= solLejano;/,
      );
      m.dispose();
    }
  });

  it("sin sombra lejana queda enchufada una textura de profundidad: con ninguna, el navegador no dibuja el suelo", () => {
    expect(lejana.uLejana.value).toBe(SIN_SOMBRA);
    expect(SIN_SOMBRA.isDepthTexture).toBe(true);
    expect(SIN_SOMBRA.compareFunction).toBe(THREE.LessEqualCompare);
    expect(SIN_SOMBRA.version).toBeGreaterThan(0); // si no, three no la sube a la placa
    expect(lejana.uLejanaHay.value).toBe(0);
  });

  it("el granito, el pueblo y el terreno cambian el color, el relieve y la oclusión de three.js", () => {
    const { lajas, bochas, pueblo, terreno, pastos } = delPaisaje();
    for (const [nombre, m, lugar] of [
      ["lajas", lajas, "vTrama = losa.xy;"],
      ["bochas", bochas, "vRocaD = vec3( abierto, vRocaP.y - instanceMatrix[3].y );"],
      ["pueblo", pueblo, "vTinte = tinte;"],
    ] as const) {
      const s = shaderEstandar();
      m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
      expect(s.vertexShader, nombre).toContain(lugar);
      for (const parte of [
        "map_fragment",
        "roughnessmap_fragment",
        "normal_fragment_maps",
        "aomap_fragment",
      ])
        expect(s.fragmentShader, `${nombre}: ${parte}`).not.toContain(`#include <${parte}>`);
    }
    const s = shaderEstandar();
    terreno.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
    expect(s.fragmentShader).not.toContain("#include <map_fragment>");
    expect(s.fragmentShader).toContain("* bordeSombra( vDirectionalShadowCoord[ i ] ),");
    // la oclusión y la aspereza del suelo salen de una sola lectura
    expect(s.fragmentShader).toContain("texture2D( uSoilOrm, soilUv ).rg, litter )");
    expect(s.fragmentShader).toContain("sueloTapado = sueloOR.r;");
    // cada uno se compila por separado
    const claves = [lajas, bochas, pueblo, terreno, pastos].map((m) => m.customProgramCacheKey());
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("el mar abierto sube y baja con las olas, refleja el cielo del visor y deja leer el horizonte", () => {
    const colores = escenarioDe("punta").mar as NonNullable<ReturnType<typeof escenarioDe>["mar"]>,
      t = new THREE.Texture(),
      zona = { s: 0, t: 0, largoS: 1, largoT: 1, alto: 1, ancho: 1, data: new Uint8Array(1) };
    for (const simple of [false, true]) {
      const { material, uniforms } = createMarAbierto(colores, t, t, zona, simple),
        s = shaderEstandar();
      material.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer);
      expect(s.uniforms.uTiempo).toBe(uniforms.uTiempo);
      expect(s.uniforms.zenith).toBe(cieloUniforms.zenith);
      expect(s.vertexShader).toContain("transformed.y += alza * (");
      for (const parte of [
        "map_fragment",
        "roughnessmap_fragment",
        "normal_fragment_maps",
        "fog_fragment",
      ])
        expect(s.fragmentShader, parte).not.toContain(`#include <${parte}>`);
      expect(s.fragmentShader).toContain("totalEmissiveRadiance += marCielo(");
      expect(s.fragmentShader).toContain("fogFactor * 0.5 );");
      expect("SIMPLE" in (material.defines ?? {})).toBe(simple);
      material.dispose();
    }
  });
});
