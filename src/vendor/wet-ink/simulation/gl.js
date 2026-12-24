export const FULLSCREEN_VERTEX = `#version 300 es
out vec2 v_uv;

void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

const programs = new WeakMap();

/** Simulations on the same canvas share their programs, as compiling takes far longer than anything else. */
export function createProgram(gl, vertexSource, fragmentSource) {
  let known = programs.get(gl);

  if (!known) {
    known = new Map();
    programs.set(gl, known);
    // Programs die with the context, for example in a phone's background tab. Kept, they would draw a blank sheet.
    gl.canvas.addEventListener?.("webglcontextlost", () => programs.delete(gl), { once: true });
  }

  const source = vertexSource + fragmentSource;

  if (!known.has(source)) {
    known.set(source, compileProgram(gl, vertexSource, fragmentSource));
  }

  return known.get(source);
}

/**
 * Starts the compile and link without asking how they went: asking waits for that one program, so asking
 * later lets the browser build them all side by side. The first use of `uniforms` checks and reads them.
 */
function compileProgram(gl, vertexSource, fragmentSource) {
  gl.getExtension("KHR_parallel_shader_compile");
  const program = gl.createProgram();
  const shaders = [compileShader(gl, gl.VERTEX_SHADER, vertexSource), compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource)];
  shaders.forEach((shader) => gl.attachShader(program, shader));
  gl.linkProgram(program);
  let uniforms;

  return {
    program,
    get uniforms() {
      return (uniforms ??= readUniforms(gl, program, shaders));
    },
  };
}

/**
 * Resolves once every program started on this canvas so far is built. Using one sooner freezes the page until the GPU is
 * done with it, up to 2 s. Browsers that cannot tell resolve at once, and so does a build that takes too long.
 */
export async function programsReady(gl, longestMs = 15000) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const started = [...(programs.get(gl)?.values() ?? [])];
  const giveUp = performance.now() + longestMs;
  const isBuilt = ({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);

  while (parallel && !gl.isContextLost() && performance.now() < giveUp && !started.every(isBuilt)) {
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
}

function readUniforms(gl, program, shaders) {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = [gl.getProgramInfoLog(program), ...shaders.map((shader) => gl.getShaderInfoLog(shader))];
    throw new Error(`Program failed to link: ${log.filter(Boolean).join(" ")}`);
  }

  const uniforms = new Map();
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);

  for (let index = 0; index < count; index += 1) {
    const { name, type } = gl.getActiveUniform(program, index);
    // Arrays are listed by their first item.
    uniforms.set(name.replace("[0]", ""), { location: gl.getUniformLocation(program, name), type });
  }

  return uniforms;
}

/** Sets uniforms by name. Textures are passed as WebGLTexture and get units in order. */
export function setUniforms(gl, { uniforms }, values) {
  let unit = 0;

  for (const [name, value] of Object.entries(values)) {
    const uniform = uniforms.get(name);

    if (!uniform) {
      continue;
    }

    if (uniform.type === gl.SAMPLER_2D || uniform.type === gl.SAMPLER_CUBE) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(uniform.type === gl.SAMPLER_2D ? gl.TEXTURE_2D : gl.TEXTURE_CUBE_MAP, value);
      gl.uniform1i(uniform.location, unit);
      unit += 1;
    } else if (uniform.type === gl.INT || uniform.type === gl.BOOL) {
      gl.uniform1i(uniform.location, value);
    } else if (uniform.type === gl.FLOAT && Array.isArray(value)) {
      gl.uniform1fv(uniform.location, value);
    } else if (uniform.type === gl.FLOAT) {
      gl.uniform1f(uniform.location, value);
    } else if (uniform.type === gl.FLOAT_VEC2) {
      gl.uniform2fv(uniform.location, value);
    } else if (uniform.type === gl.FLOAT_VEC3) {
      gl.uniform3fv(uniform.location, value);
    } else if (uniform.type === gl.FLOAT_VEC4) {
      gl.uniform4fv(uniform.location, value);
    } else {
      throw new Error(`Unsupported uniform type for ${name}`);
    }
  }
}

export function createTexture(gl, width, height, internalFormat, { filter = gl.NEAREST, mipmaps = false } = {}) {
  const texture = gl.createTexture();
  const levels = mipmaps ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, levels, internalFormat, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  return texture;
}

export function createTarget(gl, textures) {
  const framebuffer = gl.createFramebuffer();
  const attachments = [];

  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);

  for (let index = 0; index < textures.length; index += 1) {
    const attachment = gl.COLOR_ATTACHMENT0 + index;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, textures[index], 0);
    attachments.push(attachment);
  }

  gl.drawBuffers(attachments);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    throw new Error(`This GPU cannot draw to the ink textures (status ${status})`);
  }

  return { framebuffer, textures };
}

export function deleteTarget(gl, target) {
  gl.deleteFramebuffer(target.framebuffer);

  for (const texture of target.textures) {
    gl.deleteTexture(texture);
  }
}
