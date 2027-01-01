// [LAYER: UI]

export type MicroAppStarterKey =
  | "html_js"
  | "three_webgl"
  | "webgpu"
  | "wasm_html"
  | "c_raylib"
  | "java"
  | "node"
  | "python";

export const MICROAPP_STARTER_TEMPLATES: Record<
  MicroAppStarterKey,
  {
    label: string;
    entryPath: string;
    entryCode: string;
    companionPath: string;
    companionCode: string;
  }
> = {
  html_js: {
    label: "HTML/JS",
    entryPath: "index.html",
    entryCode:
      '<!doctype html><html><body style="font-family:sans-serif;padding:12px"><h3>HTML/JS Canvas Sandbox</h3><canvas id="c" width="280" height="120" style="border:1px solid #334155"></canvas><script src="./app.js"></script></body></html>',
    companionPath: "app.js",
    companionCode:
      'const ctx=document.getElementById("c").getContext("2d");ctx.fillStyle="#2563eb";ctx.fillRect(20,20,90,60);console.log("HTML/JS micro-app rendered!");',
  },
  three_webgl: {
    label: "Three.js / WebGL",
    entryPath: "index.html",
    entryCode:
      '<!doctype html><html><body style="margin:0;background:#090d16"><canvas id="cv" width="400" height="240"></canvas><script type="module" src="./scene.js"></script></body></html>',
    companionPath: "scene.js",
    companionCode:
      'import * as THREE from "three";\nconst scene=new THREE.Scene();\nconst cam=new THREE.PerspectiveCamera(60,400/240,0.1,100);\nconst ren=new THREE.WebGLRenderer({canvas:document.getElementById("cv")});\nconst mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0x38bdf8}));\nscene.add(mesh);\nfunction tick(){mesh.rotation.y+=0.04;ren.render(scene,cam);requestAnimationFrame(tick);}\ntick();\nconsole.log("Three.js WebGL2 sandbox rendering caps=",window.__GALX_GRAPHICS_CAPS__);',
  },
  webgpu: {
    label: "WebGPU Shader",
    entryPath: "index.html",
    entryCode:
      '<!doctype html><html><body style="margin:0;background:#0b1020;color:#e2e8f0;font-family:sans-serif;padding:10px"><canvas id="gpu" width="380" height="200"></canvas><script type="module" src="./gpu.js"></script></body></html>',
    companionPath: "shader.wgsl",
    companionCode:
      "@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {\n  var p = array<vec2f,3>(vec2f(0.0,0.6), vec2f(-0.6,-0.6), vec2f(0.6,-0.6));\n  return vec4f(p[i], 0.0, 1.0);\n}\n@fragment fn fs() -> @location(0) vec4f { return vec4f(0.22, 0.74, 0.97, 1.0); }",
  },
  wasm_html: {
    label: "WASM Sandbox",
    entryPath: "index.html",
    entryCode:
      '<!doctype html><html><body style="background:#090d16;color:#e2e8f0;font-family:monospace;padding:12px"><h3>WebAssembly Sandbox</h3><pre id="out"></pre><script>(async()=>{const bytes=new Uint8Array([0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11]);const {instance}=await WebAssembly.instantiate(bytes,{});const sum=instance.exports.add(19,23);document.getElementById("out").textContent="wasm.add(19,23) = "+sum;console.log("WASM add(19,23) ->",sum);})();</script></body></html>',
    companionPath: "main.wat",
    companionCode: '(module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add))',
  },
  c_raylib: {
    label: "C + Raylib",
    entryPath: "Makefile",
    entryCode: "app: main.c\n\t$(CC) -O2 main.c -o app $$(pkg-config --cflags --libs raylib)",
    companionPath: "main.c",
    companionCode:
      '#include "raylib.h"\n#include <stdio.h>\nint main(void){InitWindow(360,200,"Raylib Box");BeginDrawing();ClearBackground(RAYWHITE);DrawRectangle(30,40,90,70,BLUE);DrawCircle(220,100,28,RED);EndDrawing();printf("RAYLIB_OK\\n");return 0;}',
  },
  java: {
    label: "Java",
    entryPath: "Main.java",
    entryCode:
      'public class Main { public static void main(String[] args) { System.out.println("JAVA_OK:" + System.getenv("GALXAI_APP_ID")); } }',
    companionPath: "",
    companionCode: "",
  },
  node: {
    label: "Node",
    entryPath: "index.js",
    entryCode: 'console.log("NODE_OK:", process.env.GALXAI_APP_ID);',
    companionPath: "",
    companionCode: "",
  },
  python: {
    label: "Python",
    entryPath: "main.py",
    entryCode: 'import os; print("PY_OK:", os.environ.get("GALXAI_APP_ID"))',
    companionPath: "",
    companionCode: "",
  },
};
