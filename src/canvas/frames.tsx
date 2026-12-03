import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import type { Viewport } from "./geometry";

const Layer = createContext<HTMLElement | null>(null);
const Camera = createContext<Viewport>({ x: 0, y: 0, zoom: 1 });

export function FramesProvider({ view, children }: { view: Viewport; children: ReactNode }) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  return (
    <Layer.Provider value={layer}>
      <Camera.Provider value={view}>
        {children}
        <div className="canvas-frames" ref={setLayer} />
      </Camera.Provider>
    </Layer.Provider>
  );
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
}

export function CanvasFrame({ children }: { children: ReactNode }) {
  const layer = useContext(Layer);
  const { zoom } = useContext(Camera);
  const slot = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const frameSize = useRef<{ width: number; height: number } | null>(null);
  const cardShape = useRef<string | null>(null);

  const place = useCallback(() => {
    const element = slot.current;
    if (!element || !layer) return;
    const at = element.getBoundingClientRect();
    const base = layer.getBoundingClientRect();
    // Zoom shouldn't lay the frame out again right away
    const card = element.closest<HTMLElement>("[data-node-id]");
    const shape = card ? `${card.style.width}x${card.style.height}` : "";
    const size =
      frameSize.current && shape === cardShape.current
        ? frameSize.current
        : { width: at.width / zoom, height: at.height / zoom };
    frameSize.current = size;
    cardShape.current = shape;
    const left = at.left - base.left;
    const top = at.top - base.top;
    const scaleX = Math.round((at.width / size.width) * 10_000) / 10_000;
    const scaleY = Math.round((at.height / size.height) * 10_000) / 10_000;
    setBox((current) =>
      current &&
      Math.abs(current.left - left) < 0.01 &&
      Math.abs(current.top - top) < 0.01 &&
      current.width === size.width &&
      current.height === size.height &&
      current.scaleX === scaleX &&
      current.scaleY === scaleY
        ? current
        : { left, top, width: size.width, height: size.height, scaleX, scaleY },
    );
  }, [layer, zoom]);

  useLayoutEffect(place);

  useLayoutEffect(() => {
    const element = slot.current;
    if (!element || !layer || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(place);
    resize.observe(element);
    resize.observe(layer);
    return () => resize.disconnect();
  }, [layer, place]);

  const style: CSSProperties | null = box && {
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
    transform: `scale(${box.scaleX}, ${box.scaleY})`,
  };

  return (
    <>
      <div className="canvas-frame-slot" ref={slot} />
      {layer &&
        style &&
        createPortal(
          <div className="canvas-frame-live" style={style}>
            {children}
          </div>,
          layer,
        )}
    </>
  );
}
