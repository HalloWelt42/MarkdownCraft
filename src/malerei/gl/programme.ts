/** Kleines Werkzeug über WebGL2: Programme mit Werten nach Namen, Ziele zum Hineinzeichnen, Rechtecke. */

export type Wert = number | boolean | readonly number[] | Float32Array | WebGLTexture;
export type Werte = Record<string, Wert>;

export interface Programm {
  p: WebGLProgram;
  stellen: Map<string, { ort: WebGLUniformLocation; typ: number; einheit: number }>;
}

/** Textur, in die sich zeichnen lässt. */
export interface Ziel {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  breite: number;
  hoehe: number;
  bytes: number;
}

export type Format = 'rgba8' | 'rgba16f' | 'r8';
const BYTES: Record<Format, number> = { rgba8: 4, rgba16f: 8, r8: 1 };

export class GlFehler extends Error {}

export class Gl {
  readonly gl: WebGL2RenderingContext;
  private readonly vao: WebGLVertexArrayObject;
  /** Belegter Grafikspeicher in Bytes (Texturen dieses Werkzeugs). */
  belegt = 0;

  constructor(leinwand: HTMLCanvasElement | OffscreenCanvas) {
    const gl = leinwand.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new GlFehler('webgl2');
    if (!gl.getExtension('EXT_color_buffer_half_float') && !gl.getExtension('EXT_color_buffer_float')) throw new GlFehler('rgba16f');
    gl.getExtension('OES_texture_float_linear');
    this.gl = gl;
    this.vao = gl.createVertexArray();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  }

  programm(vertex: string, fragment: string): Programm {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [art, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl.createShader(art);
      if (!s) throw new GlFehler('shader');
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new GlFehler(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new GlFehler(gl.getProgramInfoLog(p) ?? 'programm');
    const stellen: Programm['stellen'] = new Map();
    let einheit = 0;
    const anzahl = (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number | null) ?? 0;
    for (let i = 0; i < anzahl; i++) {
      const info = gl.getActiveUniform(p, i);
      const ort = info && gl.getUniformLocation(p, info.name);
      if (info && ort) stellen.set(info.name, { ort, typ: info.type, einheit: info.type === gl.SAMPLER_2D ? einheit++ : 0 });
    }
    return { p, stellen };
  }

  /** Programm wählen und seine Werte setzen; was der Shader nicht benutzt, fällt weg. */
  benutzen(prog: Programm, werte: Werte): void {
    const gl = this.gl;
    gl.useProgram(prog.p);
    for (const [name, wert] of Object.entries(werte)) {
      const s = prog.stellen.get(name);
      if (!s) continue;
      switch (s.typ) {
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + s.einheit);
          gl.bindTexture(gl.TEXTURE_2D, wert as WebGLTexture);
          gl.uniform1i(s.ort, s.einheit);
          break;
        case gl.FLOAT: gl.uniform1f(s.ort, wert as number); break;
        case gl.INT:
        case gl.BOOL: gl.uniform1i(s.ort, Number(wert)); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(s.ort, wert as number[]); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(s.ort, wert as number[]); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(s.ort, wert as number[]); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(s.ort, false, wert as number[]); break;
      }
    }
  }

  /** Hierhin zeichnen, auf `r` begrenzt; ohne Ziel auf den Schirm. */
  aufs(ziel: Ziel | null, r?: Rechteck): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel?.fbo ?? null);
    const [b, h] = ziel ? [ziel.breite, ziel.hoehe] : [gl.drawingBufferWidth, gl.drawingBufferHeight];
    gl.viewport(0, 0, b, h);
    if (r) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(r.x, r.y, Math.max(0, r.b), Math.max(0, r.h));
    } else {
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  /** Ein Durchgang über die ganze Fläche des Ziels (durch `r` begrenzt). */
  flaeche(prog: Programm, ziel: Ziel | null, r: Rechteck | undefined, werte: Werte): void {
    const gl = this.gl;
    this.aufs(ziel, r);
    gl.disable(gl.BLEND);
    this.benutzen(prog, werte);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  leeren(ziel: Ziel, r?: Rechteck, farbe: readonly [number, number, number, number] = [0, 0, 0, 0]): void {
    const gl = this.gl;
    this.aufs(ziel, r);
    gl.clearColor(...farbe);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Kopiert `r` aus `von` nach `nach` an die Stelle x, y; beide im selben Format. */
  kopieren(von: Ziel, r: Rechteck, nach: Ziel, x: number, y: number): void {
    // Außerhalb beider Flächen gibt es nichts zu holen: beschneiden, statt sich auf den Treiber zu verlassen.
    let { x: sx, y: sy, b, h } = r;
    const links = Math.max(0, -sx, -x);
    const oben = Math.max(0, -sy, -y);
    sx += links; x += links; b -= links;
    sy += oben; y += oben; h -= oben;
    b = Math.min(b, von.breite - sx, nach.breite - x);
    h = Math.min(h, von.hoehe - sy, nach.hoehe - y);
    if (b <= 0 || h <= 0) return;
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, von.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, nach.fbo);
    gl.blitFramebuffer(sx, sy, sx + b, sy + h, x, y, x + b, y + h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  ziel(breite: number, hoehe: number, format: Format): Ziel {
    const gl = this.gl;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format === 'rgba8' ? gl.RGBA8 : format === 'r8' ? gl.R8 : gl.RGBA16F, breite, hoehe);
    this.abtasten(gl.CLAMP_TO_EDGE, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const bytes = breite * hoehe * BYTES[format];
    this.belegt += bytes;
    return { tex, fbo, breite, hoehe, bytes };
  }

  freigeben(ziel: Ziel | null | undefined): void {
    if (!ziel) return;
    this.gl.deleteFramebuffer(ziel.fbo);
    this.gl.deleteTexture(ziel.tex);
    this.belegt -= ziel.bytes;
  }

  /** Graustufen als wiederholbare Textur mit Verkleinerungsstufen (Spitze, Korn). */
  graustufen(daten: Uint8Array, n: number, wiederholt: boolean): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, daten);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.abtasten(wiederholt ? gl.REPEAT : gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR);
    return tex;
  }

  private abtasten(rand: number, klein: number): void {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, rand);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, rand);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, klein);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  lesen(ziel: Ziel, r: Rechteck): Uint8Array {
    const gl = this.gl;
    const aus = new Uint8Array(r.b * r.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel.fbo);
    gl.readPixels(r.x, r.y, r.b, r.h, gl.RGBA, gl.UNSIGNED_BYTE, aus);
    return aus;
  }

  /** Liest ohne zu warten: Der Grafikchip kopiert in einen Puffer, abgeholt wird, wenn er fertig ist. */
  async lesenSpaeter(ziel: Ziel): Promise<Uint8Array> {
    const gl = this.gl;
    const puffer = gl.createBuffer();
    const laenge = ziel.breite * ziel.hoehe * 4;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, puffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, laenge, gl.STREAM_READ);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel.fbo);
    gl.readPixels(0, 0, ziel.breite, ziel.hoehe, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const marke = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    for (let i = 0; marke && i < 400; i++) {
      const stand = gl.clientWaitSync(marke, 0, 0);
      if (stand === gl.ALREADY_SIGNALED || stand === gl.CONDITION_SATISFIED || stand === gl.WAIT_FAILED) break;
      await new Promise((ok) => setTimeout(ok, 5));
    }
    if (marke) gl.deleteSync(marke);
    if (gl.isContextLost()) throw new GlFehler('verloren');
    const aus = new Uint8Array(laenge);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, puffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, aus);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(puffer);
    return aus;
  }

  /** Schreibt Pixel (vormultipliziert, 8 Bit) in ein Ziel. */
  schreiben(ziel: Ziel, r: Rechteck, daten: Uint8Array): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ziel.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, r.x, r.y, r.b, r.h, gl.RGBA, gl.UNSIGNED_BYTE, daten);
  }

  /** Schreibt ein Bild (oder eine Zeichenfläche) nach x, y, vormultipliziert. */
  bildSchreiben(ziel: Ziel, bild: TexImageSource, x = 0, y = 0): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ziel.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, bild);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  /** Schreibt Graustufen (Auswahl). */
  graustufenSchreiben(ziel: Ziel, daten: Uint8Array): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ziel.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ziel.breite, ziel.hoehe, gl.RED, gl.UNSIGNED_BYTE, daten);
  }
}

// ---------- Rechtecke ----------

export interface Rechteck {
  x: number;
  y: number;
  b: number;
  h: number;
}

/** Wächst mit jedem Stempel und liefert das geänderte Rechteck in ganzen Pixeln. */
export class Schmutz {
  private x0 = Infinity;
  private y0 = Infinity;
  private x1 = -Infinity;
  private y1 = -Infinity;

  dazu(x0: number, y0: number, x1: number, y1: number): void {
    if (x0 < this.x0) this.x0 = x0;
    if (y0 < this.y0) this.y0 = y0;
    if (x1 > this.x1) this.x1 = x1;
    if (y1 > this.y1) this.y1 = y1;
  }
  dazuRechteck(r: Rechteck | null): void {
    if (r) this.dazu(r.x, r.y, r.x + r.b, r.y + r.h);
  }
  /** Auf die Fläche beschnitten; null, wenn nichts zu tun ist. */
  rechteck(breite: number, hoehe: number): Rechteck | null {
    const x = Math.max(0, Math.floor(this.x0));
    const y = Math.max(0, Math.floor(this.y0));
    const b = Math.min(breite, Math.ceil(this.x1)) - x;
    const h = Math.min(hoehe, Math.ceil(this.y1)) - y;
    return b > 0 && h > 0 ? { x, y, b, h } : null;
  }
  leeren(): void {
    this.x0 = this.y0 = Infinity;
    this.x1 = this.y1 = -Infinity;
  }
}
