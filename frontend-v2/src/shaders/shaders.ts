export const vertexShader = `
  uniform float uTime;
  uniform float uAmplitude;
  uniform float uState;
  uniform float uScale;
  uniform float uSplit;

  attribute float aSize;
  attribute vec3 aRandom;

  varying vec3 vPos;
  varying float vAlpha;
  varying float vCore;

  vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
  vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
  float snoise(vec3 v){
    const vec2  C = vec2(1.0/6.0, 1.0/3.0);
    const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + 2.0 * C.xxx;
    vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
               i.z + vec4(0.0, i1.z, i2.z, 1.0))
             + i.y + vec4(0.0, i1.y, i2.y, 1.0))
             + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 1.0/7.0;
    vec3  ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
    vec3 p0 = vec3(a0.xy,h.x);
    vec3 p1 = vec3(a0.zw,h.y);
    vec3 p2 = vec3(a1.xy,h.z);
    vec3 p3 = vec3(a1.zw,h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
  }

  void main() {
    vec3 pos = position;
    float radius = max(0.01, length(pos.xz));

    // Differential Keplerian rotation speed faster near core
    float spinRate = (0.28 + uAmplitude * 0.4 + (uState == 2.0 ? 0.35 : 0.0)) / (0.65 + radius * 0.45);
    float angle = uTime * spinRate;
    float c = cos(angle);
    float s = sin(angle);
    pos.xz = vec2(pos.x * c - pos.z * s, pos.x * s + pos.z * c);

    // Organic breathing & wave turbulence
    float noiseAmp = 0.14 + uAmplitude * 0.55;
    float displacement = snoise(vec3(pos.x * 0.8 + uTime * 0.25, pos.y * 0.8, pos.z * 0.8)) * noiseAmp;
    float wave = sin(radius * 3.0 - uTime * (2.5 + uAmplitude * 4.0)) * (0.04 + uAmplitude * 0.18);

    vec3 radialDir = normalize(pos + vec3(0.0001));
    vec3 finalPos = pos + radialDir * (displacement + wave);

    // Split pulse when deep researching
    finalPos.x += sign(pos.x + 0.0001) * (0.75 + uAmplitude * 0.35) * uSplit;
    finalPos *= uScale;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    float depth = max(1.5, -mvPosition.z);

    // Guaranteed visible crisp point size on HiDPI / Windows ANGLE WebGL
    gl_PointSize = clamp(aSize * (340.0 / depth) * (1.0 + uAmplitude * 0.65), 1.8, 10.5);

    vPos = finalPos;
    vAlpha = fract(aRandom.x);
    vCore = clamp(1.0 - (radius / 3.8), 0.0, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const fragmentShader = `
  uniform vec3 uColorStart;
  uniform vec3 uColorEnd;
  uniform float uAmplitude;
  uniform float uTime;

  varying vec3 vPos;
  varying float vAlpha;
  varying float vCore;

  void main() {
    float dist = distance(gl_PointCoord, vec2(0.5));
    if (dist > 0.5) {
      discard;
    }

    // Soft crisp Gaussian star glow without over-saturating center
    float glow = exp(-dist * dist * 16.0);
    float angleMix = clamp((vPos.x + 3.2) / 6.4, 0.0, 1.0);
    vec3 diskColor = mix(uColorStart, uColorEnd, angleMix);
    vec3 coreTint = vec3(0.78, 0.72, 1.0);
    vec3 finalColor = mix(diskColor, coreTint, vCore * 0.28);

    float shimmer = 0.78 + 0.22 * sin(uTime * 2.8 + vAlpha * 25.0);
    float opacity = glow * (0.36 + vAlpha * 0.34 + uAmplitude * 0.22) * shimmer;

    gl_FragColor = vec4(finalColor, clamp(opacity, 0.0, 0.65));
  }
`;
