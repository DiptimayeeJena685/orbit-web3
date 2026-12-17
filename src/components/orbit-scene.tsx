'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { MousePointer2, Pause, Play, RotateCcw } from 'lucide-react';
import './orbit-scene.css';

type SceneControls = {
  pause: (value: boolean) => void;
  rotate: (yaw: number, pitch: number) => void;
  reset: () => void;
  appearance: (accent: string, symbol: string) => void;
};

export type OrbitSceneProps = {
  className?: string;
  accent?: string;
  symbol?: string;
};

/** Procedural artwork: no model downloads, external textures, or wallet access. */
export default function OrbitScene({ className = '', accent = '#bba2ff', symbol = 'ETH' }: OrbitSceneProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const cssSceneRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<SceneControls | null>(null);
  const appearanceRef = useRef({ accent, symbol });
  const pausedRef = useRef(false);
  const pointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [paused, setPaused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const instructionsId = useId();
  const displaySymbol = symbol.trim().toUpperCase().slice(0, 8) || 'ORB';
  appearanceRef.current = { accent, symbol: displaySymbol };

  useEffect(() => {
    controlsRef.current?.appearance(accent, displaySymbol);
  }, [accent, displaySymbol]);

  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    let disposed = false;
    let cleanupScene = () => {};
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    pausedRef.current = motion.matches;
    setPaused(motion.matches);
    const onMotionChange = () => {
      if (motion.matches) {
        pausedRef.current = true;
        setPaused(true);
        controlsRef.current?.pause(true);
      }
    };
    motion.addEventListener('change', onMotionChange);

    // CSS perspective keeps the artwork interactive on devices without WebGL.
    function buildCssScene() {
      const art = cssSceneRef.current;
      if (!art || disposed) return;
      let yaw = -20;
      let pitch = -7;
      let elapsed = 0;
      let lastTime = 0;
      let frame: number | null = null;
      let visible = true;
      let autoPaused = pausedRef.current;
      let stopped = false;
      const paint = () => {
        if (stopped || disposed) return;
        art.style.setProperty('--css-yaw', yaw + Math.sin(elapsed * 0.23) * 6 + 'deg');
        art.style.setProperty('--css-pitch', pitch + 'deg');
        art.style.setProperty('--css-bob', Math.sin(elapsed * 0.72) * 4 + 'px');
        art.style.setProperty('--orbit-x', 50 + Math.cos(elapsed * 0.2 + 0.4) * 50 + '%');
        art.style.setProperty('--orbit-y', 50 + Math.sin(elapsed * 0.2 + 0.4) * 50 + '%');
      };
      const canAnimate = () => !stopped && !disposed && !autoPaused && visible && !document.hidden;
      const animate = (time: number) => {
        frame = null;
        if (!canAnimate()) return;
        if (lastTime) elapsed += Math.min((time - lastTime) / 1000, 0.05);
        lastTime = time;
        paint();
        frame = window.requestAnimationFrame(animate);
      };
      const updateAnimation = () => {
        if (frame !== null) window.cancelAnimationFrame(frame);
        frame = null;
        lastTime = 0;
        paint();
        if (canAnimate()) frame = window.requestAnimationFrame(animate);
      };
      const observer = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? false; updateAnimation(); }, { threshold: 0.03 });
      observer.observe(host!);
      document.addEventListener('visibilitychange', updateAnimation);
      controlsRef.current = {
        pause(value) { autoPaused = value; updateAnimation(); },
        rotate(horizontal, vertical) { yaw += horizontal * 180 / Math.PI; pitch = Math.max(-60, Math.min(60, pitch + vertical * 180 / Math.PI)); paint(); },
        reset() { yaw = -20; pitch = -7; elapsed = 0; paint(); },
        appearance() { /* React updates the symbol and inherited accent color. */ },
      };
      cleanupScene = () => {
        stopped = true;
        if (frame !== null) window.cancelAnimationFrame(frame);
        observer.disconnect();
        document.removeEventListener('visibilitychange', updateAnimation);
        controlsRef.current = null;
      };
      updateAnimation();
      setStatus('fallback');
    }

    async function buildScene(host: HTMLDivElement) {
      let pendingContext: WebGL2RenderingContext | null = null;
      try {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
        if (!context) {
          if (process.env.NODE_ENV !== 'production') console.warn('[OrbitScene] WebGL2 is unavailable; using the interactive CSS 3D scene.');
          buildCssScene();
          return;
        }
        pendingContext = context;
        const THREE = await import('three');
        if (disposed) { context.getExtension('WEBGL_lose_context')?.loseContext(); return; }
        const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true, powerPreference: 'low-power' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        canvas.setAttribute('aria-hidden', 'true');
        canvas.className = 'orbit-scene__canvas';
        host.appendChild(canvas);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
        camera.position.set(0, 0.08, 5.5);
        camera.lookAt(0, 0, 0);
        const resources: { dispose: () => void }[] = [];
        const track = <T extends { dispose: () => void }>(resource: T): T => { resources.push(resource); return resource; };
        let stopped = false;
        let inView = true;
        let autoPaused = pausedRef.current;
        let elapsed = 0;
        let lastTime = 0;
        let yaw = -0.33;
        let pitch = -0.08;
        let resizeObserver: ResizeObserver | undefined;
        let intersectionObserver: IntersectionObserver | undefined;
        let detachListeners = () => {};
        cleanupScene = () => {
          if (stopped) return;
          stopped = true;
          controlsRef.current = null;
          renderer.setAnimationLoop(null);
          resizeObserver?.disconnect();
          intersectionObserver?.disconnect();
          detachListeners();
          resources.forEach(resource => resource.dispose());
          scene.clear();
          renderer.dispose();
          renderer.forceContextLoss();
          canvas.remove();
        };
        pendingContext = null;

        // All environment lighting is painted locally to keep the scene self-contained.
        const environmentCanvas = document.createElement('canvas');
        environmentCanvas.width = 512;
        environmentCanvas.height = 256;
        const environmentContext = environmentCanvas.getContext('2d');
        if (environmentContext) {
          const background = environmentContext.createLinearGradient(0, 0, 0, 256);
          background.addColorStop(0, '#ded6ff');
          background.addColorStop(0.34, '#6e608b');
          background.addColorStop(0.6, '#171222');
          background.addColorStop(1, '#504060');
          environmentContext.fillStyle = background;
          environmentContext.fillRect(0, 0, 512, 256);
          environmentContext.fillStyle = '#fff9ff';
          environmentContext.fillRect(52, 30, 60, 145);
          environmentContext.fillStyle = '#aaa3e3';
          environmentContext.fillRect(340, 40, 84, 90);
          environmentContext.fillStyle = '#f4d8c9';
          environmentContext.fillRect(240, 130, 15, 95);
          const environmentTexture = track(new THREE.CanvasTexture(environmentCanvas));
          environmentTexture.mapping = THREE.EquirectangularReflectionMapping;
          environmentTexture.colorSpace = THREE.SRGBColorSpace;
          const generator = new THREE.PMREMGenerator(renderer);
          try {
            const environmentTarget = track(generator.fromEquirectangular(environmentTexture));
            scene.environment = environmentTarget.texture;
          } finally { generator.dispose(); }
        }

        scene.add(new THREE.HemisphereLight(0xe6dfff, 0x33243c, 1.7));
        const keyLight = new THREE.DirectionalLight(0xffffff, 3.4);
        keyLight.position.set(-3, 4, 5);
        scene.add(keyLight);
        const fillLight = new THREE.DirectionalLight(0xb5a1ff, 2.5);
        fillLight.position.set(4, -1, 2);
        scene.add(fillLight);
        const edgeLight = new THREE.DirectionalLight(0xf3c7c8, 2.4);
        edgeLight.position.set(-2, -2, -3);
        scene.add(edgeLight);

        const object = new THREE.Group();
        scene.add(object);
        const coin = new THREE.Group();
        object.add(coin);
        const metal = track(new THREE.MeshPhysicalMaterial({ color: '#c4b3e3', metalness: 0.88, roughness: 0.23, clearcoat: 1, clearcoatRoughness: 0.2 }));
        const faceMaterial = track(new THREE.MeshPhysicalMaterial({ color: '#50405f', metalness: 0.8, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.18 }));
        const brightMetal = track(new THREE.MeshPhysicalMaterial({ color: '#eee5ff', metalness: 0.68, roughness: 0.17, clearcoat: 1 }));
        const glowMaterial = track(new THREE.MeshStandardMaterial({ color: '#d2b5ff', emissive: '#9d7cdb', emissiveIntensity: 0.4, metalness: 0.55, roughness: 0.25 }));
        const edgeGeometry = track(new THREE.CylinderGeometry(0.96, 0.96, 0.18, 96));
        const body = new THREE.Mesh(edgeGeometry, metal);
        body.rotation.x = Math.PI / 2;
        coin.add(body);
        const faceGeometry = track(new THREE.CylinderGeometry(0.877, 0.877, 0.018, 96));
        const face = new THREE.Mesh(faceGeometry, faceMaterial);
        face.rotation.x = Math.PI / 2;
        face.position.z = 0.1;
        coin.add(face);
        const back = face.clone();
        back.position.z = -0.1;
        coin.add(back);
        const rimGeometry = track(new THREE.TorusGeometry(0.925, 0.029, 10, 96));
        const rim = new THREE.Mesh(rimGeometry, brightMetal);
        rim.position.z = 0.105;
        coin.add(rim);
        const backRim = rim.clone();
        backRim.position.z = -0.105;
        coin.add(backRim);
        const innerRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.795, 0.006, 6, 96)), glowMaterial);
        innerRim.position.z = 0.115;
        coin.add(innerRim);
        const ridge = track(new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.009, 0.043, 0.012)), brightMetal, 64));
        const dummy = new THREE.Object3D();
        for (let index = 0; index < 64; index++) {
          const angle = index / 64 * Math.PI * 2;
          dummy.position.set(Math.sin(angle) * 0.866, Math.cos(angle) * 0.866, 0.115);
          dummy.rotation.z = -angle;
          dummy.updateMatrix();
          ridge.setMatrixAt(index, dummy.matrix);
        }
        coin.add(ridge);

        // Raised, individually lit facets give the Ethereum mark a sculpted finish.
        const ethereum = new THREE.Group();
        ethereum.position.z = 0.13;
        const facet = (vertices: number[], color: string) => {
          const geometry = track(new THREE.BufferGeometry());
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
          geometry.computeVertexNormals();
          const material = track(new THREE.MeshPhysicalMaterial({ color, metalness: 0.52, roughness: 0.22, clearcoat: 1, side: THREE.DoubleSide }));
          ethereum.add(new THREE.Mesh(geometry, material));
        };
        const apex = [0, 0.58, 0.11], left = [-0.32, 0.01, 0.02], right = [0.32, 0.01, 0.02], center = [0, 0.08, 0.23], upperTip = [0, -0.19, 0.13];
        facet([...apex, ...left, ...center], '#e7e1ff');
        facet([...apex, ...center, ...right], '#a99acb');
        facet([...left, ...upperTip, ...center], '#c4b5e7');
        facet([...center, ...upperTip, ...right], '#8974b1');
        const lowerLeft = [-0.32, -0.075, 0.02], lowerRight = [0.32, -0.075, 0.02], lowerCenter = [0, -0.285, 0.16], lowerTip = [0, -0.58, 0.08];
        facet([...lowerLeft, ...lowerTip, ...lowerCenter], '#d9c9f4');
        facet([...lowerCenter, ...lowerTip, ...lowerRight], '#aa8dc8');
        coin.add(ethereum);

        const labelCanvas = document.createElement('canvas');
        labelCanvas.width = 512;
        labelCanvas.height = 512;
        const labelContext = labelCanvas.getContext('2d');
        const labelTexture = track(new THREE.CanvasTexture(labelCanvas));
        labelTexture.colorSpace = THREE.SRGBColorSpace;
        const labelMaterial = track(new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true, depthWrite: false, toneMapped: false }));
        const labelGeometry = track(new THREE.PlaneGeometry(1.32, 1.32));
        const frontLabel = new THREE.Mesh(labelGeometry, labelMaterial);
        frontLabel.position.z = 0.124;
        coin.add(frontLabel);
        const backLabel = frontLabel.clone();
        backLabel.position.z = -0.124;
        backLabel.rotation.y = Math.PI;
        coin.add(backLabel);

        const orbit = new THREE.Group();
        orbit.rotation.set(1.04, -0.27, -0.45);
        object.add(orbit);
        const orbitRing = new THREE.Mesh(track(new THREE.TorusGeometry(1.53, 0.015, 8, 128)), metal);
        orbit.add(orbitRing);
        const satellite = new THREE.Mesh(track(new THREE.SphereGeometry(0.135, 24, 16)), brightMetal);
        satellite.position.set(1.53, 0, 0);
        orbit.add(satellite);
        const satelliteTwo = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 18, 12)), glowMaterial);
        orbit.add(satelliteTwo);
        const orbitTwo = new THREE.Group();
        orbitTwo.rotation.set(0.63, 0.47, 0.52);
        object.add(orbitTwo);
        const thinRingMaterial = track(new THREE.MeshStandardMaterial({ color: '#9682b4', metalness: 0.65, roughness: 0.38, transparent: true, opacity: 0.58 }));
        orbitTwo.add(new THREE.Mesh(track(new THREE.TorusGeometry(1.76, 0.006, 6, 128)), thinRingMaterial));
        const satelliteThree = new THREE.Mesh(track(new THREE.IcosahedronGeometry(0.075, 1)), brightMetal);
        satelliteThree.position.set(-1.49, 0.94, 0);
        orbitTwo.add(satelliteThree);

        const positions = new Float32Array(78 * 3);
        for (let index = 0; index < 78; index++) {
          const random = (offset: number) => { const value = Math.sin(index * 127.1 + offset * 311.7) * 43758.5453; return value - Math.floor(value); };
          positions[index * 3] = (random(1) - 0.5) * 8;
          positions[index * 3 + 1] = (random(2) - 0.5) * 5;
          positions[index * 3 + 2] = -2 - random(3) * 2;
        }
        const starsGeometry = track(new THREE.BufferGeometry());
        starsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const stars = new THREE.Points(starsGeometry, track(new THREE.PointsMaterial({ color: '#d2c0f2', size: 0.022, transparent: true, opacity: 0.6, sizeAttenuation: true, depthWrite: false })));
        scene.add(stars);

        const render = () => {
          if (stopped || disposed || document.hidden || !inView) return;
          object.rotation.set(pitch, yaw + Math.sin(elapsed * 0.23) * 0.12, -0.16);
          coin.position.y = Math.sin(elapsed * 0.72) * 0.055;
          satellite.position.set(Math.cos(elapsed * 0.2 + 0.4) * 1.53, Math.sin(elapsed * 0.2 + 0.4) * 1.53, 0);
          satelliteTwo.position.set(Math.cos(elapsed * 0.2 + 3.5) * 1.53, Math.sin(elapsed * 0.2 + 3.5) * 1.53, 0);
          renderer.render(scene, camera);
        };
        const animate = (time: number) => {
          if (lastTime) elapsed += Math.min((time - lastTime) / 1000, 0.05);
          lastTime = time;
          render();
        };
        const updateAnimation = () => {
          if (stopped || disposed) return;
          lastTime = 0;
          renderer.setAnimationLoop(!autoPaused && inView && !document.hidden ? animate : null);
          render();
        };
        const resize = () => {
          if (stopped || disposed) return;
          const width = host.clientWidth;
          const height = host.clientHeight;
          if (!width || !height) return;
          camera.aspect = width / height;
          // Fit the complete orbit even in a narrow, portrait card.
          camera.position.z = Math.max(5.55, 2.02 / Math.tan(Math.PI / 10) / camera.aspect);
          camera.updateProjectionMatrix();
          renderer.setSize(width, height, false);
          render();
        };
        const updateAppearance = (nextAccent: string, nextSymbol: string) => {
          const color = /^#[\da-f]{6}$/i.test(nextAccent) ? nextAccent : '#bba2ff';
          const safeSymbol = nextSymbol.toUpperCase().slice(0, 8) || 'ORB';
          metal.color.set(color);
          faceMaterial.color.set(color).multiplyScalar(0.43);
          glowMaterial.color.set(color);
          glowMaterial.emissive.set(color);
          fillLight.color.set(color);
          ethereum.visible = safeSymbol === 'ETH';
          frontLabel.visible = safeSymbol !== 'ETH';
          if (labelContext) {
            labelContext.clearRect(0, 0, 512, 512);
            labelContext.strokeStyle = color;
            labelContext.lineWidth = 4;
            labelContext.beginPath();
            labelContext.ellipse(256, 170, 55, 23, -0.45, 0, Math.PI * 2);
            labelContext.stroke();
            labelContext.beginPath();
            labelContext.arc(256, 170, 31, 0, Math.PI * 2);
            labelContext.stroke();
            labelContext.fillStyle = '#f3ecff';
            labelContext.textAlign = 'center';
            labelContext.textBaseline = 'middle';
            labelContext.font = '600 ' + Math.min(112, 460 / Math.max(safeSymbol.length * 0.65, 1)) + 'px system-ui, sans-serif';
            labelContext.fillText(safeSymbol, 256, 285, 460);
            labelContext.fillStyle = color;
            labelContext.font = '500 22px system-ui, sans-serif';
            labelContext.fillText('ORBIT', 256, 370);
            labelTexture.needsUpdate = true;
          }
          render();
        };
        const onContextLost = (event: Event) => {
          event.preventDefault();
          cleanupScene();
          if (!disposed) buildCssScene();
        };
        detachListeners = () => {
          document.removeEventListener('visibilitychange', updateAnimation);
          canvas.removeEventListener('webglcontextlost', onContextLost);
        };
        controlsRef.current = {
          pause(value) { autoPaused = value; updateAnimation(); },
          rotate(horizontal, vertical) { yaw += horizontal; pitch = Math.max(-0.85, Math.min(0.85, pitch + vertical)); render(); },
          reset() { yaw = -0.33; pitch = -0.08; elapsed = 0; render(); },
          appearance: updateAppearance,
        };
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(host);
        intersectionObserver = new IntersectionObserver(entries => { inView = entries[0]?.isIntersecting ?? false; updateAnimation(); }, { threshold: 0.03 });
        intersectionObserver.observe(host);
        document.addEventListener('visibilitychange', updateAnimation);
        canvas.addEventListener('webglcontextlost', onContextLost);
        updateAppearance(appearanceRef.current.accent, appearanceRef.current.symbol);
        resize();
        updateAnimation();
        if (!disposed) setStatus('ready');
      } catch (error) {
        if (process.env.NODE_ENV !== 'production') console.warn('[OrbitScene] 3D scene initialization failed:', error);
        cleanupScene();
        pendingContext?.getExtension('WEBGL_lose_context')?.loseContext();
        if (!disposed) buildCssScene();
      }
    }
    void buildScene(host);
    return () => {
      disposed = true;
      motion.removeEventListener('change', onMotionChange);
      cleanupScene();
    };
  }, []);

  const togglePause = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    controlsRef.current?.pause(next);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (status === 'loading' || !event.isPrimary || event.button !== 0) return;
    pointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    controlsRef.current?.rotate((event.clientX - pointer.x) * 0.008, (event.clientY - pointer.y) * 0.008);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (pointerRef.current?.id !== event.pointerId) return;
    pointerRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, [number, number]> = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] };
    if (keys[event.key]) { event.preventDefault(); controlsRef.current?.rotate(...keys[event.key]); }
    else if (event.key === ' ') { event.preventDefault(); togglePause(); }
    else if (event.key.toLowerCase() === 'r') { event.preventDefault(); controlsRef.current?.reset(); }
  };

  return <div className={'orbit-scene ' + className + (status === 'ready' ? ' is-ready' : '') + (status === 'fallback' ? ' is-css-3d' : '') + (dragging ? ' is-dragging' : '')} style={{ '--scene-accent': /^#[\da-f]{6}$/i.test(accent) ? accent : '#bba2ff' } as CSSProperties}>
    <div className="orbit-scene__glow" aria-hidden="true" />
    <div ref={cssSceneRef} className="orbit-scene__css-art" aria-hidden="true">
      <div className="orbit-scene__css-stage"><div className="orbit-scene__css-world">
        <div className="orbit-scene__css-orbit orbit-scene__css-orbit--one"><i className="orbit-scene__css-satellite satellite-one" /><i className="orbit-scene__css-satellite satellite-two" /></div>
        <div className="orbit-scene__css-orbit orbit-scene__css-orbit--two"><i className="orbit-scene__css-satellite satellite-three" /></div>
        <div className="orbit-scene__css-coin">
          {Array.from({ length: 17 }, (_, index) => <div className="orbit-scene__css-edge" key={index} style={{ '--edge-depth': index - 8 } as CSSProperties} />)}
          <div className="orbit-scene__css-face coin-front"><div className="orbit-scene__css-field">
            {displaySymbol === 'ETH' ? <svg className="orbit-scene__css-ethereum" viewBox="0 0 64 100" fill="none"><path d="M32 3 5 48l27 16V3Z" fill="#f2e5ff" /><path d="M32 3v61l27-16L32 3Z" fill="#bda5d8" /><path d="m5 48 27-12v28L5 48Z" fill="#d4bce9" /><path d="m32 36 27 12-27 16V36Z" fill="#8f71b2" /><path d="m5 55 27 42V71L5 55Z" fill="#ead5fa" /><path d="m32 71 27-16-27 42V71Z" fill="#b191cb" /></svg> : <><span className="orbit-scene__css-orbit-mark" /><span className="orbit-scene__css-symbol" style={{ fontSize: Math.min(35, 120 / (displaySymbol.length * 0.65)) }}>{displaySymbol}</span></>}
            <span className="orbit-scene__css-engraving">O R B I T</span>
          </div></div>
          <div className="orbit-scene__css-face coin-back"><div className="orbit-scene__css-field"><span className="orbit-scene__css-orbit-mark" /><span className="orbit-scene__css-symbol" style={{ fontSize: Math.min(35, 120 / (displaySymbol.length * 0.65)) }}>{displaySymbol}</span><span className="orbit-scene__css-engraving">O R B I T</span></div></div>
        </div>
      </div></div>
    </div>
    <div ref={viewportRef} className="orbit-scene__viewport" role="group" tabIndex={status !== 'loading' ? 0 : -1} aria-label={displaySymbol + ' coin, interactive 3D model'} aria-describedby={instructionsId} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onLostPointerCapture={onPointerEnd} onKeyDown={onKeyDown} />
    <div className="orbit-scene__label" aria-hidden="true"><span className="orbit-scene__dot" />{displaySymbol}<span className="orbit-scene__label-divider" /><span>{status === 'loading' ? 'LOADING SCENE' : '3D'}</span></div>
    <div className="orbit-scene__footer">
      <span className="orbit-scene__hint"><MousePointer2 size={12} />{status === 'loading' ? 'A new perspective' : 'Drag to rotate'}</span>
      <div className="orbit-scene__controls">
        <button type="button" onClick={togglePause} disabled={status === 'loading'} aria-label={paused ? 'Play 3D animation' : 'Pause 3D animation'} title={paused ? 'Play animation' : 'Pause animation'}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>
        <button type="button" onClick={() => controlsRef.current?.reset()} disabled={status === 'loading'} aria-label="Reset 3D view" title="Reset view"><RotateCcw size={14} /></button>
      </div>
    </div>
    <span className="sr-only" id={instructionsId}>Drag the model to rotate it. When focused, use the arrow keys to rotate, Space to pause or play, and R to reset the view.</span>
  </div>;
}
