import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./house3d.css";

const ROOM_META = [
  {
    key: "mawar",
    label: "Mawar",
    floorLabel: "Lantai 1 · Kiri",
    level: 1,
    center: new THREE.Vector3(-2.35, 0.35, 0.0),
    pinPos: new THREE.Vector3(-2.35, 2.35, 0.2),
    // Top-down angled camera focused directly on Kamar Mawar
    camPos: new THREE.Vector3(-3.3, 9.2, 3.8),
    camTarget: new THREE.Vector3(-2.35, 0.4, 0.1),
  },
  {
    key: "anggrek",
    label: "Anggrek",
    floorLabel: "Lantai 1 · Kanan",
    level: 1,
    center: new THREE.Vector3(2.35, 0.35, 0.0),
    pinPos: new THREE.Vector3(2.35, 2.35, 0.2),
    camPos: new THREE.Vector3(3.3, 9.2, 3.8),
    camTarget: new THREE.Vector3(2.35, 0.4, 0.1),
  },
  {
    key: "melati",
    label: "Melati",
    floorLabel: "Lantai 2 · Balkon",
    level: 2,
    center: new THREE.Vector3(0.0, 3.05, 0.3),
    pinPos: new THREE.Vector3(0.0, 5.2, 0.6),
    camPos: new THREE.Vector3(0.9, 13.4, 5.4),
    camTarget: new THREE.Vector3(0.0, 3.0, 0.4),
  },
];

const EXTERIOR_CAM = {
  pos: new THREE.Vector3(10.8, 8.2, 12.6),
  target: new THREE.Vector3(0.0, 2.4, 0.2),
};

function makeMat(color, roughness = 0.78, metalness = 0.05, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function addBox(parent, w, h, d, x, y, z, material, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent, rt, rb, h, x, y, z, material, seg = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildTree(parent, x, z, scale = 1, mats) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  addCyl(g, 0.14, 0.22, 1.3, 0, 0.65, 0, mats.woodDark, 10);
  const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), mats.foliage1);
  crown1.position.set(0, 1.8, 0);
  crown1.castShadow = true;
  crown1.receiveShadow = true;
  g.add(crown1);
  const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 1), mats.foliage2);
  crown2.position.set(0.45, 2.35, 0.25);
  crown2.castShadow = true;
  g.add(crown2);
  const crown3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.58, 1), mats.foliage2);
  crown3.position.set(-0.42, 2.15, -0.2);
  crown3.castShadow = true;
  g.add(crown3);
  parent.add(g);
}

function buildPottedPlant(parent, x, y, z, mats, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  addCyl(g, 0.18, 0.13, 0.3, 0, 0.15, 0, mats.terracotta, 12);
  const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), mats.foliage1);
  leaf.position.set(0, 0.44, 0);
  leaf.castShadow = true;
  g.add(leaf);
  parent.add(g);
}

function buildBed(parent, x, y, z, width, depth, blanketMat, mats, pillows = 2) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // wooden frame
  addBox(g, width + 0.14, 0.26, depth + 0.14, 0, 0.16, 0, mats.woodMed);
  // headboard
  addBox(g, width + 0.18, 0.95, 0.12, 0, 0.52, -depth / 2 - 0.04, mats.woodDark);
  // mattress
  addBox(g, width, 0.24, depth, 0, 0.36, 0, mats.linen);
  // folded blanket / duvet
  addBox(g, width + 0.04, 0.12, depth * 0.62, 0, 0.48, depth * 0.18, blanketMat);
  // accent runner
  addBox(g, width + 0.05, 0.05, 0.34, 0, 0.54, depth * 0.32, mats.goldAccent);
  // pillows
  if (pillows === 1) {
    addBox(g, width * 0.56, 0.14, 0.38, 0, 0.53, -depth / 2 + 0.3, mats.pillow);
  } else {
    const pw = width * 0.38;
    addBox(g, pw, 0.14, 0.36, -width * 0.23, 0.53, -depth / 2 + 0.3, mats.pillow);
    addBox(g, pw, 0.14, 0.36, width * 0.23, 0.53, -depth / 2 + 0.3, mats.pillow);
  }
  parent.add(g);
}

function buildDeskSet(parent, x, y, z, rotY, mats, hasMonitor = false) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  // tabletop
  addBox(g, 1.35, 0.07, 0.62, 0, 0.72, 0, mats.woodMed);
  // legs
  addBox(g, 0.06, 0.7, 0.56, -0.62, 0.35, 0, mats.woodDark);
  addBox(g, 0.06, 0.7, 0.56, 0.62, 0.35, 0, mats.woodDark);
  // chair
  addBox(g, 0.44, 0.06, 0.44, 0, 0.42, 0.45, mats.greenFabric);
  addBox(g, 0.44, 0.42, 0.06, 0, 0.64, 0.64, mats.greenFabric);
  addCyl(g, 0.04, 0.04, 0.42, 0, 0.21, 0.45, mats.darkMetal, 8);
  // screen / laptop
  if (hasMonitor) {
    addBox(g, 0.56, 0.34, 0.04, 0, 1.0, -0.16, mats.screen);
    addBox(g, 0.08, 0.14, 0.08, 0, 0.8, -0.16, mats.darkMetal);
  } else {
    addBox(g, 0.36, 0.02, 0.24, -0.1, 0.77, -0.02, mats.darkMetal);
    const lid = addBox(g, 0.36, 0.24, 0.02, -0.1, 0.88, -0.13, mats.screen);
    lid.rotation.x = -0.18;
  }
  // desk lamp
  addCyl(g, 0.08, 0.1, 0.04, 0.46, 0.77, -0.14, mats.goldAccent, 10);
  addCyl(g, 0.02, 0.02, 0.28, 0.46, 0.9, -0.14, mats.goldAccent, 8);
  addCyl(g, 0.06, 0.13, 0.14, 0.46, 1.06, -0.14, mats.lampShade, 12);
  parent.add(g);
}

function buildNightstand(parent, x, y, z, mats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  addBox(g, 0.46, 0.46, 0.42, 0, 0.23, 0, mats.woodMed);
  addCyl(g, 0.05, 0.08, 0.14, 0, 0.53, 0, mats.goldAccent, 10);
  addCyl(g, 0.1, 0.14, 0.18, 0, 0.68, 0, mats.lampShade, 12);
  parent.add(g);
}

function buildWardrobe(parent, x, y, z, w, h, d, rotY, mats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  addBox(g, w, h, d, 0, h / 2, 0, mats.woodLight);
  // door seam & brass handles
  addBox(g, 0.02, h - 0.1, 0.02, 0, h / 2, d / 2 + 0.01, mats.woodDark, false);
  addBox(g, 0.03, 0.24, 0.04, -0.09, h * 0.52, d / 2 + 0.02, mats.goldAccent, false);
  addBox(g, 0.03, 0.24, 0.04, 0.09, h * 0.52, d / 2 + 0.02, mats.goldAccent, false);
  parent.add(g);
}

function buildBathroom(parent, x, y, z, mats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // tiled floor
  addBox(g, 2.0, 0.05, 1.9, 0, 0.03, 0, mats.tile, false);
  // partition walls (low enough for crisp top-down inspection)
  addBox(g, 0.1, 1.85, 1.9, -1.0, 0.93, 0, mats.wallInner);
  addBox(g, 1.15, 1.85, 0.1, -0.42, 0.93, -0.95, mats.wallInner);
  // glass shower screen
  addBox(g, 0.04, 1.7, 1.05, 0.02, 0.86, 0.4, mats.glass, false);
  // shower tray, rain shower head & wall water heater
  addBox(g, 0.88, 0.06, 1.0, 0.5, 0.06, 0.42, mats.ceramic, false);
  addCyl(g, 0.12, 0.12, 0.04, 0.72, 1.68, 0.55, mats.goldAccent, 12);
  addBox(g, 0.34, 0.44, 0.16, 0.58, 1.38, -0.02, mats.ceramic);
  addBox(g, 0.06, 0.06, 0.03, 0.58, 1.32, 0.07, mats.goldAccent, false);
  // vanity & sink
  addBox(g, 0.76, 0.68, 0.46, -0.45, 0.36, -0.62, mats.woodMed);
  addCyl(g, 0.19, 0.15, 0.12, -0.45, 0.74, -0.62, mats.ceramic, 14);
  // toilet
  addBox(g, 0.36, 0.42, 0.18, -0.68, 0.38, 0.55, mats.ceramic);
  addCyl(g, 0.19, 0.16, 0.36, -0.48, 0.2, 0.55, mats.ceramic, 12);
  parent.add(g);
}

function setGroupOpacity(group, opacity) {
  group.visible = opacity > 0.02;
  group.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mat = obj.material;
    const baseOpacity = mat.userData.baseOpacity ?? 1;
    const baseTransparent = mat.userData.baseTransparent ?? false;
    mat.opacity = baseOpacity * opacity;
    mat.transparent = baseTransparent || opacity < 0.99;
    mat.depthWrite = opacity > 0.85 && !baseTransparent;
  });
}

function buildHouseScene(scene) {
  const mats = {
    lawn: makeMat("#a9be9e", 0.92, 0.0),
    plinth: makeMat("#ded5c5", 0.88, 0.02),
    stone: makeMat("#ebe3d5", 0.85, 0.02),
    wallOuter: makeMat("#f5efe4", 0.86, 0.02),
    wallInner: makeMat("#efe8db", 0.88, 0.02),
    wallTrim: makeMat("#2f5141", 0.7, 0.08),
    woodLight: makeMat("#d4b48a", 0.72, 0.05),
    woodMed: makeMat("#b38456", 0.7, 0.06),
    woodDark: makeMat("#734f30", 0.72, 0.08),
    floorMawar: makeMat("#dcc5a1", 0.75, 0.04),
    floorAnggrek: makeMat("#d2b086", 0.72, 0.05),
    floorMelati: makeMat("#c89f72", 0.7, 0.06),
    roofTile: makeMat("#9f593b", 0.76, 0.06),
    roofRidge: makeMat("#7a4129", 0.72, 0.08),
    linen: makeMat("#faf6ee", 0.9, 0.0),
    pillow: makeMat("#ffffff", 0.9, 0.0),
    sageBlanket: makeMat("#6d8f79", 0.88, 0.0),
    forestBlanket: makeMat("#355c4a", 0.86, 0.02),
    terracotta: makeMat("#b96f4b", 0.82, 0.02),
    goldAccent: makeMat("#be9a62", 0.4, 0.45),
    greenFabric: makeMat("#4d735e", 0.88, 0.0),
    rugCream: makeMat("#e7dcc8", 0.95, 0.0),
    rugSage: makeMat("#c5d4c2", 0.95, 0.0),
    tile: makeMat("#dce6e8", 0.4, 0.05),
    ceramic: makeMat("#f7f9fa", 0.25, 0.05),
    screen: makeMat("#1f2521", 0.25, 0.35),
    darkMetal: makeMat("#2f3530", 0.45, 0.55),
    foliage1: makeMat("#5b8a64", 0.86, 0.0),
    foliage2: makeMat("#73a27a", 0.86, 0.0),
    lampShade: new THREE.MeshStandardMaterial({
      color: "#fff5dc",
      emissive: "#ffcb77",
      emissiveIntensity: 0.75,
      roughness: 0.5,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: "#d4ebef",
      transparent: true,
      opacity: 0.38,
      roughness: 0.12,
      metalness: 0.1,
    }),
  };

  // Clone-safe material tagging helper for fadeable groups
  const makeFadeable = (group) => {
    group.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        obj.material.userData.baseOpacity = obj.material.opacity;
        obj.material.userData.baseTransparent = obj.material.transparent;
      }
    });
  };

  const root = new THREE.Group();
  scene.add(root);

  // ===== GROUND & GARDEN =====
  const groundGroup = new THREE.Group();
  root.add(groundGroup);
  // Architectural plinth base
  addBox(groundGroup, 14.4, 0.42, 11.4, 0, -0.22, 0.5, mats.plinth);
  // Lush lawn
  addBox(groundGroup, 13.8, 0.1, 10.8, 0, 0.02, 0.5, mats.lawn);
  // Front stepping stones & pathway
  addBox(groundGroup, 2.2, 0.06, 2.1, 0, 0.06, 4.9, mats.stone);
  addBox(groundGroup, 1.5, 0.06, 0.55, 0, 0.07, 4.1, mats.plinth);
  addBox(groundGroup, 1.5, 0.06, 0.55, 0, 0.07, 4.9, mats.plinth);
  addBox(groundGroup, 1.5, 0.06, 0.55, 0, 0.07, 5.65, mats.plinth);
  // Front porch terrace
  addBox(groundGroup, 9.8, 0.24, 1.5, 0, 0.14, 3.85, mats.stone);
  // Low garden wall + planter boxes
  addBox(groundGroup, 3.4, 0.36, 0.5, -3.1, 0.22, 4.8, mats.wallOuter);
  addBox(groundGroup, 3.4, 0.36, 0.5, 3.1, 0.22, 4.8, mats.wallOuter);
  buildPottedPlant(groundGroup, -4.1, 0.4, 4.8, mats, 0.9);
  buildPottedPlant(groundGroup, -2.2, 0.4, 4.8, mats, 0.85);
  buildPottedPlant(groundGroup, 2.2, 0.4, 4.8, mats, 0.85);
  buildPottedPlant(groundGroup, 4.1, 0.4, 4.8, mats, 0.9);
  // Trees around house
  buildTree(groundGroup, -6.0, 2.8, 1.05, mats);
  buildTree(groundGroup, -5.8, -2.5, 0.82, mats);
  buildTree(groundGroup, 6.0, -1.8, 0.96, mats);
  buildTree(groundGroup, 5.9, 3.3, 0.72, mats);

  // ===== FLOOR 1 (LANTAI 1: KAMAR MAWAR & KAMAR ANGGREK) =====
  const floor1Group = new THREE.Group();
  root.add(floor1Group);
  const f1H = 2.6;
  const f1Y = 0.24;

  // Foundation slab
  addBox(floor1Group, 9.8, 0.24, 6.6, 0, 0.12, 0, mats.plinth);
  // Room floors
  addBox(floor1Group, 4.72, 0.08, 6.24, -2.38, f1Y + 0.04, 0, mats.floorMawar, false);
  addBox(floor1Group, 4.72, 0.08, 6.24, 2.38, f1Y + 0.04, 0, mats.floorAnggrek, false);

  // Outer walls Lantai 1 (with window openings represented cleanly)
  // Back wall
  addBox(floor1Group, 9.6, f1H, 0.2, 0, f1Y + f1H / 2, -3.1, mats.wallOuter);
  // Left wall
  addBox(floor1Group, 0.2, f1H, 6.4, -4.7, f1Y + f1H / 2, 0, mats.wallOuter);
  // Right wall
  addBox(floor1Group, 0.2, f1H, 6.4, 4.7, f1Y + f1H / 2, 0, mats.wallOuter);
  // Center divider between Mawar & Anggrek
  addBox(floor1Group, 0.18, f1H, 6.2, 0, f1Y + f1H / 2, 0, mats.wallInner);

  // Front wall Lantai 1 (left & right segments + glass windows + warm wood doors)
  addBox(floor1Group, 1.5, f1H, 0.2, -4.05, f1Y + f1H / 2, 3.1, mats.wallOuter);
  addBox(floor1Group, 1.3, f1H, 0.2, -0.65, f1Y + f1H / 2, 3.1, mats.wallOuter);
  addBox(floor1Group, 2.1, 0.62, 0.2, -2.35, f1Y + 0.31, 3.1, mats.wallOuter);
  addBox(floor1Group, 2.1, 0.58, 0.2, -2.35, f1Y + f1H - 0.29, 3.1, mats.wallOuter);
  addBox(floor1Group, 1.95, 1.4, 0.06, -2.35, f1Y + 1.32, 3.1, mats.glass, false);
  // Mawar wooden door
  addBox(floor1Group, 0.92, 2.1, 0.08, -0.7, f1Y + 1.05, 3.18, mats.woodDark);
  addBox(floor1Group, 0.05, 0.22, 0.08, -0.36, f1Y + 1.05, 3.23, mats.goldAccent, false);

  // Front wall right (Anggrek)
  addBox(floor1Group, 1.3, f1H, 0.2, 0.65, f1Y + f1H / 2, 3.1, mats.wallOuter);
  addBox(floor1Group, 1.6, f1H, 0.2, 4.0, f1Y + f1H / 2, 3.1, mats.wallOuter);
  addBox(floor1Group, 2.0, 0.62, 0.2, 2.3, f1Y + 0.31, 3.1, mats.wallOuter);
  addBox(floor1Group, 2.0, 0.58, 0.2, 2.3, f1Y + f1H - 0.29, 3.1, mats.wallOuter);
  addBox(floor1Group, 1.85, 1.4, 0.06, 2.3, f1Y + 1.32, 3.1, mats.glass, false);
  // Anggrek wooden door
  addBox(floor1Group, 0.92, 2.1, 0.08, 0.7, f1Y + 1.05, 3.18, mats.woodDark);
  addBox(floor1Group, 0.05, 0.22, 0.08, 0.36, f1Y + 1.05, 3.23, mats.goldAccent, false);

  // Decorative wooden facade louvers on front corners
  for (let i = 0; i < 4; i++) {
    addBox(floor1Group, 0.07, f1H - 0.2, 0.12, -4.52 + i * 0.22, f1Y + f1H / 2, 3.24, mats.woodMed);
    addBox(floor1Group, 0.07, f1H - 0.2, 0.12, 3.86 + i * 0.22, f1Y + f1H / 2, 3.24, mats.woodMed);
  }
  // Porch columns supporting balcony
  addBox(floor1Group, 0.22, f1H + 0.1, 0.22, -4.6, f1Y + f1H / 2, 4.45, mats.wallTrim);
  addBox(floor1Group, 0.22, f1H + 0.1, 0.22, 4.6, f1Y + f1H / 2, 4.45, mats.wallTrim);

  // Back windows (interior visual cues)
  addBox(floor1Group, 1.7, 1.25, 0.08, -2.4, f1Y + 1.55, -2.98, mats.glass, false);
  addBox(floor1Group, 1.7, 1.25, 0.08, 2.4, f1Y + 1.55, -2.98, mats.glass, false);

  // --- FURNITURE: KAMAR MAWAR (Lantai 1 Kiri) ---
  const mawarY = f1Y + 0.08;
  buildBed(floor1Group, -3.45, mawarY, -1.55, 1.3, 2.15, mats.sageBlanket, mats, 1);
  buildNightstand(floor1Group, -2.4, mawarY, -2.35, mats);
  buildDeskSet(floor1Group, -1.2, mawarY, -2.5, 0, mats, false);
  buildWardrobe(floor1Group, -0.5, mawarY, 0.65, 1.4, 1.95, 0.58, -Math.PI / 2, mats);
  addBox(floor1Group, 2.1, 0.03, 1.55, -2.6, mawarY + 0.02, 1.1, mats.rugCream, false);
  buildPottedPlant(floor1Group, -4.2, mawarY, 2.35, mats, 0.85);
  // Standing fan (Kipas angin)
  addCyl(floor1Group, 0.18, 0.2, 0.04, -4.2, mawarY + 0.02, 0.7, mats.darkMetal, 12);
  addCyl(floor1Group, 0.03, 0.03, 1.05, -4.2, mawarY + 0.54, 0.7, mats.darkMetal, 8);
  addCyl(floor1Group, 0.24, 0.24, 0.08, -4.2, mawarY + 1.12, 0.7, mats.linen, 14);

  // --- FURNITURE: KAMAR ANGGREK (Lantai 1 Kanan) ---
  const anggrekY = f1Y + 0.08;
  buildBed(floor1Group, 1.45, anggrekY, -1.45, 1.78, 2.18, mats.forestBlanket, mats, 2);
  buildNightstand(floor1Group, 2.68, anggrekY, -2.32, mats);
  buildDeskSet(floor1Group, 3.7, anggrekY, -2.52, 0, mats, false);
  buildWardrobe(floor1Group, 0.5, anggrekY, 1.15, 1.65, 2.05, 0.6, Math.PI / 2, mats);
  addBox(floor1Group, 1.85, 0.03, 1.5, 1.65, anggrekY + 0.02, 1.25, mats.rugSage, false);
  // Wall AC unit
  addBox(floor1Group, 0.95, 0.28, 0.22, 1.45, anggrekY + 2.15, -2.86, mats.ceramic);
  // En-suite bathroom in front-right of Anggrek
  buildBathroom(floor1Group, 3.55, anggrekY, 1.98, mats);

  // ===== FLOOR 2 (LANTAI 2: KAMAR MELATI SUITE BALKON) =====
  const floor2Group = new THREE.Group();
  root.add(floor2Group);
  const f2Y = f1Y + f1H;
  const f2H = 2.65;

  // Floor 2 slab + balcony deck
  addBox(floor2Group, 9.8, 0.22, 6.6, 0, f2Y + 0.11, 0, mats.plinth);
  addBox(floor2Group, 9.8, 0.18, 1.55, 0, f2Y + 0.1, 4.02, mats.woodMed);
  addBox(floor2Group, 9.3, 0.08, 6.1, 0, f2Y + 0.24, 0, mats.floorMelati, false);

  // Outer walls Lantai 2
  addBox(floor2Group, 9.6, f2H, 0.2, 0, f2Y + 0.2 + f2H / 2, -3.1, mats.wallOuter);
  addBox(floor2Group, 0.2, f2H, 6.4, -4.7, f2Y + 0.2 + f2H / 2, 0, mats.wallOuter);
  addBox(floor2Group, 0.2, f2H, 6.4, 4.7, f2Y + 0.2 + f2H / 2, 0, mats.wallOuter);

  // Front sliding glass wall opening to balcony
  addBox(floor2Group, 1.35, f2H, 0.2, -4.05, f2Y + 0.2 + f2H / 2, 3.1, mats.wallOuter);
  addBox(floor2Group, 1.35, f2H, 0.2, 4.05, f2Y + 0.2 + f2H / 2, 3.1, mats.wallOuter);
  addBox(floor2Group, 6.8, 0.42, 0.2, 0, f2Y + 0.2 + f2H - 0.21, 3.1, mats.wallTrim);
  addBox(floor2Group, 6.6, f2H - 0.45, 0.06, 0, f2Y + 0.2 + (f2H - 0.45) / 2, 3.1, mats.glass, false);
  // Sliding glass door mullions
  addBox(floor2Group, 0.08, f2H - 0.42, 0.12, -1.1, f2Y + 0.2 + (f2H - 0.42) / 2, 3.1, mats.wallTrim);
  addBox(floor2Group, 0.08, f2H - 0.42, 0.12, 1.1, f2Y + 0.2 + (f2H - 0.42) / 2, 3.1, mats.wallTrim);

  // Balcony glass railings & brass top rail
  addBox(floor2Group, 9.6, 0.92, 0.05, 0, f2Y + 0.66, 4.72, mats.glass, false);
  addBox(floor2Group, 9.7, 0.07, 0.1, 0, f2Y + 1.14, 4.72, mats.goldAccent);
  addBox(floor2Group, 0.05, 0.92, 1.55, -4.78, f2Y + 0.66, 3.96, mats.glass, false);
  addBox(floor2Group, 0.05, 0.92, 1.55, 4.78, f2Y + 0.66, 3.96, mats.glass, false);
  addBox(floor2Group, 0.1, 0.07, 1.6, -4.78, f2Y + 1.14, 3.96, mats.goldAccent);
  addBox(floor2Group, 0.1, 0.07, 1.6, 4.78, f2Y + 1.14, 3.96, mats.goldAccent);

  // --- FURNITURE: KAMAR MELATI (Lantai 2 Suite) ---
  const melatiY = f2Y + 0.28;
  // King bed on left
  buildBed(floor2Group, -2.55, melatiY, -1.35, 2.15, 2.3, mats.forestBlanket, mats, 2);
  buildNightstand(floor2Group, -3.98, melatiY, -2.25, mats);
  buildNightstand(floor2Group, -1.12, melatiY, -2.25, mats);
  // Ergonomic work desk + monitor
  buildDeskSet(floor2Group, 0.75, melatiY, -2.5, 0, mats, true);
  // Smart TV & console on left-front wall
  addBox(floor2Group, 1.75, 0.48, 0.42, -2.55, melatiY + 0.24, 2.55, mats.woodDark);
  addBox(floor2Group, 1.35, 0.78, 0.05, -2.55, melatiY + 1.05, 2.7, mats.screen);
  // Lounge sofa + coffee table + rug in center
  addBox(floor2Group, 2.6, 0.03, 2.0, 0.35, melatiY + 0.02, 1.15, mats.rugCream, false);
  // Sofa
  addBox(floor2Group, 2.1, 0.38, 0.82, 0.55, melatiY + 0.22, 0.45, mats.greenFabric);
  addBox(floor2Group, 2.1, 0.48, 0.18, 0.55, melatiY + 0.56, 0.1, mats.greenFabric);
  addBox(floor2Group, 0.18, 0.48, 0.82, -0.45, melatiY + 0.42, 0.45, mats.greenFabric);
  addBox(floor2Group, 0.18, 0.48, 0.82, 1.55, melatiY + 0.42, 0.45, mats.greenFabric);
  // Coffee table
  addCyl(floor2Group, 0.48, 0.48, 0.06, 0.55, melatiY + 0.36, 1.48, mats.woodLight, 18);
  addCyl(floor2Group, 0.08, 0.12, 0.34, 0.55, melatiY + 0.17, 1.48, mats.goldAccent, 10);
  // Premium wardrobe & mini fridge
  buildWardrobe(floor2Group, -4.22, melatiY, 1.3, 1.75, 2.1, 0.62, Math.PI / 2, mats);
  addBox(floor2Group, 0.56, 0.92, 0.56, 2.15, melatiY + 0.46, -2.6, mats.ceramic);
  // Wall AC
  addBox(floor2Group, 1.05, 0.28, 0.22, -2.55, melatiY + 2.2, -2.86, mats.ceramic);
  // En-suite bathroom on right-back
  buildBathroom(floor2Group, 3.55, melatiY, -1.95, mats);
  // Balcony lounge chairs + table + plants
  addBox(floor2Group, 0.72, 0.34, 0.68, -1.5, melatiY + 0.12, 3.98, mats.woodLight);
  addBox(floor2Group, 0.72, 0.42, 0.12, -1.5, melatiY + 0.42, 3.68, mats.linen);
  addBox(floor2Group, 0.72, 0.34, 0.68, 1.5, melatiY + 0.12, 3.98, mats.woodLight);
  addBox(floor2Group, 0.72, 0.42, 0.12, 1.5, melatiY + 0.42, 3.68, mats.linen);
  addCyl(floor2Group, 0.34, 0.34, 0.05, 0, melatiY + 0.34, 4.02, mats.woodMed, 16);
  addCyl(floor2Group, 0.05, 0.08, 0.32, 0, melatiY + 0.16, 4.02, mats.darkMetal, 10);
  buildPottedPlant(floor2Group, -4.15, melatiY - 0.06, 4.18, mats, 0.95);
  buildPottedPlant(floor2Group, 4.15, melatiY - 0.06, 4.18, mats, 0.95);

  // ===== ROOF (ATAP TROPIS MODERN) =====
  const roofGroup = new THREE.Group();
  root.add(roofGroup);
  const roofY = f2Y + 0.2 + f2H;

  // Ceiling slab & overhanging wooden eaves
  addBox(roofGroup, 10.6, 0.22, 8.3, 0, roofY + 0.11, 0.55, mats.woodDark);
  addBox(roofGroup, 10.3, 0.12, 8.0, 0, roofY + 0.24, 0.55, mats.wallTrim);

  // Gable pitched roof using custom extruded prism
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-4.15, 0);
  gableShape.lineTo(0, 2.15);
  gableShape.lineTo(4.15, 0);
  gableShape.closePath();

  const gableGeom = new THREE.ExtrudeGeometry(gableShape, {
    depth: 9.6,
    bevelEnabled: false,
  });
  gableGeom.center();
  const gableCore = new THREE.Mesh(gableGeom, mats.wallOuter);
  gableCore.rotation.y = Math.PI / 2;
  gableCore.position.set(0, roofY + 1.25, 0.55);
  gableCore.castShadow = true;
  gableCore.receiveShadow = true;
  roofGroup.add(gableCore);

  // Front & back sloped terracotta roof planes with overhang
  const slopeLen = Math.hypot(4.55, 2.25);
  const slopeAngle = Math.atan2(2.25, 4.55);
  const frontSlope = addBox(roofGroup, 10.7, 0.18, slopeLen, 0, roofY + 1.32, 2.78, mats.roofTile);
  frontSlope.rotation.x = slopeAngle;
  const backSlope = addBox(roofGroup, 10.7, 0.18, slopeLen, 0, roofY + 1.32, -1.68, mats.roofTile);
  backSlope.rotation.x = -slopeAngle;

  // Ridge beam
  addBox(roofGroup, 10.85, 0.22, 0.34, 0, roofY + 2.42, 0.55, mats.roofRidge);
  // Subtle roof rib accents for visual richness
  for (let rx = -4.8; rx <= 4.8; rx += 1.2) {
    const fRib = addBox(roofGroup, 0.08, 0.08, slopeLen - 0.1, rx, roofY + 1.42, 2.78, mats.roofRidge, false);
    fRib.rotation.x = slopeAngle;
    const bRib = addBox(roofGroup, 0.08, 0.08, slopeLen - 0.1, rx, roofY + 1.42, -1.68, mats.roofRidge, false);
    bRib.rotation.x = -slopeAngle;
  }

  // Make Floor 2 & Roof cleanly fadeable when lifted
  makeFadeable(floor2Group);
  makeFadeable(roofGroup);

  // ===== CLICKABLE HIT ZONES & GOLDEN SELECTION FRAMES =====
  const hitZones = [];
  const highlights = [];

  const createHighlight = (w, d, x, y, z) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: "#be9a62", transparent: true, opacity: 0.9 });
    const t = 0.09;
    addBox(g, w, 0.04, t, x, y, z - d / 2, mat, false);
    addBox(g, w, 0.04, t, x, y, z + d / 2, mat, false);
    addBox(g, t, 0.04, d, x - w / 2, y, z, mat, false);
    addBox(g, t, 0.04, d, x + w / 2, y, z, mat, false);
    g.visible = false;
    root.add(g);
    return g;
  };

  const addHitZone = (roomIndex, w, h, d, x, y, z) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    mesh.position.set(x, y, z);
    mesh.userData.roomIndex = roomIndex;
    root.add(mesh);
    hitZones.push(mesh);
  };

  addHitZone(0, 4.7, 2.5, 6.2, -2.38, f1Y + 1.25, 0);
  addHitZone(1, 4.7, 2.5, 6.2, 2.38, f1Y + 1.25, 0);
  addHitZone(2, 9.6, 2.7, 7.6, 0, f2Y + 1.5, 0.7);

  highlights.push(createHighlight(4.5, 5.95, -2.38, mawarY + 0.05, 0));
  highlights.push(createHighlight(4.5, 5.95, 2.38, anggrekY + 0.05, 0));
  highlights.push(createHighlight(9.1, 5.85, 0, melatiY + 0.05, 0));

  // Warm interior lights
  const lightF1 = new THREE.PointLight("#ffd699", 0.55, 11);
  lightF1.position.set(0, f1Y + 2.1, 0);
  root.add(lightF1);

  const lightF2 = new THREE.PointLight("#ffd699", 0.55, 12);
  lightF2.position.set(0, f2Y + 2.2, 0.4);
  root.add(lightF2);

  return { root, floor1Group, floor2Group, roofGroup, hitZones, highlights, lightF1, lightF2 };
}

export default function House3D({ rooms, formatPrice, getPrice, durationLabel, selectedDuration, onDetail, onBook }) {
  const [selected, setSelected] = useState(0);
  // viewMode: "exterior" | "open-f1" | "open-f2"
  const [viewMode, setViewMode] = useState("exterior");
  const [hoveredRoom, setHoveredRoom] = useState(null);
  const [autoSpin, setAutoSpin] = useState(true);
  const [movingLabel, setMovingLabel] = useState("");

  const mountRef = useRef(null);
  const pinRefs = useRef([]);
  const apiRef = useRef(null);

  // Sync React state into Three.js animation loop
  const stateRef = useRef({ selected: 0, viewMode: "exterior", autoSpin: true });
  stateRef.current = { selected, viewMode, autoSpin };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    camera.position.copy(EXTERIOR_CAM.pos);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    // Lighting
    const hemi = new THREE.HemisphereLight("#fffcf5", "#b7c9af", 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight("#fff1d6", 1.35);
    sun.position.set(11, 18, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 42;
    const d = 11;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const fill = new THREE.DirectionalLight("#d5e5dc", 0.42);
    fill.position.set(-12, 9, -10);
    scene.add(fill);

    const house = buildHouseScene(scene);

    // Smooth 360-degree cursor orbit controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.enableZoom = false; // keep page scroll smooth; use +/- buttons for zoom
    controls.rotateSpeed = 0.85;
    controls.minDistance = 7.2;
    controls.maxDistance = 24;
    controls.minPolarAngle = 0.14; // allow near straight-down top view
    controls.maxPolarAngle = Math.PI / 2 - 0.07; // prevent going under ground
    controls.target.copy(EXTERIOR_CAM.target);
    controls.update();

    // Camera flight ("pindah") & idle rotation state
    const flight = {
      active: false,
      startTime: 0,
      duration: 1.2,
      fromPos: new THREE.Vector3(),
      toPos: EXTERIOR_CAM.pos.clone(),
      fromTarget: new THREE.Vector3(),
      toTarget: EXTERIOR_CAM.target.clone(),
      arcHeight: 2.6,
    };
    let isUserDragging = false;
    let lastInteractionTime = -99999; // spin immediately on load
    let idleSpinFactor = 1;
    let modeChangedAt = -99999;

    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const animateCameraTo = (pos, target, duration = 1.2, arcHeight = 2.8, label = "") => {
      flight.fromPos.copy(camera.position);
      flight.toPos.copy(pos);
      flight.fromTarget.copy(controls.target);
      flight.toTarget.copy(target);
      flight.duration = duration;
      flight.arcHeight = arcHeight;
      flight.startTime = performance.now();
      flight.active = true;
      idleSpinFactor = 0;
      modeChangedAt = performance.now();
      setMovingLabel(label);
    };

    const onControlStart = () => {
      // Stop flight immediately so cursor drag has 100% control
      if (flight.active) {
        flight.active = false;
        setMovingLabel("");
      }
      isUserDragging = true;
      idleSpinFactor = 0;
      lastInteractionTime = performance.now();
    };
    const onControlEnd = () => {
      isUserDragging = false;
      lastInteractionTime = performance.now();
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    // Expose imperative actions to React UI buttons
    apiRef.current = {
      focusRoom(index) {
        const meta = ROOM_META[index];
        if (!meta) return;
        const dist = camera.position.distanceTo(meta.camPos);
        const arc = THREE.MathUtils.clamp(dist * 0.28, 2.0, 4.0);
        animateCameraTo(meta.camPos, meta.camTarget, 1.2, arc, `Berpindah ke Kamar ${meta.label}...`);
      },
      goExterior() {
        animateCameraTo(EXTERIOR_CAM.pos, EXTERIOR_CAM.target, 1.2, 2.6, "Menutup rumah...");
      },
      rotateBy(rad) {
        flight.active = false;
        setMovingLabel("");
        idleSpinFactor = 0;
        lastInteractionTime = performance.now();
        const offset = camera.position.clone().sub(controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
        controls.update();
      },
      zoomBy(factor) {
        flight.active = false;
        setMovingLabel("");
        idleSpinFactor = 0;
        lastInteractionTime = performance.now();
        const offset = camera.position.clone().sub(controls.target);
        const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
        offset.setLength(nextLen);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
        controls.update();
      },
    };

    // Raycasting for direct clicks & hover on the 3D house
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = null;

    const getHitRoom = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      // When floor 1 is open, only test floor 1 rooms (indices 0 & 1)
      const activeZones =
        stateRef.current.viewMode === "open-f1"
          ? house.hitZones.filter((z) => z.userData.roomIndex !== 2)
          : house.hitZones;

      const hits = raycaster.intersectObjects(activeZones, false);
      return hits.length > 0 ? hits[0].object.userData.roomIndex : null;
    };

    const onPointerDown = (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e) => {
      if (e.buttons > 0) return;
      const idx = getHitRoom(e.clientX, e.clientY);
      setHoveredRoom(idx);
    };
    const onPointerUp = (e) => {
      if (!pointerDownPos) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (dist > 6) return; // dragged, not clicked
      const idx = getHitRoom(e.clientX, e.clientY);
      if (idx !== null) {
        const meta = ROOM_META[idx];
        setSelected(idx);
        setViewMode(meta.level === 1 ? "open-f1" : "open-f2");
        apiRef.current?.focusRoom(idx);
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    domEl.addEventListener("pointermove", onPointerMove);
    domEl.addEventListener("pointerup", onPointerUp);

    // Resize observer
    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Animation loop: staged roof & floor-2 opening + curved camera flight + continuous idle rotation
    let roofLift = 0; // 0 = closed, 1 = open
    let f2Lift = 0; // 0 = closed, 1 = open
    const tempV = new THREE.Vector3();
    let rafId;
    let lastTime = performance.now();

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const { viewMode: mode, selected: sel, autoSpin: spinEnabled } = stateRef.current;
      const elapsedSinceChange = (now - modeChangedAt) / 1000;

      // Staggered architectural reveal: roof opens first, then Floor 2 lifts right behind it
      const targetRoof = mode === "exterior" ? 0 : 1;
      const targetF2 = mode === "open-f1" ? (elapsedSinceChange > 0.14 || f2Lift > 0.05 ? 1 : 0) : 0;

      const liftSpeed = 1 - Math.exp(-4.6 * dt);
      roofLift += (targetRoof - roofLift) * liftSpeed;
      f2Lift += (targetF2 - f2Lift) * liftSpeed;

      // Apply roof & floor 2 lift + subtle architectural tilt + smooth fade
      house.roofGroup.position.y = roofLift * 5.2;
      house.roofGroup.rotation.z = roofLift * 0.11;
      setGroupOpacity(house.roofGroup, Math.max(0, 1 - roofLift * 1.15));

      house.floor2Group.position.y = f2Lift * 5.6;
      house.floor2Group.rotation.x = -f2Lift * 0.07;
      setGroupOpacity(house.floor2Group, Math.max(0, 1 - f2Lift * 1.15));

      // Warm interior lights brighten when opened
      house.lightF1.intensity = 0.55 + f2Lift * 0.95;
      house.lightF2.intensity = 0.55 + roofLift * 0.9;

      // Highlight selected room floor outline with gentle breathing glow
      const pulse = 0.62 + Math.sin(now * 0.005) * 0.38;
      house.highlights.forEach((hl, i) => {
        const active = mode !== "exterior" && i === sel;
        hl.visible = active;
        if (active) {
          hl.children.forEach((child) => {
            if (child.material) child.material.opacity = pulse;
          });
        }
      });

      // Curved swooping camera flight ("pindah") between rooms or exterior
      if (flight.active) {
        const rawT = Math.max(0, Math.min(1, (now - flight.startTime) / (flight.duration * 1000)));
        const eased = easeInOutCubic(rawT);
        camera.position.lerpVectors(flight.fromPos, flight.toPos, eased);
        camera.position.y += Math.sin(rawT * Math.PI) * flight.arcHeight;
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
        camera.lookAt(controls.target);

        if (rawT >= 1) {
          flight.active = false;
          setMovingLabel("");
          // Sync OrbitControls cleanly without damping snap-back
          const prevDamp = controls.enableDamping;
          controls.enableDamping = false;
          controls.update();
          controls.enableDamping = prevDamp;
          // Resume gentle idle spin shortly after landing
          lastInteractionTime = now - 700;
        }
      } else {
        // Continuous smooth idle turntable rotation (immediately on load, and resumes 1.5s after drag)
        if (!isUserDragging && spinEnabled) {
          const idleMs = now - lastInteractionTime;
          if (idleMs > 1500) {
            idleSpinFactor = Math.min(1, idleSpinFactor + dt * 1.1);
            const baseSpeed = mode === "exterior" ? 0.48 : 0.22;
            const offset = camera.position.clone().sub(controls.target);
            offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * baseSpeed * idleSpinFactor);
            camera.position.copy(controls.target).add(offset);
            camera.lookAt(controls.target);
          }
        }
        controls.update();
      }

      renderer.render(scene, camera);

      // Update projected 2D positions for floating 3D room pins
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      ROOM_META.forEach((meta, i) => {
        const el = pinRefs.current[i];
        if (!el) return;
        tempV.copy(meta.pinPos);
        if (meta.level === 2) {
          tempV.y += f2Lift * 4.8;
        }
        tempV.project(camera);
        const hiddenByOpen = mode === "open-f1" && meta.level === 2;
        if (tempV.z > 1 || hiddenByOpen) {
          el.style.opacity = "0";
          el.style.pointerEvents = "none";
        } else {
          const px = (tempV.x * 0.5 + 0.5) * cw;
          const py = (-tempV.y * 0.5 + 0.5) * ch;
          el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%)`;
          el.style.opacity = "1";
          el.style.pointerEvents = "auto";
        }
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
      domEl.removeEventListener("pointerdown", onPointerDown);
      domEl.removeEventListener("pointermove", onPointerMove);
      domEl.removeEventListener("pointerup", onPointerUp);
      renderer.dispose();
      if (domEl.parentNode === container) container.removeChild(domEl);
    };
  }, []);

  const selectAndOpenRoom = (index) => {
    const meta = ROOM_META[index];
    if (!meta) return;
    setSelected(index);
    setViewMode(meta.level === 1 ? "open-f1" : "open-f2");
    apiRef.current?.focusRoom(index);
  };

  const closeHouse = () => {
    setViewMode("exterior");
    apiRef.current?.goExterior();
  };

  const current = rooms[selected];
  const currentMeta = ROOM_META[selected];
  const isOpen = viewMode !== "exterior";

  return (
    <div className="house3d">
      <div
        className={`house3d-stage ${hoveredRoom !== null ? "is-hovering-room" : ""}`}
        role="group"
        aria-label="Rumah 3D interaktif. Geser kursor untuk memutar 360 derajat, klik kamar untuk membuka rumah dari atas."
      >
        <div className="house3d-canvas" ref={mountRef} />

        <div className="house3d-hint">
          <span />
          {movingLabel
            ? movingLabel
            : isOpen
            ? `Tampilan atas · ${current?.name || currentMeta.label} · geser untuk putar 360°`
            : "Geser kursor untuk putar 360° · klik kamar untuk buka dari atas"}
        </div>

        {/* Floating 3D-tracked room pins */}
        <div className="house3d-pins" aria-hidden="false">
          {ROOM_META.map((meta, i) => (
            <button
              key={meta.key}
              ref={(el) => {
                pinRefs.current[i] = el;
              }}
              type="button"
              className={`house3d-pin ${selected === i && isOpen ? "active" : ""}`}
              onClick={() => selectAndOpenRoom(i)}
            >
              <i />
              {meta.label}
            </button>
          ))}
        </div>

        <div className="house3d-controls">
          <button type="button" onClick={() => apiRef.current?.rotateBy(-0.55)} aria-label="Putar ke kiri" title="Putar kiri">
            &#8630;
          </button>
          <button type="button" onClick={() => apiRef.current?.rotateBy(0.55)} aria-label="Putar ke kanan" title="Putar kanan">
            &#8631;
          </button>
          <button type="button" onClick={() => apiRef.current?.zoomBy(0.84)} aria-label="Perbesar" title="Perbesar">
            +
          </button>
          <button type="button" onClick={() => apiRef.current?.zoomBy(1.18)} aria-label="Perkecil" title="Perkecil">
            &minus;
          </button>
          <button
            type="button"
            className={autoSpin ? "on" : ""}
            onClick={() => setAutoSpin((v) => !v)}
            aria-label={autoSpin ? "Jeda putar otomatis" : "Putar otomatis"}
            title={autoSpin ? "Jeda putar otomatis" : "Putar otomatis"}
          >
            {autoSpin ? "Jeda putar" : "Putar otomatis"}
          </button>
          {isOpen ? (
            <button type="button" className="on" onClick={closeHouse}>
              Tutup rumah
            </button>
          ) : (
            <button type="button" onClick={() => selectAndOpenRoom(selected)}>
              Buka dari atas
            </button>
          )}
        </div>
      </div>

      <aside className="house3d-panel" aria-live="polite">
        <div className="house3d-tabs" role="tablist">
          {ROOM_META.map((meta, i) => (
            <button
              key={meta.key}
              role="tab"
              aria-selected={selected === i}
              className={selected === i ? "active" : ""}
              onClick={() => selectAndOpenRoom(i)}
            >
              {meta.label}
            </button>
          ))}
        </div>
        {current && (
          <div className="house3d-info" key={current.id}>
            <div className="house3d-info-top">
              <p className="eyebrow">{current.type}</p>
              <span className="house3d-floor-badge">{currentMeta.floorLabel}</span>
            </div>
            <h3>{current.name}</h3>
            <p className="house3d-loc">
              {current.location} &middot; {current.distance}
            </p>
            <div className="house3d-specs">
              <span>{current.size}</span>
              <span>{current.bed}</span>
              <span>&#9733; {current.rating}</span>
            </div>
            <ul>
              {current.amenities.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            <div className="house3d-price">
              <strong>{formatPrice(getPrice(current, selectedDuration))}</strong>
              <span> /{durationLabel}</span>
            </div>
            <div className="house3d-cta-group">
              <button type="button" className="house3d-cta-outline" onClick={() => onDetail(current)}>
                Detail
              </button>
              <button
                type="button"
                className="house3d-cta"
                onClick={() => (onBook ? onBook(current) : onDetail(current))}
              >
                Pesan Sekarang &rarr;
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
