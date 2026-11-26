'use strict';
// SPDX-License-Identifier: MIT
// Original procedural GLSL; no textures or fetched resources.
var GL = (() => {
  const chunks = {
    noise: `
float mfhash(vec3 p){return fract(sin(dot(p,vec3(127.13,311.71,74.93)))*43758.237);}
vec2 mfgrad2(vec2 p){float a=mfhash(vec3(p,0.0))*6.2831853;return vec2(cos(a),sin(a));}
vec3 mfgrad3(vec3 p){float z=mfhash(p)*2.0-1.0,a=mfhash(p+19.17)*6.2831853;float r=sqrt(max(0.0,1.0-z*z));return vec3(r*cos(a),r*sin(a),z);}
float mfcorner2(vec2 cell,vec2 d){float w=max(0.0,.5-dot(d,d));return w*w*w*w*dot(mfgrad2(cell),d);}
float snoise(vec2 p){float f=.366025404,g=.211324865;vec2 cell=floor(p+(p.x+p.y)*f),a=p-cell+(cell.x+cell.y)*g;vec2 order=a.x>a.y?vec2(1,0):vec2(0,1);vec2 b=a-order+g,c=a-1.0+2.0*g;return 70.0*(mfcorner2(cell,a)+mfcorner2(cell+order,b)+mfcorner2(cell+1.0,c));}
float mfcorner3(vec3 cell,vec3 d){float w=max(0.0,.6-dot(d,d));return w*w*w*w*dot(mfgrad3(cell),d);}
float snoise(vec3 p){vec3 cell=floor(p+(p.x+p.y+p.z)/3.0),a=p-cell+(cell.x+cell.y+cell.z)/6.0;vec3 hi,lo;if(a.x>=a.y){if(a.y>=a.z){hi=vec3(1,0,0);lo=vec3(1,1,0);}else if(a.x>=a.z){hi=vec3(1,0,0);lo=vec3(1,0,1);}else{hi=vec3(0,0,1);lo=vec3(1,0,1);}}else{if(a.x>=a.z){hi=vec3(0,1,0);lo=vec3(1,1,0);}else if(a.y>=a.z){hi=vec3(0,1,0);lo=vec3(0,1,1);}else{hi=vec3(0,0,1);lo=vec3(0,1,1);}}return 32.0*(mfcorner3(cell,a)+mfcorner3(cell+hi,a-hi+1.0/6.0)+mfcorner3(cell+lo,a-lo+1.0/3.0)+mfcorner3(cell+1.0,a-.5));}`,
    fbm: `float fbm(vec2 p){float n=0.0,a=.5;for(int i=0;i<4;i++){n+=snoise(p)*a;p=p*2.03+vec2(17.2,9.1);a*=.5;}return n;} float fbm(vec3 p){float n=0.0,a=.5;for(int i=0;i<4;i++){n+=snoise(p)*a;p=p*2.03+17.2;a*=.5;}return n;}`,
    hsv2rgb: `vec3 hsv2rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(0,2.0/3.0,1.0/3.0))*6.0-3.0);return c.z*mix(vec3(1),clamp(p-1.0,0.0,1.0),c.y);}`,
    palette: `vec3 palette(float t,vec3 a,vec3 b,vec3 c,vec3 d){return a+b*cos(6.2831853*(c*t+d));}`,
    sdf: `float sdCircle(vec2 p,float r){return length(p)-r;} float sdBox(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.0))+min(max(q.x,q.y),0.0);} float sdRoundBox(vec2 p,vec2 b,float r){return sdBox(p,b-r)-r;} float sdSphere(vec3 p,float r){return length(p)-r;} float sdTorus(vec3 p,vec2 t){return length(vec2(length(p.xz)-t.x,p.y))-t.y;} float smoothUnion(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.0,1.0);return mix(b,a,h)-k*h*(1.0-h);}`,
    aces: `vec3 aces(vec3 c){return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.0,1.0);}`,
    grain: `float grain(vec2 p,float frame){return fract(sin(dot(p,vec2(12.91,78.23))+frame*17.13)*43758.1)-.5;}`,
    vignette: `float vignette(vec2 uv,float strength){vec2 p=uv*2.0-1.0;return clamp(1.0-dot(p,p)*strength,0.0,1.0);}`,
  };
  const frag = (body, names = []) => {
    const keys = [...new Set([...(names.includes('fbm') ? ['noise'] : []), ...names])];
    return `precision highp float;\nuniform float u_time;\nuniform vec2 u_res;\nuniform float u_frame;\nvarying vec2 v_uv;\n${keys
      .map(n => {
        if (!chunks[n]) throw Error('Unknown GLSL chunk ' + n);
        return chunks[n];
      })
      .join('\n')}\nvoid main(){vec2 uv=v_uv;vec2 p=(uv-.5)*vec2(u_res.x/u_res.y,1.0);${body}\n}`;
  };
  const create = (w = MF.W, h = MF.H) => {
    const canvas = mkCanvas(w * MF.S, h * MF.S),
      opts = { preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: false, antialias: false },
      gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
    if (!gl) throw Error('WebGL is unavailable');
    return { gl, canvas };
  };
  function shader(src, { w = MF.W, h = MF.H, uniforms = {}, scale = 1 } = {}) {
    const { gl, canvas } = create(w * scale, h * scale),
      v2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const values = { u_time: 0, u_res: [canvas.width, canvas.height], u_frame: 0, ...uniforms };
    const convert = v =>
      typeof v === 'string' && v.startsWith('#')
        ? hex2rgb(v)
            .slice(0, 3)
            .map(x => x / 255)
        : v;
    const type = v => {
      v = convert(v);
      return Array.isArray(v) || ArrayBuffer.isView(v) ? 'vec' + v.length : 'float';
    };
    let fs = src;
    for (const [key, value] of Object.entries(values))
      if (!new RegExp('uniform\\s+\\w+\\s+' + key + '\\b').test(fs)) fs = `uniform ${type(value)} ${key};\n` + fs;
    if (!/precision\s+\w+\s+float/.test(fs)) fs = 'precision highp float;\n' + fs;
    // Move generated declarations after the version and precision headers.
    fs = fs.replace(/^#version[^\n]*\n/m, '');
    fs = 'precision highp float;\n' + fs;
    if (v2)
      fs =
        '#version 300 es\nprecision highp float;\nout vec4 mfColor;\n' +
        fs
          .replace(/\bvarying\b/g, 'in')
          .replace(/\bgl_FragColor\b/g, 'mfColor')
          .replace(/\btexture2D\b/g, 'texture');
    const vs = v2
      ? '#version 300 es\nin vec2 a_pos;out vec2 v_uv;void main(){v_uv=a_pos*.5+.5;gl_Position=vec4(a_pos,0,1);}'
      : 'attribute vec2 a_pos;varying vec2 v_uv;void main(){v_uv=a_pos*.5+.5;gl_Position=vec4(a_pos,0,1);}';
    const compile = (kind, s) => {
      const sh = gl.createShader(kind);
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw Error(message + '\n' + s);
      }
      return sh;
    };
    const program = gl.createProgram(),
      vert = compile(gl.VERTEX_SHADER, vs),
      fragment = compile(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(program, vert);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_pos'),
      active = [];
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const info = gl.getActiveUniform(program, i);
      active.push({ ...info, name: info.name, type: info.type, location: gl.getUniformLocation(program, info.name) });
    }
    let disposed = false;
    return {
      canvas,
      render(input = {}) {
        if (disposed) throw Error('Shader disposed');
        const v = { ...values, ...input };
        v.u_res = [canvas.width, canvas.height];
        if (input.u_frame === undefined) v.u_frame = Math.floor((v.u_time || 0) * MF.FPS);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const u of active) {
          let a = convert(v[u.name] ?? (u.type === gl.FLOAT ? 0 : [0, 0, 0, 0]));
          if (u.type === gl.FLOAT) gl.uniform1f(u.location, a);
          else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.location, a);
          else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.location, a);
          else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.location, a);
          else throw Error('Unsupported uniform type ' + u.name);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        return canvas;
      },
      dispose() {
        if (!disposed) {
          gl.deleteBuffer(buffer);
          gl.deleteProgram(program);
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          disposed = true;
        }
      },
    };
  }
  const presets = {
    meshGradient({ colors = ['#0c143b', '#583fc8', '#fb7a8e'], ...o } = {}) {
      return shader(
        frag(
          'float a=.5+.5*sin(p.x*3.0+sin(p.y*4.0+u_time*.5));float b=.5+.5*cos(p.y*3.0-u_time*.4);gl_FragColor=vec4(mix(mix(c0,c1,a),c2,b*.65),1.0);',
        ),
        { ...o, uniforms: { c0: colors[0], c1: colors[1] || colors[0], c2: colors[2] || colors[0], ...o.uniforms } },
      );
    },
    synthwave({ sun = '#ff718a', grid = '#813bfa', sky = '#080c24', ...o } = {}) {
      return shader(
        frag(
          `vec3 col=sky;float horizon=.43;if(uv.y>horizon){vec2 q=(uv-vec2(.5,.61))*vec2(u_res.x/u_res.y,1.0);float disc=1.0-smoothstep(.155,.158,length(q));float bars=step(.25,fract(uv.y*70.0));col+=sun*disc*mix(bars,1.0,smoothstep(.56,.68,uv.y));col+=sun*.05*exp(-length(q)*5.0);}else{float d=max(.012,horizon-uv.y);vec2 q=vec2((uv.x-.5)/d,.17/d+u_time*.7);vec2 a=abs(fract(q)-.5);float lines=max(1.0-smoothstep(.015,.035,a.x),1.0-smoothstep(.015,.04,a.y));col+=grid*lines*smoothstep(0.0,.2,d); }gl_FragColor=vec4(col,1);`,
        ),
        { ...o, uniforms: { sun, grid, sky, ...o.uniforms } },
      );
    },
    liquidChrome(o = {}) {
      return shader(
        frag(
          'float n=sin(p.x*9.0+sin(p.y*7.0+u_time))+cos(p.y*8.0-u_time*.7+sin(p.x*6.0));float band=.5+.5*sin(n*3.0+u_time*.3);vec3 col=mix(vec3(.025,.04,.08),vec3(.85,.94,1),pow(band,4.0));col+=vec3(.22,.12,.32)*(.5+.5*cos(n*4.0));gl_FragColor=vec4(col,1);',
        ),
        o,
      );
    },
    plasma(o = {}) {
      return shader(
        frag(
          'float v=sin(p.x*8.0+u_time)+sin(p.y*9.0-u_time)+sin(length(p)*12.0-u_time*2.0);gl_FragColor=vec4(palette(v*.15,vec3(.45),vec3(.4),vec3(1),vec3(0,.2,.4)),1);',
          ['palette'],
        ),
        o,
      );
    },
    aurora(o = {}) {
      return shader(
        frag(
          'float n=fbm(vec2(p.x*3.0+u_time*.1,p.y*2.0));float ribbon=exp(-abs(p.y-.13*sin(p.x*4.0+u_time*.3)-n*.15)*16.0);vec3 col=vec3(.015,.025,.07)+ribbon*mix(vec3(.05,.85,.46),vec3(.4,.1,.85),uv.x);gl_FragColor=vec4(col,1);',
          ['fbm'],
        ),
        o,
      );
    },
    metaballs({ count = 6, ...o } = {}) {
      const n = clamp(count | 0, 1, 16);
      return shader(
        frag(
          `float v=0.0;for(int i=0;i<${n};i++){float k=float(i);vec2 center=vec2(sin(u_time*.6+k*2.4)*.45,cos(u_time*.7+k*1.8)*.25);vec2 d=p-center;v+=.008/(dot(d,d)+.003);}float edge=smoothstep(.9,1.05,v);vec3 col=mix(vec3(.025,.03,.08),palette(v*.13+u_time*.04,vec3(.5),vec3(.45),vec3(1),vec3(.1,.35,.5)),edge);gl_FragColor=vec4(col,1);`,
          ['palette'],
        ),
        o,
      );
    },
    warp(o = {}) {
      return shader(
        frag(
          'float r=max(.005,length(p)),a=atan(p.y,p.x);float beam=pow(.5+.5*sin(a*35.0+sin(a*9.0)),20.0);float travel=pow(.5+.5*sin(3.0/r-u_time*6.0),10.0);vec3 col=vec3(.025,.015,.07)+vec3(.2,.6,1)*beam*travel*smoothstep(.03,.4,r);gl_FragColor=vec4(col,1);',
        ),
        o,
      );
    },
    noiseField({ colors = ['#132b55', '#b575fa'], ...o } = {}) {
      return shader(
        frag('float n=fbm(vec3(p*3.0,u_time*.22))*.5+.5;gl_FragColor=vec4(mix(c0,c1,smoothstep(.15,.85,n)),1);', [
          'fbm',
        ]),
        { ...o, uniforms: { c0: colors[0], c1: colors[1] || colors[0], ...o.uniforms } },
      );
    },
  };
  return { create, shader, chunks, frag, presets };
})();
