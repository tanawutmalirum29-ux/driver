import {
  Activity,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CarFront,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleParking,
  Clock3,
  CornerDownLeft,
  CornerUpLeft,
  Eye,
  Flag,
  Gamepad2,
  Gauge,
  GraduationCap,
  Keyboard,
  KeyRound,
  Layers3,
  ListChecks,
  MapPin,
  Maximize,
  Minimize,
  Octagon,
  Pause,
  Play,
  Power,
  RotateCcw,
  Route,
  Settings2,
  ShieldCheck,
  Sun,
  TriangleAlert,
  Volume2,
  VolumeX,
  X,
} from "lucide";

const shapes = {
  activity: Activity,
  down: ArrowDown,
  hold: ArrowDownToLine,
  left: ArrowLeft,
  right: ArrowRight,
  up: ArrowUp,
  external: ArrowUpRight,
  book: BookOpen,
  car: CarFront,
  check: Check,
  checks: CheckCheck,
  dropdown: ChevronDown,
  prev: ChevronLeft,
  next: ChevronRight,
  help: CircleHelp,
  parking: CircleParking,
  clock: Clock3,
  return: CornerDownLeft,
  turn: CornerUpLeft,
  eye: Eye,
  flag: Flag,
  gamepad: Gamepad2,
  gauge: Gauge,
  graduation: GraduationCap,
  keyboard: Keyboard,
  key: KeyRound,
  layers: Layers3,
  list: ListChecks,
  pin: MapPin,
  expand: Maximize,
  collapse: Minimize,
  stop: Octagon,
  pause: Pause,
  play: Play,
  power: Power,
  reset: RotateCcw,
  route: Route,
  settings: Settings2,
  safe: ShieldCheck,
  sun: Sun,
  hazard: TriangleAlert,
  volume: Volume2,
  muted: VolumeX,
  close: X,
  wheel: [
    ["circle", { cx: 12, cy: 12, r: 9 }],
    ["circle", { cx: 12, cy: 12, r: 2.6 }],
    ["path", { d: "M3.5 10.5 9.5 12m11-1.5L14.5 12M12 15v6" }],
  ],
  mirror: [
    [
      "path",
      {
        d: "M4.4 6h15.2a2 2 0 0 1 2 1.7l.7 6a2 2 0 0 1-2 2.3H3.7a2 2 0 0 1-2-2.3l.7-6A2 2 0 0 1 4.4 6Z",
      },
    ],
    ["path", { d: "M12 3v3m-2 13h4" }],
  ],
  belt: [
    ["circle", { cx: 15, cy: 5, r: 2 }],
    ["path", { d: "m13 9 3 2 2 4m-9 1 5 1-2 5M5 20l3-7 3-4M5 6l13 13" }],
  ],
  gear: [
    ["path", { d: "M5 5v14m7-14v14m7-14v6H5" }],
    ["circle", { cx: 5, cy: 4, r: 1 }],
    ["circle", { cx: 12, cy: 4, r: 1 }],
    ["circle", { cx: 19, cy: 4, r: 1 }],
  ],
  pedals: [
    ["path", { d: "m5 8 4 1-2 11-4-1zM14 4l5 1-3 15-5-1z" }],
    ["path", { d: "m14 9 3 .6m-4 3 3 .6" }],
  ],
  motor: [
    [
      "path",
      { d: "M7 8h8l2 3h3v6h-3l-2 2H8l-3-4H3V9h4zM9 5h5m-2.5 0v3M2 11v4" },
    ],
  ],
};
export function icon(name, size = 18) {
  const shape = shapes[name] || [];
  const children = shape[0] === "svg" ? shape[2] : shape;
  const content = children
    .map(
      ([el, attrs]) =>
        "<" +
        el +
        " " +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("");
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
    content +
    "</svg>"
  );
}
export const brand =
  '<span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 42 34"><path fill="currentColor" d="M13 2H24L10 32H0zM29 2h8.2L42 11l-7.8 16.3c-1.6 3.1-3.8 4.7-7.4 4.7H14l4.4-9.3h9.2l5.4-11.5h-8.3z"/></svg></span><span class="wordmark">DRIVE<span>LAB</span></span>';
