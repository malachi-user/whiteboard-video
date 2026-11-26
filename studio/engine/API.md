# Motion Forge engine API

Original MIT-licensed JavaScript. All drawing coordinates are world units. Time is seconds.
Angles are radians except `FX.longShadow.angle` (degrees) and `CAM.create.fov` (degrees).
Options objects are optional unless noted. Draw functions return `undefined` unless specified.
Callbacks must derive their output from their arguments, including explicit time and seed.

## Loading and frame contract

Load classic scripts in this order:

```html
<script src="../engine/fonts-data.js"></script>
<script src="../engine/motion.js"></script>
<script src="../engine/shapes.js"></script>
<script src="../engine/text.js"></script>
<script src="../engine/fx.js"></script>
<script src="../engine/camera.js"></script>
<script src="../engine/gl.js"></script>
<script src="../engine/audio.js"></script>
<script src="../engine/runtime.js"></script>
```

The five graphics scripts add only `P`, `T`, `FX`, `CAM`, and `GL` globals.
Initialize runtime-dependent resources in `film.setup()`, after `MF` and fonts exist.
Every `draw(c,t,frame)` must be seekable. Buffer pools are cleared on each acquisition.
Procedural texture caches are keyed by dimensions, options, seed, and output scale.
Cached texture canvases must be treated as read-only.

```js
film({size:[1920,1080], fps:30, dur:12, fonts:['Heebo'], bg:'#080c19',
  draw(c,t) {
    P.stroke(c,P.trim(P.circle(960,540,200),0,prog(t,0,1)),{color:'#7ce8df',width:6});
    T.draw(c,T.layout(c,'תנועה בקוד',{x:960,y:540,size:100}),T.fx.fadeUp(t,0));
  },
  score(A) { A.groove('synthwave',0,12,{bpm:120}); }
});
```

`MF.S` is output pixels / world units. A 1920-wide film rendered with `--width 640`
has `MF.S=1/3`. Use `drawLayer` or explicit destination dimensions for offscreen canvases.
Do not multiply geometry by `MF.S`; runtime has already scaled the main context.

## P: paths and geometry

A path is `{pts:[[x,y],...], closed:boolean}`. The closing vertex is implicit.
Paths contain sampled line segments. SVG curves and arcs are flattened at construction.
Inputs are not mutated. `paths` below means one path or an array of paths.
`u`, trim endpoints, and offsets are normalized arc-length fractions; offset `1` is a full turn.

| Signature | Parameters and purpose | Tiny example |
|---|---|---|
| `P.rect(x,y,w,h,r=0)` | Top-left, dimensions, clamped corner radius; closed path. | `P.rect(10,20,300,80,16)` |
| `P.circle(cx,cy,r,seg=96)` | Circle centre, radius, segment count. | `P.circle(0,0,100)` |
| `P.ellipse(cx,cy,rx,ry,seg=96)` | Ellipse radii and segments. | `P.ellipse(0,0,160,80)` |
| `P.poly(cx,cy,r,n,rot=0)` | Regular polygon; first vertex angle `rot`. | `P.poly(0,0,100,6)` |
| `P.star(cx,cy,r1,r2,n=5,rot=0)` | Alternating outer/inner radii; `n` tips. | `P.star(0,0,100,45)` |
| `P.arc(cx,cy,r,a0,a1,seg=48)` | Open arc including both endpoints. | `P.arc(0,0,100,0,Math.PI)` |
| `P.line(x0,y0,x1,y1)` | Open two-point segment. | `P.line(0,0,100,40)` |
| `P.polyline(pts,closed=false)` | Copy point array into a path. | `P.polyline([[0,0],[30,50]])` |
| `P.bezier(p0,c0,c1,p1,seg=32)` | Sample a cubic using two control points. | `P.bezier([0,0],[30,80],[70,-80],[100,0])` |
| `P.catmull(pts,closed=false,tension=.5,seg=12)` | Smooth interpolating spline; samples per span. | `P.catmull([[0,0],[50,80],[100,0]])` |
| `P.svg(d,{x=0,y=0,scale=1})` | Parse SVG M/L/H/V/C/S/Q/T/A/Z, relative or absolute; returns paths. Arc rotation uses SVG degrees. | `P.svg('M0 0h24v24z',{scale:4})` |
| `P.length(paths)` | Total arc length including closing segments. | `P.length(P.circle(0,0,100))` |
| `P.at(path,u)` | Clamped arc-length sample `{x,y,angle}` with tangent angle. | `P.at(p,.5)` |
| `P.trim(paths,start,end,offset=0)` | Closed paths wrap; may return multiple open pieces. Span of at least 1 returns the complete path. Open paths clamp endpoints. | `P.trim(p,.8,.2,.1)` |
| `P.resample(path,n=160)` | Evenly spaced points, preserving closure. | `P.resample(p,64)` |
| `P.morph(a,b,t,n=160)` | Equal sampling and least-distance winding/start alignment for closed shapes; endpoint direction alignment for open paths. | `P.morph(circle,star,.5)` |
| `P.transform(paths,{x=0,y=0,scale=1,sx=scale,sy=scale,rot=0,ox=0,oy=0})` | Scale/rotate about `(ox,oy)`, then translate; returns copied geometry. | `P.transform(p,{x:960,rot:t})` |
| `P.bounds(paths)` | Axis-aligned `{x,y,w,h}`. Empty paths return zero bounds. | `P.bounds(p)` |
| `P.wiggle(path,t,amp=10,freq=2,seed=1)` | Time-based vertex displacement. | `P.wiggle(p,t,12,3,8)` |
| `P.zigzag(path,amp=10,ridges=12)` | Alternating offsets normal to the sampled tangent. | `P.zigzag(p,8,20)` |
| `P.roundCorners(path,r=10)` | Round polygon vertices with sampled cubic joins. | `P.roundCorners(p,12)` |
| `P.trace(c,paths)` | Begin and trace a Canvas path; intentionally replaces the current path. | `P.trace(c,p); c.clip()` |
| `P.fill(c,paths,style='#fff')` | Fill with CSS color, gradient, or pattern. | `P.fill(c,p,'#7ce8df')` |
| `P.stroke(c,paths,{width=2,color='#fff',cap='round',join='round',dash=[],dashOffset=0})` | Stroke geometry with world-unit widths and dash lengths. | `P.stroke(c,p,{width:4,dash:[8,8]})` |
| `P.draw(c,paths,{fill,stroke,width=2,alpha=1,cap,join})` | Optional fill and stroke, multiplying context alpha. | `P.draw(c,p,{fill:'#acf',stroke:'#fff'})` |
| `P.repeater(c,n,{offset=[0,0],rotate=0,scale=1,opacityFrom=1,opacityTo=1,anchor=[0,0]},drawFn)` | Draw `n` independently transformed copies; rotation and translation accumulate, scale exponentiates. Callback `(c,i)`. | `P.repeater(c,8,{offset:[50,0]},g=>P.fill(g,p))` |
| `P.burst(c,cx,cy,t,t0,{count=12,r0=30,r1=200,width=5,color='#fff',dur=.8,rot=0})` | Radial line burst with head/tail trim; invisible outside its time span. | `P.burst(c,960,540,t,1)` |
| `P.ring(c,cx,cy,r,{width=3,color='#fff',trim=[0,1],offset=0})` | Convenience trimmed circle stroke. | `P.ring(c,960,540,200,{trim:[0,.7]})` |
| `P.blob(cx,cy,r,t,{seed=1,wobble=.18,points=8,speed=.6})` | Seeded smooth closed wobbling outline. | `P.blob(960,540,200,t)` |
| `P.wave(x0,x1,y,amp=30,freq=2,phase=0,seg=96)` | Sine path; `freq` is cycles across the span. | `P.wave(100,1800,540,70,3,t)` |
| `P.arrow(x0,y0,x1,y1,{head=24})` | Open shaft and chevron paths. | `P.stroke(c,P.arrow(0,0,200,60))` |
| `P.grid(c,{spacing=60,color='#334',width=1,x=0,y=0,w=MF.W,h=MF.H})` | Rectangular line grid. | `P.grid(c,{spacing:80})` |
| `P.dots(c,{spacing=40,r=2,color='#445',x=0,y=0,w=MF.W,h=MF.H,fn})` | Dot lattice or custom callback `fn(c,x,y,i)`. | `P.dots(c,{r:1.5})` |
| `P.icon(c,name,x,y,size=24,{fill,stroke='#fff',width=1.7})` | Draw a named icon centred at `(x,y)`; width is in its 24-unit design box. Unknown names throw. | `P.icon(c,'rocket',960,540,96)` |

`P.ICONS` contains original geometric paths in a 24×24 design box:
`heart star check close plus minus play pause bolt bell chat user users lock unlock globe rocket chart bars trend search home mail camera music cart gift flame sparkle cursor pointer calendar clock cloud code cpu shield target trophy bulb thumb share download upload settings wifi battery phone`.
Treat this registry as read-only. Example: `P.transform(P.ICONS.heart,{scale:4})`.

## T: typography

`T.layout` returns `{glyphs,lines,width,height,dir,font}`. A glyph is
`{ch,x,y,w,h,cx,cy,line,i,word,iw,display}`. Coordinates are its top-left box and centre;
`line`, `i`, `word`, and `iw` are zero-based line, logical glyph, word, and within-word indices.
`display` mirrors brackets when appropriate. The glyph array remains in logical reading order.
Spaces are glyphs; wrap-boundary trailing spaces are discarded. Newlines split lines.
Emoji sequences and Hebrew combining marks use `Intl.Segmenter` grapheme boundaries.

Light bidi resolves Hebrew runs right-to-left and Latin/numeric runs left-to-right.
Direction `auto` uses the first strong letter. Explicit `ltr`/`rtl` overrides the base direction.
This is a Hebrew/Latin layout system; full Unicode bidi embeddings and Arabic shaping are outside its scope.
A font must be listed in `film.fonts`; use embedded families from `MF_FONTS`.

| Signature | Parameters and purpose | Tiny example |
|---|---|---|
| `T.font(size,family='Heebo',weight=700,style='')` | CSS font string; optional italic style. | `T.font(96,'Heebo',800)` |
| `T.isRTL(str)` | Whether the text contains Hebrew/Arabic-range characters. | `T.isRTL('שלום')` |
| `T.layout(c,str,{size=80,family='Heebo',weight=700,font,tracking=0,lineHeight=1.15,maxWidth=0,align='center',x=0,y=0,baseline='middle',dir='auto'})` | Measure/wrap/position graphemes. Tracking is em; lineHeight is size multiplier. `font` overrides font options. Align: left/center/right/start/end. Baseline: top/hanging/middle/alphabetic/bottom/ideographic. `maxWidth=0` disables wrapping; oversized words stay whole. | `T.layout(c,'שלום 2026 CODE',{x:960,y:540,size:100})` |
| `T.draw(c,L,anim,{color='#fff',stroke,strokeWidth=1,shadow,gradient})` | Draw layout. `anim(g,i,n)` returns per-glyph transforms. Shadow is `{color='#000',blur=0,x=0,y=0}`. Gradient is a Canvas fill style. | `T.draw(c,L,T.fx.fadeUp(t,0))` |
| `T.range(t,i,n,{start=0,dur=.6,overlap=.5,order='reading',ease=E.outCubic,seed=1})` | Per-glyph eased progress. Delay is rank × dur × (1-overlap). Order: reading/reverse/center/edges/random. Random ranks are a seeded permutation. | `g=>({alpha:T.range(t,g.i,L.glyphs.length,{overlap:.9})})` |
| `T.maskReveal(c,L,t,t0,{dur=.6,dir='up',ease=E.outCubic,stagger=.1,color='#fff'})` | Line masks reveal translated text; direction up/down/left/right. | `T.maskReveal(c,L,t,1,{dir:'right'})` |
| `T.highlight(c,L,t,t0,{dur=.6,color='#ffe34b',pad=6,skew=0,line})` | Marker sweep behind selected zero-based line or all lines; respects reading direction. Call before text. | `T.highlight(c,L,t,0); T.draw(c,L)` |
| `T.underline(c,L,t,t0,{dur=.6,color='#fff',width=4,offset=8})` | Reading-direction line sweep below each line box. | `T.underline(c,L,t,0,{color:'#7ce8df'})` |
| `T.counter(t,t0,t1,from,to,{decimals=0,prefix='',suffix='',ease=E.outCubic,separator=','})` | Animated fixed-decimal string with grouped thousands. | `T.counter(t,0,2,0,1000000)` |
| `T.onPath(c,str,path,{offset=0,size=40,family='Heebo',weight=700,color='#fff',align='center'})` | Tangent-aligned text on arc length. Offset is world units; align left/center/right. Closed paths wrap. | `T.onPath(c,'ORBIT',P.circle(960,540,220),{offset:t*50})` |
| `T.fit(c,str,maxW,{family='Heebo',weight=700,maxSize=200})` | Binary-search the largest fitting font size. | `T.fit(c,'תנועה בקוד',800,{maxSize:180})` |

An animator returns any of `{dx=0,dy=0,sx=1,sy=1,scale=1,rot=0,alpha=1,blur=0,color,skew=0,ch}`.
Transforms apply about the glyph centre; scale multiplies sx/sy. `skew` is a shear coefficient.
`ch` replaces a grapheme without reflowing the layout. Positive blur is converted to output pixels.

All entry presets return `anim(g,i,n)`. Unless shown otherwise, signature is
`T.fx.name(t,t0=0,{dur=.6,stagger=.035,ease=E.outCubic,...})`.
Stagger is seconds per logical glyph, so Hebrew entries follow reading order.

| Preset | Additional options / behavior | Tiny example |
|---|---|---|
| `T.fx.fadeUp(t,t0,o)` | `dist=60`; upward entry and opacity. | `T.fx.fadeUp(t,1,{dist:90})` |
| `T.fx.scaleIn(t,t0,o)` | Overshoot pop; default ease is linear before outBack. | `T.fx.scaleIn(t,1,{stagger:.02})` |
| `T.fx.blurIn(t,t0,o)` | `blur=24`; focus and opacity. | `T.fx.blurIn(t,1,{blur:36})` |
| `T.fx.typewriter(t,t0=0,{cps=16,caret=false})` | Reveal characters at a fixed rate; optional caret replaces the next glyph. | `T.fx.typewriter(t,1,{cps:20,caret:true})` |
| `T.fx.scramble(t,t0=0,{dur=.8,charset='אבגדהוזחטיכלמנסעפצקרשת0123456789',seed=1})` | Deterministic 24 Hz decode, preserving whitespace. | `T.fx.scramble(t,1,{seed:7})` |
| `T.fx.wave(t,{amp=16,freq=.5,speed=3})` | Continuous sine displacement; freq is phase per glyph, speed radians/sec. | `T.fx.wave(t,{amp:8})` |
| `T.fx.dropIn(t,t0,o)` | `dist=160`; bounce easing; default ease linear before bounce. | `T.fx.dropIn(t,0)` |
| `T.fx.flipIn(t,t0,o)` | Vertical scale plus shear to suggest a flip. | `T.fx.flipIn(t,0)` |
| `T.fx.stampIn(t,t0,o)` | Scale 3→1 plus deterministic horizontal shake. | `T.fx.stampIn(t,0)` |
| `T.fx.trackIn(t,t0,o)` | `center=0,spread=2`; converge from wide tracking about supplied world-space x. | `T.fx.trackIn(t,0,{center:960})` |
| `T.fx.slideIn(t,t0,o)` | `from='left',dist=120`; left/right/up/down. | `T.fx.slideIn(t,0,{from:'right'})` |
| `T.out.fadeUp(t,t0,o)` | `dist=60`; translate upward and fade out. | `T.out.fadeUp(t,3)` |
| `T.out.scale(t,t0,o)` | Shrink to zero and fade. | `T.out.scale(t,3)` |
| `T.out.blur(t,t0,o)` | `blur=24`; defocus and fade. | `T.out.blur(t,3)` |
| `T.out.slide(t,t0,o)` | `from='right',dist=120`; exit toward named side. | `T.out.slide(t,3,{from:'left'})` |

`T.fx.out` aliases `T.out`, including all four exit functions.
Compose multiple animators by merging or multiplying the returned transform properties explicitly.

## FX: compositing, lighting, gradients and textures

`drawFn(c)` receives a reusable transparent output-resolution context. Its transform matches the
caller at capture time. Captured results composite in world-screen coordinates, preserving the
caller's clip and alpha. Spatial effect offsets and filter radii are screen-world units.
Do not retain callback contexts. Each capture is cleared, including nested effects.
Full-screen buffers can clip effects extending beyond the film edge.
Gradients and direct textures use the caller's current transform.

| Signature | Parameters and purpose | Tiny example |
|---|---|---|
| `FX.layer(c,drawFn,{alpha=1,blend='source-over',filter='none'})` | Capture and composite; blend is any Canvas composite mode. `filter` is raw CSS with output-pixel lengths. | `FX.layer(c,draw,{blend:'screen',alpha:.5})` |
| `FX.glow(c,drawFn,{blur=24,strength=1,color,passes=2})` | Add blurred emission plus original; optional color tints emission. Pass energy is normalized. | `FX.glow(c,draw,{color:'#7ce8df'})` |
| `FX.bloom(c,drawFn,{blur=30,strength=.8})` | Soft additive bloom plus original. | `FX.bloom(c,draw,{blur:40})` |
| `FX.shadow(c,drawFn,{blur=20,x=10,y=10,color='#0009'})` | Tinted alpha shadow below source. | `FX.shadow(c,draw,{y:18})` |
| `FX.longShadow(c,drawFn,{angle=45,length=200,color='#0008'})` | Stack tinted alpha at approximately 3-unit intervals; angle in degrees. | `FX.longShadow(c,draw,{angle:60,length:120})` |
| `FX.motionBlur(c,drawAt,t,{shutter=.5,samples=6,fps=MF.FPS})` | Average time samples in a centred exposure; callback `(c,tt)`. Clamp time in callback if needed. | `FX.motionBlur(c,(g,tt)=>P.fill(g,P.circle(tt*500,500,40)),t)` |
| `FX.blur(c,drawFn,px=12)` | Gaussian blur radius in world units. | `FX.blur(c,draw,18)` |
| `FX.chroma(c,drawFn,{amount=6,angle=0})` | Extract and add RGB channels at directional offsets. | `FX.chroma(c,draw,{amount:10})` |
| `FX.glitch(c,drawFn,t,{amount=.5,slices=14,seed=1,rgb=8,fps=12})` | Seeded horizontal slice displacement and RGB split, quantized to fps. | `FX.glitch(c,draw,t,{seed:4})` |
| `FX.pixelate(c,drawFn,cell=10)` | Downsample and nearest-neighbour upscale; cell in world units. | `FX.pixelate(c,draw,16)` |
| `FX.halftone(c,drawFn,{cell=10,angle=.4,color='#111',bg='#fff'})` | Luma-controlled dots on a rotated lattice; set bg null for transparency. | `FX.halftone(c,draw,{cell:12,color:'#7ce8df',bg:null})` |
| `FX.scanlines(c,{spacing=4,alpha=.12})` | Alternating black horizontal bands. | `FX.scanlines(c,{spacing:6})` |
| `FX.grain(c,t,{amount=.07,size=1.2,fps=24,mono=true})` | Eight seeded noise tiles cycle in soft-light blend; size is world units per tile pixel. | `FX.grain(c,t,{amount:.1})` |
| `FX.vignette(c,{strength=.45,radius=.72,color='#000'})` | Radial edge darkening; radius is relative to frame diagonal. | `FX.vignette(c,{strength:.3})` |
| `FX.matte(c,drawContent,drawMatte,{mode='alpha'})` | Alpha or alphaInverted masking. | `FX.matte(c,draw,g=>P.fill(g,P.circle(960,540,200)))` |
| `FX.lightSweep(c,drawFn,t,t0,{dur=.8,angle=-.5,width=.18,color='#fff',strength=.9})` | Moving shine clipped to source alpha; width is fraction of frame width. | `FX.lightSweep(c,draw,t,1,{dur:1})` |
| `FX.lensFlare(c,x,y,{size=180,strength=.8,color='#b5e9ff',streak=true})` | Radial flare, streak and lens ghosts. | `FX.lensFlare(c,900,300,{size:100})` |
| `FX.linear(c,x0,y0,x1,y1,stops)` | Canvas linear gradient; stops `[[position,CSSColor],...]`. | `FX.linear(c,0,0,100,0,[[0,'#000'],[1,'#fff']])` |
| `FX.radial(c,x,y,r0,r1,stops)` | Concentric radial gradient. | `FX.radial(c,960,540,0,400,[[0,'#acf'],[1,'#0000']])` |
| `FX.conic(c,x,y,angle,stops)` | Conic Canvas gradient. | `FX.conic(c,960,540,0,[[0,'#f00'],[1,'#00f']])` |
| `FX.mesh(c,x,y,w,h,points,{res=48,blur=0})` | Low-res Gaussian color-field blend and smooth upscale. Points `{x,y,color,r}` use world coordinates; default r is .65×max(w,h). Colors are hex. | `FX.mesh(c,0,0,W,H,[{x:200,y:400,color:'#527aff'},{x:1500,y:800,color:'#db659f'}])` |
| `FX.noiseTexture(w,h,{scale=1,seed=1,contrast=.4,color='#fff'})` | Cached output-resolution opaque value-noise canvas; scale controls feature size. | `drawLayer(c,FX.noiseTexture(W,H,{seed:7,scale:3}))` |
| `FX.paper(w,h,{tone='#f3ecdf',fiber=.5,seed=1})` | Cached output-resolution paper tone, noise and fibres. | `drawLayer(c,FX.paper(W,H,{fiber:.7}))` |

Use positive cell, spacing, sample counts and texture scale values.
Blur and additive effects are best used selectively. Noise textures are generated once per cache key;
animated mesh fields use small working buffers. The bounded texture cache holds up to 40 entries.

## CAM: camera, parallax and meshes

World x points right, y down, z into the screen. Mesh geometry is centred around the origin.
A camera at `(0,0,-1000)` looking forward maps `(0,0,0)` to the film centre.
Projection uses vertical field of view. Meshes are `{vertices:[[x,y,z],...],faces:[[index,...],...],color?}`.
Faces have outward winding. This rasterizer uses painter sorting and drops faces intersecting the near plane.
It has no z-buffer; intersecting polygons can have ordering artifacts.

| Signature | Parameters and purpose | Tiny example |
|---|---|---|
| `CAM.create({x=0,y=0,z=-1000,rx=0,ry=0,rz=0,fov=50,target})` | Camera with Euler rotation or look-at target `[x,y,z]` / `{x,y,z}`. Target overrides rx/ry; rz remains roll. | `CAM.create({target:[0,0,0],x:400})` |
| `cam.project(x,y,z)` | Project to `{x,y,s,z,visible}`; returned z is camera-space depth, visible means z>1. | `cam.project(100,0,50)` |
| `cam.view(x,y,z)` | Return camera-space `[x,y,z]` for geometry tools. | `cam.view(100,0,50)` |
| `CAM.parallax(c,layers,cam,{focus=1000,aperture=0})` | Sort cards `{z,draw(c)}` back-to-front; callback origin is card centre. DOF blur is distance from camera-space focus × aperture × .01. | `CAM.parallax(c,[{z:0,draw:g=>P.fill(g,P.circle(0,0,80))}],cam)` |
| `CAM.shake(t,{amp=12,freq=14,seed=1,t0=0,decay=0})` | Seeded `{x,y,rot}` shake, zero before t0, exponential decay thereafter. | `CAM.shake(t,{t0:2,decay:5})` |
| `CAM.orbit(t,{radius=1000,speed=.3,height=-200,target=[0,0,0]})` | Camera options orbiting target; speed in radians/sec, height relative to target. | `CAM.create(CAM.orbit(t))` |
| `CAM.iso(x,y,z,{scale=1,ox=MF.W/2,oy=MF.H/2})` | Isometric point `[screenX,screenY]`; positive z rises. | `CAM.iso(100,50,80)` |
| `CAM.isoBox(c,x,y,z,w,d,h,{top='#9fe5ff',left='#3884b2',right='#225379',stroke,iso={}})` | Three filled visible faces, with optional edge stroke and projection options. | `CAM.isoBox(c,0,0,0,80,80,160)` |
| `CAM.isoGrid(c,{n=10,size=80,color='#334',iso={}})` | n×n ground cells using shared projection options. | `CAM.isoGrid(c,{n:6})` |
| `CAM.mesh.box(w=200,h=w,d=w)` | Six outward quad faces. | `CAM.mesh.box(200,150,100)` |
| `CAM.mesh.icosphere(r=200,sub=1)` | Radius-normalized icosahedral subdivision; sub clamped 0..4. | `CAM.mesh.icosphere(180,2)` |
| `CAM.mesh.torus(R=200,r=65,seg=24,side=12)` | Torus major/minor radius and angular samples. | `CAM.mesh.torus(200,60,32,16)` |
| `CAM.mesh.cylinder(r=120,h=240,seg=32)` | Closed capped cylinder aligned to y. | `CAM.mesh.cylinder(80,250,24)` |
| `CAM.mesh.plane(w=600,d=600,nx=8,nz=8)` | Ground plane quads facing upward (-y). | `CAM.mesh.plane(900,900,12,12)` |
| `CAM.mesh.transform(m,{x=0,y=0,z=0,rx=0,ry=0,rz=0,s=1})` | New mesh: uniform scale, Euler XYZ rotation, translation. | `CAM.mesh.transform(m,{ry:t,x:200})` |
| `CAM.render(c,meshes,cam,{light=[.4,-.8,-.5],ambient=.35,style='flat',colors=['#79dfff','#ad84ff','#ffb866'],stroke,strokeWidth=1})` | Cull back faces, shade and paint depth-sorted polygons. style flat/toon/wire/lowpoly. Mesh color overrides palette. light points toward source. | `CAM.render(c,[m],cam,{style:'toon'})` |
| `CAM.extrude(c,drawFn,{depth=24,angle=.8,dark='#000',steps=Math.ceil(depth)})` | Stacked tinted alpha copies plus front. Callback draws in absolute world coordinates. | `CAM.extrude(c,g=>T.draw(g,L),{depth:30})` |

Parallax cards are screen-facing sprites using projected centres, perspective scale and camera roll.
Use actual meshes for perspective-distorted cards. Keep mesh vertices ahead of the near plane.

## GL: fullscreen procedural shaders

Create shader programs during setup and retain them. Call render with complete frame inputs.
Uniform values reset to construction defaults on each render; omitted values never reuse a preceding frame.
Programs use `preserveDrawingBuffer:true`. Draw their canvases with explicit world dimensions.

| Signature | Parameters and purpose | Tiny example |
|---|---|---|
| `GL.create(w=MF.W,h=MF.H)` | `{gl,canvas}` at w×MF.S by h×MF.S; WebGL2 with WebGL1 fallback. Throws if unavailable. | `GL.create(960,540)` |
| `GL.shader(fragSrc,{w=MF.W,h=MF.H,uniforms={},scale=1})` | Compile a fullscreen triangle program; returns `{canvas,render,dispose}`. Scale is an extra resolution multiplier. | `GL.shader(GL.frag('gl_FragColor=vec4(uv,0,1);'),{scale:.5})` |
| `program.render(uniformValues={})` | Set defaults plus frame values, clear and draw; returns canvas. Supports float, 2/3/4-element arrays/typed arrays, and hex colors as vec3. | `pg.render({u_time:t,tint:'#7ce8df'})` |
| `program.dispose()` | Release program/buffer and context when no longer needed; render after disposal throws. | `pg.dispose()` |
| `GL.frag(body,chunks=[])` | GLSL100 fragment template with main-local `uv` (0..1) and centred aspect-correct `p`. Dependencies deduplicated; fbm automatically includes noise. | `GL.frag('gl_FragColor=vec4(vec3(fbm(p)),1);',['fbm'])` |

Built-ins: `uniform float u_time` defaults to 0; `uniform vec2 u_res` is actual buffer size;
`uniform float u_frame` defaults to floor(u_time×MF.FPS), or supply it explicitly.
`varying vec2 v_uv` runs bottom-to-top, matching GLSL conventions.
Extra uniforms must be declared in the source or supplied in construction `uniforms` for inferred declarations.
Provide construction defaults for every custom uniform. Samplers, matrices, ints and uniform arrays are unsupported.
GLSL100 `varying`, `texture2D` and `gl_FragColor` are translated for WebGL2.
Compilation and link failures throw with diagnostics. No fallback picture hides shader errors.

### GLSL chunks

`GL.chunks` is a read-only convention; each property is a source string.

| Chunk | GLSL signatures / purpose | Tiny expression |
|---|---|---|
| `noise` | `snoise(vec2)` and `snoise(vec3)`; original gradient simplex noise. Internal functions prefixed mf. | `snoise(vec3(p,u_time))` |
| `fbm` | `fbm(vec2)` and `fbm(vec3)`; four weighted noise octaves. Depends on noise. | `fbm(p*3.0)` |
| `hsv2rgb` | `vec3 hsv2rgb(vec3 hsv)`; hue/saturation/value in 0..1. | `hsv2rgb(vec3(.5,.8,1))` |
| `palette` | `vec3 palette(float t,vec3 a,vec3 b,vec3 c,vec3 d)`; cosine color palette. | `palette(u_time,vec3(.5),vec3(.5),vec3(1),vec3(0,.2,.4))` |
| `sdf` | `sdCircle(vec2 p,float r)`, `sdBox(vec2 p,vec2 halfSize)`, `sdRoundBox(vec2 p,vec2 halfSize,float r)`, `sdSphere(vec3 p,float r)`, `sdTorus(vec3 p,vec2 majorMinor)`, `smoothUnion(float a,float b,float k)`; signed distances and smooth union. | `sdRoundBox(p,vec2(.3,.2),.05)` |
| `aces` | `vec3 aces(vec3 color)`; filmic tone-map approximation. | `aces(col*2.0)` |
| `grain` | `float grain(vec2 p,float frame)`; deterministic signed pixel noise. | `grain(gl_FragCoord.xy,u_frame)*.03` |
| `vignette` | `float vignette(vec2 uv,float strength)`; edge attenuation. | `col*vignette(uv,.3)` |

### Presets

Each function returns a program. All accept shader options `w,h,scale,uniforms` in addition to the listed options.
Each render uses `u_time`; initialize once, e.g. `pg=GL.presets.aurora({scale:.5})`.
Then `pg.render({u_time:t}); c.drawImage(pg.canvas,0,0,MF.W,MF.H)`.

| Signature | Purpose | Tiny example |
|---|---|---|
| `GL.presets.meshGradient({colors=['#0c143b','#583fc8','#fb7a8e'],...o})` | Smooth animated three-color field; custom uniforms c0,c1,c2. | `GL.presets.meshGradient({scale:.5})` |
| `GL.presets.synthwave({sun='#ff718a',grid='#813bfa',sky='#080c24',...o})` | Striped sun and moving perspective grid. | `GL.presets.synthwave({sun:'#ffaa77'})` |
| `GL.presets.liquidChrome(o={})` | Cheap analytic metallic bands. | `GL.presets.liquidChrome({scale:.5})` |
| `GL.presets.plasma(o={})` | Interfering sine fields with cosine palette. | `GL.presets.plasma()` |
| `GL.presets.aurora(o={})` | Noise-deformed luminous ribbon. | `GL.presets.aurora({scale:.5})` |
| `GL.presets.metaballs({count=6,...o})` | Smooth animated scalar field; count clamped 1..16. | `GL.presets.metaballs({count:8,scale:.5})` |
| `GL.presets.warp(o={})` | Radial beams moving through a tunnel. | `GL.presets.warp()` |
| `GL.presets.noiseField({colors=['#132b55','#b575fa'],...o})` | Animated 3D-noise field; custom uniforms c0,c1. | `GL.presets.noiseField({colors:['#082034','#b7ffee']})` |

Pixel-identical determinism is expected within the same browser/GPU/font environment.
Cross-browser or cross-GPU shader and text rasterization may differ.
Software-renderer performance is unverified until the browser render checks run.

## Runtime and embedded fonts (existing modules)

| Signature / property | Purpose and parameters | Tiny example |
|---|---|---|
| `film(cfg)` | Mount a film. cfg: title, size=[1920,1080], fps=30, dur=5, bg, fonts, setup(), draw(c,t,f), score(A), audio, holds. bg null is transparent. holds are intentional still intervals in seconds. | `film({dur:2,draw(c,t){P.ring(c,960,540,100)}})` |
| `mkCanvas(w,h)` | Raw pixel dimensions, minimum 1; returns canvas. | `mkCanvas(128,128)` |
| `layer(drawFn,w=MF.W,h=MF.H)` | Output-resolution offscreen canvas; callback `(c,canvas)` in world units. | `layer(c=>P.fill(c,P.circle(100,100,50)))` |
| `drawLayer(c,L,x=0,y=0,w=L.width/MF.S,h=L.height/MF.S)` | Composite offscreen canvas in world units. | `drawLayer(c,L)` |
| `wavB64(audioBuffer)` | Convert audio buffer to stereo 16-bit PCM WAV base64. | `wavB64(buffer)` |
| `MF` | W,H,FPS,DUR,N,S,OUT_W,OUT_H,cv,ctx,film configuration; initialized by film. | `MF.S` |
| `MF_FONTS` | Embedded OFL font records `{family,weight,style,unicodeRange,subset,url}`. URLs are inline data. | `MF_FONTS.map(f=>f.family)` |

Available families: Heebo, Rubik, Secular One, Suez One, Amatic SC (Hebrew and Latin),
Inter, Anton, Oswald, Space Grotesk, Playfair Display, JetBrains Mono, Press Start 2P, Bebas Neue.
Font licenses are in `../fonts/OFL.md`.

Render hooks become available once `window.__ready===true`; initialization errors set `window.__error`.
`__meta` exposes dimensions, fps, duration, frame count and holds.
`__frame(i,type='image/png',q=.95)` returns a frame data URL;
`__grid(n=24,cw=320)` and `__strip(a,n=12,cw=320)` return JPEG sheets;
`__stats(i)` returns luma/alpha/signature; `__statsRange(a,b)` returns packed signatures;
`await __wav()` returns WAV base64 or null. Example: `window.__frame(37)`.

## Motion utilities (existing motion.js)

All easing inputs are normalized 0..1. Time-dependent helpers use seconds.
`ease` accepts a function, an `E` name, or `[x1,y1,x2,y2]` cubic-bezier control points.

| Signature | Purpose / parameters | Tiny example |
|---|---|---|
| `clamp(x,a=0,b=1)` | Clamp number to bounds. | `clamp(2)` |
| `lerp(a,b,t)` | Linear interpolation, allowing extrapolation. | `lerp(0,100,.4)` |
| `invLerp(a,b,x)` | Normalize x between endpoints; equal endpoints return 0. | `invLerp(0,100,40)` |
| `map(x,a,b,c,d,doClamp=true)` | Remap input interval to output interval. | `map(t,0,2,100,900)` |
| `fract(x)` | Fractional component. | `fract(1.2)` |
| `smoothstep(a,b,x)` | Clamped cubic smooth transition. | `smoothstep(0,1,t)` |
| `deg(d)` | Degrees to radians. | `deg(90)` |
| `dist(ax,ay,bx,by)` | Euclidean distance. | `dist(0,0,3,4)` |
| `rng(seed=1)` | Seeded stream generator; instantiate afresh for each deterministic draw. | `const r=rng(7); r()` |
| `hash(...numbers)` | Stateless deterministic value in [0,1). | `hash(3,8,12)` |
| `pick(arr,r)` | Pick using normalized random value. | `pick(['a','b'],hash(1))` |
| `noise1(x,seed=0)` | Smooth value noise, approximately -1..1. | `noise1(t,7)` |
| `noise2(x,y,seed=0)` | 2D value noise. | `noise2(x/100,y/100,7)` |
| `noise3(x,y,z,seed=0)` | Layer-interpolated 3D value noise. | `noise3(x,y,t,7)` |
| `fbm(x,y=0,seed=0,oct=4,lac=2,gain=.5)` | Normalized layered noise. | `fbm(t,.5,7)` |
| `wiggle(t,freq=2,amp=10,seed=1,oct=2)` | Smooth scalar displacement. | `wiggle(t,3,20)` |
| `wiggle2(t,freq=2,amp=10,seed=1)` | Two decorrelated displacements. | `wiggle2(t)` |
| `cubicBezier(x1,y1,x2,y2)` | Easing function solving bezier x for progress. | `cubicBezier(.16,1,.3,1)(.5)` |
| `prog(t,a,b,ease=E.linear)` | Clamped eased progress. | `prog(t,1,2,E.snappy)` |
| `tween(t,a,b,from,to,ease=E.easy)` | Interpolate numbers, colors, arrays or objects. | `tween(t,0,1,0,100)` |
| `hex2rgb(hex)` | `[r,g,b,a]` from 3/4/6/8-digit hex. | `hex2rgb('#ace')` |
| `rgb2hex(r,g,b)` | Clamp and encode channels to hex. | `rgb2hex(20,80,160)` |
| `rgba(hex,a=1)` | CSS rgba; multiplies existing alpha. | `rgba('#ace',.5)` |
| `mixColor(a,b,t)` | RGB color interpolation. | `mixColor('#000','#fff',.5)` |
| `hsl(h,s,l,a=1)` | CSS hsla; saturation/lightness are percentages. | `hsl(210,80,60)` |
| `palette(colors,t)` | Interpolate at least two colors across 0..1. | `palette(['#000','#f00','#fff'],.6)` |
| `mix(a,b,t)` | Deep interpolation for numbers, hex, arrays, objects. | `mix({x:0},{x:20},.5)` |
| `kf(t,keys)` | Keys `[time,value,ease?,mode?]`; mode 'hold' delays next value until key time. | `kf(t,[[0,0],[1,100,E.outBack]])` |
| `kfs(t,tracks)` | Evaluate an object of keyframe arrays. | `kfs(t,{x:[[0,0],[1,100]]})` |
| `spring(t,{from=0,to=1,k=170,c=26,m=1,v0=0})` | Analytic damped spring; stiffness, damping, mass, initial velocity. | `spring(t,{k:180,c:12})` |
| `springAt(t,start,from,to,preset=SPRING.wobbly)` | Delayed spring; preset object or preset name. | `springAt(t,1,0,1,'pop')` |
| `bounceDrop(t,start,h=400,g=3000,restitution=.45)` | Ball-drop vertical displacement with diminishing bounces. | `bounceDrop(t,0,200)` |
| `step(t,fps=12)` | Quantized time. | `step(t,8)` |
| `stagger(i,n,each=.05,from='start',seed=7)` | Delay by start/end/center/edges/random order. | `stagger(i,20,.03,'center')` |
| `tempo(bpm=120,offset=0,beatsPerBar=4)` | Beat grid object described below. | `tempo(100).beat(4)` |
| `scenes(list)` | Named ranges `[[name,start,end],...]`; returns timeline object below. | `scenes([['intro',0,2],['main',2,8]])` |
| `loop(t,period)` | Positive modulo time. | `loop(t,2)` |
| `pingpong(t,period)` | Rise/fall triangle ramp between 0 and period. | `pingpong(t,1)` |
| `polar(cx,cy,r,a)` | Point on a circle. | `polar(960,540,200,t)` |
| `rot2(x,y,a)` | Rotated pair. | `rot2(100,0,t)` |
| `arcPath(ax,ay,bx,by,h,p)` | Parabolic jump point; h is apex rise. | `arcPath(0,0,400,0,100,.5)` |

`TAU = 2*Math.PI`.
`E` includes `linear`, and `in`, `out`, `inOut` variants of Sine, Quad, Cubic, Quart, Quint, Expo, Circ, Back.
Elastic has `E.inElastic(p,amp=1,per=.3)` and `E.outElastic(p,amp=1,per=.3)`;
Bounce has `E.inBounce(p)` and `E.outBounce(p)`.
Back variants accept optional overshoot `s` (1.70158; inOut uses 1.70158×1.525).
`E.bezier(x1,y1,x2,y2)` aliases `cubicBezier`; `E.steps(n)` returns a quantized easing.
Design curves: `E.easy`, `E.smooth`, `E.snappy`, `E.anticipate`, `E.overshoot`, `E.whip`, `E.drop`.
Example: `E.outCubic(.4)` or `E.steps(6)(.4)`.
`SPRING` presets: gentle, wobbly, stiff, snappy, slow, pop. Example: `spring(t,SPRING.pop)`.

Tempo object: `beat(n)` seconds of beat n; `bar(n)` seconds of bar n;
`at(t)` → `{beat,phase}`; `pulse(t,w=.18,every=1)` beat-decay amplitude;
`snap(t)` nearest beat. Data fields: bpm, spb, offset. Example: `tempo(120).pulse(t)`.
Scenes object: `at(t)` → `{name,i,t,p,dur,a,b}`; `get(name)` range record;
`local(t,name)` → `{t,p,on}`; `list` contains `{name,a,b,i}` records.
Example: `S.local(t,'intro').p`.

## Audio synth kit (existing audio.js)

`audioKit(ac,t0,dest,{reverb=.22,music=.6,sfx=.85,revSec=2.4,delay=0,dur=60,from=0,seed=11,bpm=120})`
creates `A`. Runtime calls this for `score(A)`; schedule the entire score from film-relative times.
`ac` is AudioContext or OfflineAudioContext, `t0` is context-time origin, dest an AudioNode.
`from` suppresses old events during live seeks. Event functions schedule sound rather than returning samples.
Notes are MIDI numbers or names such as `'F#3'`. In signatures, `t/ta/tb/d/a/rel` are seconds,
`v/gain` are amplitude, `f/lp/hp/bright/tone` are Hz, pan is -1..1, detune is cents.
`out` selects a bus; tonal/drum defaults use music, effects use sfx.

| Utility | Purpose | Tiny example |
|---|---|---|
| `midi(note)` | Name to MIDI; numeric input unchanged. | `midi('A4')` |
| `mtof(note)` | MIDI or name to frequency. | `mtof('A4')` |
| `chord(name,oct=4)` | MIDI chord tones. Qualities major, m, 7, m7, maj7, sus2, sus4, dim, aug, add9, m9, 9, 6, m6, 5. | `chord('Am7',3)` |
| `chordRoot(name,oct=2)` | MIDI root only. | `chordRoot('Am')` |
| `scale(root='C',mode='major',oct=4)` | MIDI scale tones. Modes major/minor/dorian/phrygian/lydian/mixolydian/pentatonic/minorPent/harmonicMinor. | `scale('A','minor')` |

`A.midi`, `A.mtof`, `A.chord`, `A.scale` alias those utilities.
`A.at(t)` adds the context origin; `A.tempo(bpm)` creates a beat grid.
Data/nodes: `A.ac`, `A.t0`, `A.SR`, `A.bpm`, `A.music`, `A.sfx`, `A.dry`, `A.master`, `A.reverb`, `A.delay`.
Example: `A.click(1,.2)` schedules a click one second into the film.

| Signature | Purpose | Tiny example |
|---|---|---|
| `A.osc(type,f,t,d,{out,gain=.2,a=.005,rel,lp=0,hp=0,q=.7,detune=0,pan=0,to=0,glide=.08,vib=0,vibRate=5.5,wave=null})` | Filtered envelope oscillator; type sine/triangle/square/sawtooth; returns oscillator or null. to is glide destination Hz; wave is PeriodicWave. | `A.osc('sine',440,0,.3)` |
| `A.noise(t,d,{out,gain=.1,color='white',type='lowpass',f=2000,q=.8,a=.004,rel,to=0,pan=0})` | White/pink/brown filtered noise; returns filter or null. | `A.noise(1,.2,{color:'pink'})` |
| `A.kick(t,v=.9,{tone=52,punch=150,decay=.32,click=.25,out})` | Synth kick. | `A.kick(0)` |
| `A.snare(t,v=.6,{tone=190,snap=1,out,tail=.18})` | Tonal/noise snare. | `A.snare(.5)` |
| `A.clap(t,v=.5,{out})` | Layered noise clap. | `A.clap(1.5)` |
| `A.hat(t,v=.18,open=false,{out,pan=.15})` | Closed/open hi-hat. | `A.hat(.25,.12,true)` |
| `A.rim(t,v=.3)` | Rim hit. | `A.rim(1)` |
| `A.tom(t,note='A2',v=.6)` | Pitched tom. | `A.tom(1,'D2')` |
| `A.shaker(t,v=.1)` | Shaker noise. | `A.shaker(.25)` |
| `A.taiko(t,v=1)` | Large drum. | `A.taiko(2,.5)` |
| `A.crash(t,v=.3)` | Cymbal noise decay. | `A.crash(2)` |
| `A.bass(t,n,d=.4,v=.5,{type='sine',lp=900,out,glideFrom=0})` | Filtered bass note. | `A.bass(0,'A1')` |
| `A.sub(t,n,d=.8,v=.6)` | Sine sub bass. | `A.sub(0,'A1',1)` |
| `A.saw(t,n,d,v=.2,{lp=2400,detune=12,out,pan=0,a=.01,rel=.15})` | Stereo detuned saws. | `A.saw(0,'A3',.5)` |
| `A.pluck(t,n,v=.3,{bright=3200,out,pan=0,d=.5})` | Plucked voice. | `A.pluck(0,'E5')` |
| `A.keys(t,notes,d=.8,v=.25,{lp=2600,out})` | Electric keys, note or note array. | `A.keys(0,chord('Am'))` |
| `A.piano(t,n,d=1.4,v=.3,{out,pan=0})` | Harmonic piano-like decay. | `A.piano(0,'C5')` |
| `A.pad(t,d,notes,v=.12,{type='sawtooth',lp=1800,a=.6,rel=.8,out,detune=9})` | Detuned chord pad. | `A.pad(0,4,chord('Am'))` |
| `A.strings(t,d,notes,v=.14,{lp=2200,out})` | Vibrato saw-string ensemble. | `A.strings(0,4,chord('Am',3))` |
| `A.lead(t,n,d=.3,v=.22,{type='sawtooth',lp=3200,glideFrom=0,vib=.005,out,pan=0})` | Lead voice with optional glide. | `A.lead(1,'E5')` |
| `A.bell(t,n,v=.2,d=1.8,{out,pan=0})` | Inharmonic bell partials. | `A.bell(0,'C6')` |
| `A.glock(t,n,v=.2)` | Short bell; numeric MIDI transposed one octave. | `A.glock(0,72)` |
| `A.marimba(t,n,v=.3)` | Short mallet voice. | `A.marimba(0,'A4')` |
| `A.pulse(t,n,d=.15,v=.2,duty=.25,{out,to=0})` | Duty-cycle pulse wave; to is destination note. | `A.pulse(0,'C5')` |
| `A.tri(t,n,d=.2,v=.3)` | Triangle note. | `A.tri(0,'C4')` |
| `A.arp(ta,tb,notes,stepSec=.125,inst,pattern='up')` | Scheduled note sequence; inst(t,n,index), default pluck; up/down/updown. | `A.arp(0,4,chord('Am'))` |
| `A.whoosh(t,d=.5,v=.35,{dir='up',pan=true})` | Filtered motion sweep, up/down. | `A.whoosh(1,.4)` |
| `A.swish(t,v=.3)` | Short whoosh. | `A.swish(1)` |
| `A.riser(t,d=2,v=.35)` | Noise/pitch rise. | `A.riser(0,2)` |
| `A.downer(t,d=1.2,v=.35)` | Falling sweep. | `A.downer(2)` |
| `A.impact(t,v=.9,{duck=true})` | Low impact with noisy tail and music duck. | `A.impact(3,.5)` |
| `A.boom(t,v=.8)` | Long sub impact. | `A.boom(3)` |
| `A.braam(t,d=2.2,v=.6,n='A1')` | Detuned low cinematic chord. | `A.braam(0,2,.3)` |
| `A.hit(t,v=.6)` | Short impact. | `A.hit(1)` |
| `A.click(t,v=.3,f=2400)` | UI click. | `A.click(1)` |
| `A.tick(t,v=.2)` | High sine tick. | `A.tick(1)` |
| `A.pop(t,v=.3,f=520)` | Rising pitch pop. | `A.pop(1)` |
| `A.blip(t,n='C6',v=.25)` | Short square blip. | `A.blip(1)` |
| `A.ui(t,kind='confirm',v=.3)` | confirm/notify/error/toggle/send/like note motif. | `A.ui(1,'confirm')` |
| `A.typewriter(t,count=10,rate=.07,v=.25,seed=3)` | Seeded key taps. | `A.typewriter(1,12)` |
| `A.keyboard(t,count=8,rate=.09,v=.2)` | Softer typing. | `A.keyboard(1)` |
| `A.glitch(t,d=.3,v=.3,seed=5)` | Seeded short electronic bursts. | `A.glitch(2)` |
| `A.sparkle(t,v=.25,n=7,base=84,stepSec=.045)` | Rising bell sequence. | `A.sparkle(2)` |
| `A.chime(t,v=.3,n='E6')` | Two-note chime. | `A.chime(2)` |
| `A.shimmer(t,d=1.5,v=.15)` | Stereo high bells. | `A.shimmer(2)` |
| `A.boing(t,f0=200,f1=700,d=.35,v=.3)` | Vibrating pitch bend. | `A.boing(1)` |
| `A.slide(t,f0,f1,d=.3,v=.2,type='sine')` | Pitch glide between Hz endpoints. | `A.slide(1,200,800)` |
| `A.splat(t,v=.5)` | Low noise/pitch splat. | `A.splat(1)` |
| `A.thud(t,v=.6)` | Low percussive thud. | `A.thud(1)` |
| `A.tapeStop(t,d=.6,v=.4)` | Descending pitch stop gesture. | `A.tapeStop(3)` |
| `A.heartbeat(t,v=.6)` | Paired low pulses. | `A.heartbeat(1)` |
| `A.shutter(t,v=.4)` | Two-part camera click. | `A.shutter(1)` |
| `A.count(ta,tb,v=.15,rate=.05)` | Repeated ticks. | `A.count(1,2)` |
| `A.scratch(t,v=.4)` | Bidirectional filtered scratch. | `A.scratch(1)` |
| `A.vinyl(ta,tb,v=.06)` | Low noise and seeded crackles. | `A.vinyl(0,8)` |
| `A.room(ta,tb,v=.03)` | Brown-noise room bed. | `A.room(0,8)` |
| `A.wind(ta,tb,v=.08)` | Slowly varying noise bed. | `A.wind(0,8)` |
| `A.drone(ta,tb,n='A1',v=.12)` | Low pad drone. | `A.drone(0,8)` |
| `A.duck(t,depth=.3,a=.01,rel=.4)` | Music gain dip; depth is remaining gain fraction. | `A.duck(2,.2)` |
| `A.pump(depth=.45)` | Enable kick-triggered music ducking; call before groove. | `A.pump(.4)` |
| `A.silence(ta,tb,fade=.05)` | Music-bus gap with edge fades. | `A.silence(2,3)` |
| `A.fadeOut(ta,tb)` | Master fade to silence. | `A.fadeOut(7,8)` |
| `A.finish()` | End-of-film master fade; runtime calls automatically. | `A.finish()` |
| `A.groove(style,ta,tb,{bpm,chords='Am F C G',barsPerChord=1,energy=.8})` | Arrange synth music; chords string or array. | `A.groove('synthwave',0,12,{bpm:120})` |

Groove styles: uplift, lofi, synthwave, trailer, chiptune, minimal, house, playful, ambient, cinematic, hiphop.
The renderer normalizes the final score to -14 LUFS using the existing audio pipeline.

## Verification

From `studio/`:

```sh
node dev/engine-check.mjs
node render.mjs gallery/00_engine-tour.html --grid 24
node render.mjs gallery/00_engine-tour.html --qa
node dev/determinism.mjs
node render.mjs gallery/00_engine-tour.html --width 960
node render.mjs gallery/00_engine-tour.html --grid 24 --width 640
```

Set `CHROME` to a compatible Chrome binary if needed. The determinism script defaults to width 960;
`WIDTH=1920 node dev/determinism.mjs` checks full resolution.
It compares PNG bytes after sequential rendering of every frame through 359, fresh-page cold seeks,
and reverse seeks. Sampled frames are 0,37,180,359 plus 285,320,340 to cover 3D and all tour shaders.
`dev/engine-check.mjs` verifies numerical paths, layout, camera and topology using a measurement stub;
it does not verify browser font metrics, pixels, shader compilation or audio.

The tour lasts 12 seconds: path signal, morph, repeat/icons, Hebrew and English, counter/light/velocity,
isometric construction, toon orbit, then synthwave/chrome/metaball shader panels. Sound uses the built-in synth kit.

## License

The new graphics modules, tour, documentation and development checks are original code distributed
under the MIT License:

Copyright (c) 2026 Ariel Aizenshtat · PixMind Studio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
