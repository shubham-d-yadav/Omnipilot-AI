"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

interface ProjectedNode {
  id: string;
  label: string;
  x: number;
  y: number;
  alignLeft: boolean;
  visible: boolean;
  color: string;
}

const TOPOLOGY_NODES = [
  { id: "sup", label: "Supervisor", pos: [0, 1.25, 0], color: "#F06838" },
  { id: "sg", label: "SiteGuard", pos: [1.12, 0.38, 0.52], color: "#059669" },
  { id: "rs", label: "RouteSync", pos: [-1.05, 0.32, 0.65], color: "#2563EB" },
  { id: "elec", label: "Electrical", pos: [0.46, -0.72, 0.96], color: "#D97706" },
  { id: "zone", label: "Block C", pos: [-0.72, -0.58, -0.88], color: "#1E4B7A" },
] as const;

export function SiteTopology3D({
  criticalCount,
  activeAgents,
  totalIncidents,
}: {
  criticalCount: number;
  activeAgents: number;
  totalIncidents: number;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const criticalRef = useRef(criticalCount);
  const [labels, setLabels] = useState<ProjectedNode[]>([]);

  useEffect(() => {
    criticalRef.current = criticalCount;
  }, [criticalCount]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }

    const width = container.clientWidth || 420;
    const height = container.clientHeight || 235;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.12, 3.85);

    const root = new THREE.Group();
    scene.add(root);

    // Light-mode architectural geodesic dot shell (deep sapphire nodes on sky-pearl gradient)
    const globePts = 750;
    const gPos = new Float32Array(globePts * 3);
    const radius = 1.26;
    const phiStep = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < globePts; i++) {
      const y = 1 - (i / (globePts - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = phiStep * i;
      gPos[i * 3] = Math.cos(theta) * r * radius;
      gPos[i * 3 + 1] = y * radius;
      gPos[i * 3 + 2] = Math.sin(theta) * r * radius;
    }
    const globeGeom = new THREE.BufferGeometry();
    globeGeom.setAttribute("position", new THREE.BufferAttribute(gPos, 3));
    const globeMat = new THREE.PointsMaterial({
      color: 0x60a5fa,
      size: 0.028,
      transparent: true,
      opacity: 0.65,
    });
    root.add(new THREE.Points(globeGeom, globeMat));

    const latMat = new THREE.MeshBasicMaterial({
      color: 0x4f46e5,
      transparent: true,
      opacity: 0.25,
    });
    const eqRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.01, 0.006, 6, 80),
      latMat
    );
    eqRing.rotation.x = Math.PI / 2;
    root.add(eqRing);

    const merRing = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.01, 0.006, 6, 80),
      latMat
    );
    root.add(merRing);

    const nodeMeshes: THREE.Mesh[] = [];
    const nodeGeom = new THREE.SphereGeometry(0.06, 16, 16);
    const apexVec = new THREE.Vector3(...TOPOLOGY_NODES[0].pos);

    TOPOLOGY_NODES.forEach((n, idx) => {
      const vec = new THREE.Vector3(...n.pos);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(n.color) });
      const mesh = new THREE.Mesh(nodeGeom, mat);
      mesh.position.copy(vec);
      root.add(mesh);
      nodeMeshes.push(mesh);

      if (idx > 0) {
        const mid = vec
          .clone()
          .add(apexVec)
          .multiplyScalar(0.5)
          .normalize()
          .multiplyScalar(radius * 1.24);
        const curve = new THREE.QuadraticBezierCurve3(apexVec, mid, vec);
        const arcGeom = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
        const arcMat = new THREE.LineBasicMaterial({
          color: idx === 1 ? 0xf06838 : 0x2563eb,
          transparent: true,
          opacity: idx === 1 ? 0.85 : 0.4,
        });
        root.add(new THREE.Line(arcGeom, arcMat));
      }
    });

    let pointerX = 0;
    let pointerY = 0;
    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.45;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.3;
    };
    container.addEventListener("pointermove", onMove);

    let rafId = 0;
    let frameCount = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      root.rotation.y += 0.003;
      root.rotation.x += (pointerY - root.rotation.x) * 0.04;
      root.rotation.z += (-pointerX * 0.22 - root.rotation.z) * 0.04;

      const hasCrit = criticalRef.current > 0;
      const critPulse = hasCrit ? 1 + Math.sin(t * 4.5) * 0.3 : 1;
      if (nodeMeshes[1]) {
        nodeMeshes[1].scale.setScalar(critPulse);
        (nodeMeshes[1].material as THREE.MeshBasicMaterial).color.setHex(
          hasCrit ? 0xdc2626 : 0x059669
        );
      }

      renderer.render(scene, camera);

      frameCount++;
      if (frameCount % 3 === 0 && container) {
        const w = container.clientWidth || width;
        const h = container.clientHeight || height;
        root.updateMatrixWorld();
        const nextLabels: ProjectedNode[] = nodeMeshes.map((mesh, i) => {
          mesh.getWorldPosition(projVec);
          const isFront = projVec.z > -0.45;
          projVec.project(camera);
          const x = (projVec.x * 0.5 + 0.5) * w;
          const y = (-projVec.y * 0.5 + 0.5) * h;
          const base = TOPOLOGY_NODES[i];
          return {
            id: base.id,
            label: i === 1 && hasCrit ? "SiteGuard · Alert" : base.label,
            x,
            y,
            alignLeft: x > w * 0.58,
            visible: isFront && x > 14 && x < w - 14 && y > 12 && y < h - 12,
            color: i === 1 && hasCrit ? "#DC2626" : base.color,
          };
        });
        setLabels(nextLabels);
      }
    };
    tick();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 420;
      const h = container.clientHeight || 235;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      globeGeom.dispose();
      globeMat.dispose();
      nodeGeom.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-200/90 card-gradient text-[#0F172A] h-full flex flex-col justify-between">
      <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2">
        <span className="type-card-title truncate">
          Agent Mesh Topology
        </span>
        <span className="text-[15px] font-medium text-[#EA580C] shrink-0">
          {activeAgents} active
        </span>
      </div>

      <div className="relative h-[240px] mx-4 my-3 rounded-xl overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#172554] to-[#2E1065] border border-indigo-200/60">
        <div ref={mountRef} className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-0">
          {labels.map((item) =>
            item.visible ? (
              <div
                key={item.id}
                className={`absolute -translate-y-1/2 px-2.5 py-0.5 rounded-full bg-white/95 border border-slate-200 text-[13px] font-medium text-[#0F172A] shadow-xs whitespace-nowrap flex items-center gap-1.5 ${
                  item.alignLeft ? "-translate-x-full -ml-2" : "translate-x-2.5"
                }`}
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </div>
            ) : null
          )}
        </div>
      </div>

      <div className="px-5 py-3.5 border-t border-slate-200/80 bg-gradient-to-r from-[#F4F7FF] to-[#FFF6F1] grid grid-cols-3 gap-2 text-[15px]">
        <div>
          <span className="text-[#64748B] block text-[13px]">Supervisor</span>
          <span className="text-emerald-700 font-medium">Online</span>
        </div>
        <div>
          <span className="text-[#64748B] block text-[13px]">Zones tracked</span>
          <span className="text-[#0F172A] font-medium">
            {totalIncidents} recorded
          </span>
        </div>
        <div className="text-right">
          <span className="text-[#64748B] block text-[13px]">Status</span>
          <span
            className={
              criticalCount > 0
                ? "text-red-700 font-medium"
                : "text-[#475569] font-medium"
            }
          >
            {criticalCount > 0 ? `${criticalCount} alert` : "Nominal"}
          </span>
        </div>
      </div>
    </div>
  );
}
