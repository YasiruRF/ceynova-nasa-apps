/** Texture helpers: a one-pixel placeholder and an image loader with mipmaps. */

export interface TextureOptions {
  /** true for colour images: sampling returns linear light. false for data such as slopes. */
  srgb: boolean;
}

function configure(gl: WebGL2RenderingContext, mipmaps: boolean): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); // longitude wraps around
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); // latitude does not
}

/** One-pixel texture used until the real image has loaded. */
export function placeholderTexture(
  gl: WebGL2RenderingContext,
  rgba: [number, number, number, number],
  opts: TextureOptions,
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('could not create texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array(rgba),
  );
  configure(gl, false);
  return tex;
}

/** Largest size that fits the device limit while keeping the aspect ratio. */
export function fitSize(width: number, height: number, maxSize: number): [number, number] {
  const k = Math.min(1, maxSize / Math.max(width, height));
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

/** Loads an image from the app's own files into a mipmapped texture. */
export async function loadTexture(
  gl: WebGL2RenderingContext,
  url: string,
  opts: TextureOptions,
): Promise<WebGLTexture> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();

  let source: TexImageSource = img;
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const [w, h] = fitSize(img.naturalWidth, img.naturalHeight, maxSize);
  if (w !== img.naturalWidth || h !== img.naturalHeight) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(img, 0, 0, w, h);
    source = canvas;
  }

  const tex = gl.createTexture();
  if (!tex) throw new Error('could not create texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  configure(gl, true);
  return tex;
}
