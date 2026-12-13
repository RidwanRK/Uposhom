import type { ReactNode } from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';

/**
 * A small hand-drawn picture for each tip of the Home carousel, showing what the tip says: the tip's
 * own ink for the lines, with loose patches of colour that sit a little off them, like a felt-tip
 * sketch. No words or digits, so one drawing serves both languages. Decoration only: the card
 * reads the tip itself out.
 */

/** Every scene is drawn on this sheet and scaled to the room the tip's text leaves. */
const SHEET_W = 240;
const SHEET_H = 96;

const C = {
  white: '#FFFFFF',
  red: '#FF7A6B',
  orange: '#FFA23F',
  yellow: '#FFD447',
  green: '#5CBF85',
  leaf: '#8AD17A',
  blue: '#5FB2F2',
  water: '#A9DBFF',
  purple: '#A688E8',
  skin: '#E2A878',
  good: '#1E8E5A',
  bad: '#D93A3A',
} as const;

// ---------------------------------------------------------------- pens

/** A loop that is not quite round and runs past its own start, as a hand draws it. */
function loop(cx: number, cy: number, rx: number, ry = rx): string {
  const k = 0.56;
  return (
    `M${cx - rx * 0.1} ${cy - ry}` +
    `C${cx + rx * k} ${cy - ry * 1.04} ${cx + rx * 1.02} ${cy - ry * k} ${cx + rx} ${cy}` +
    `C${cx + rx * 0.98} ${cy + ry * k} ${cx + rx * k} ${cy + ry * 1.02} ${cx} ${cy + ry}` +
    `C${cx - rx * k} ${cy + ry * 0.98} ${cx - rx * 1.03} ${cy + ry * k} ${cx - rx} ${cy}` +
    `C${cx - rx * 0.97} ${cy - ry * k} ${cx - rx * k} ${cy - ry * 1.02} ${cx + rx * 0.08} ${cy - ry * 0.98}`
  );
}

/** An inked outline over a patch of colour; `off` is how far the colour has slipped. */
function Ink({ d, fill, off = 1.6 }: { d: string; fill: string; off?: number }) {
  return (
    <>
      <Path d={d} fill={fill} stroke="none" transform={`translate(${off} ${off * 0.7})`} />
      <Path d={d} />
    </>
  );
}

/** Puts a drawing made around 0,0 where it goes. */
function At({
  x,
  y,
  s = 1,
  r = 0,
  children,
}: {
  x: number;
  y: number;
  s?: number;
  r?: number;
  children: ReactNode;
}) {
  return <G transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>{children}</G>;
}

// ---------------------------------------------------------------- things used in several scenes

function Tick({ x, y }: { x: number; y: number }) {
  return (
    <At x={x} y={y}>
      <Circle r={8} fill={C.good} stroke={C.white} strokeWidth={1.5} />
      <Path d="M-3.6 .4L-1 3L3.8 -2.8" stroke={C.white} />
    </At>
  );
}

function Cross({ x, y }: { x: number; y: number }) {
  return (
    <At x={x} y={y}>
      <Circle r={8} fill={C.bad} stroke={C.white} strokeWidth={1.5} />
      <Path d="M-3 -3L3 3M3 -3L-3 3" stroke={C.white} />
    </At>
  );
}

function Warning({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <At x={x} y={y} s={s}>
      <Path d="M0 -11L12 9.5H-12Z" fill={C.yellow} />
      <Path d="M0 -4V2.5M0 6V6.1" strokeWidth={2.4} />
    </At>
  );
}

/** Two-colour capsule, lying flat. */
function Capsule({ fill = C.red }: { fill?: string }) {
  return (
    <>
      <Path d="M0 -8H12A8 8 0 0 1 12 8H0Z" fill={C.white} />
      <Path d="M0 -8H-12A8 8 0 0 0 -12 8H0Z" fill={fill} />
      <Path d="M-12 -4H-6" stroke={C.white} strokeWidth={1.8} />
    </>
  );
}

/** Round scored tablet. */
function Tablet({ r = 11 }: { r?: number }) {
  return (
    <>
      <Ink d={loop(0, 0, r)} fill={C.white} />
      <Path d={`M${-r * 0.55} ${r * 0.4}L${r * 0.55} ${-r * 0.4}`} />
    </>
  );
}

const SPIKES = [0, 45, 90, 135, 180, 225, 270, 315];

function Virus({ fill, face = true }: { fill: string; face?: boolean }) {
  return (
    <>
      {SPIKES.map((a) => (
        <G key={a} transform={`rotate(${a})`}>
          <Path d="M0 -13V-18M-2.5 -18.5H2.5" />
        </G>
      ))}
      <Ink d={loop(0, 0, 13)} fill={fill} />
      {face ? <Path d="M-4.5 -2V-1.9M4.5 -2V-1.9M-4 5C-2 2.5 2 2.5 4 5" /> : null}
    </>
  );
}

/** Rod-shaped germ with a tail and little hairs. */
function Germ({ fill, happy = true }: { fill: string; happy?: boolean }) {
  return (
    <>
      <Path d="M-10 -9V-13M0 -9V-13.5M10 -9V-13M-10 9V13M0 9V13.5M10 9V13" />
      <Path d="M-19 0C-24 -5 -26 5 -31 0" />
      <Ink d="M-10 -9H10A9 9 0 0 1 10 9H-10A9 9 0 0 1 -10 -9Z" fill={fill} />
      <Path
        d={
          happy
            ? 'M-5 -2.5V-2.4M5 -2.5V-2.4M-4 2C-2 5 2 5 4 2'
            : 'M-8 -5L-3 -3M8 -5L3 -3M-5 -1V-.9M5 -1V-.9M-4 4.5H4'
        }
      />
    </>
  );
}

function Moon() {
  return <Ink d="M4 -14A14 14 0 1 0 13 7A12 12 0 0 1 4 -14Z" fill={C.yellow} />;
}

const STAR = 'M0 -5L1.3 -1.3L5 0L1.3 1.3L0 5L-1.3 1.3L-5 0L-1.3 -1.3Z';

function Star({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <At x={x} y={y} s={s}>
      <Path d={STAR} fill={C.yellow} strokeWidth={1.2} />
    </At>
  );
}

function Sun({ r = 13 }: { r?: number }) {
  return (
    <>
      {SPIKES.map((a) => (
        <G key={a} transform={`rotate(${a + 10})`}>
          <Path d={`M0 ${-r - 5}V${-r - (a % 90 ? 9 : 12)}`} />
        </G>
      ))}
      <Ink d={loop(0, 0, r)} fill={C.yellow} />
    </>
  );
}

/** A head seen from the front, hair and all. `sleepy` closes the eyes. */
function Face({ r = 12, sleepy = false }: { r?: number; sleepy?: boolean }) {
  return (
    <At x={0} y={0} s={r / 12}>
      <Path d={loop(0, 0, 12)} fill={C.skin} />
      <Path
        d="M-12 -1C-13 -10 -7 -14.5 0 -14.5C8 -14.5 13 -9 12 -1C9 -3 8 -6 7 -8C2 -5 -5 -5 -8 -8C-9 -5 -10 -3 -12 -1Z"
        fill="currentColor"
      />
      <Path
        d={
          sleepy
            ? 'M-7 1C-6 3 -3.5 3 -2.5 1M2.5 1C3.5 3 6 3 7 1M-2.5 6.5C-1 8 1 8 2.5 6.5'
            : 'M-4.5 1V1.2M4.5 1V1.2M-4 5.5C-2 8.3 2 8.3 4 5.5'
        }
        strokeWidth={1.8}
      />
    </At>
  );
}

function Apple() {
  return (
    <>
      <Ink
        d="M0 -7C-5 -11 -13 -8 -12 1C-11 9 -6 13 0 10C6 13 11 9 12 1C13 -8 5 -11 0 -7Z"
        fill={C.red}
      />
      <Path d="M0 -7C0 -10 1 -12 3 -14" />
      <Path d="M3 -12C6 -16 10 -15 11 -14C9 -10 5 -10 3 -12Z" fill={C.leaf} />
    </>
  );
}

/** Pointing down, leaves up. */
function Carrot() {
  return (
    <>
      <Path
        d="M0 -12C-6 -16 -7 -21 -6 -23C-2 -22 0 -18 0 -12C0 -18 3 -22 7 -23C7 -19 5 -15 0 -12Z"
        fill={C.leaf}
      />
      <Ink d="M-8 -9C-5 -13 5 -13 8 -9C7 3 3 13 0 19C-3 13 -7 3 -8 -9Z" fill={C.orange} />
      <Path d="M-7 -4H-2M6.5 -1H2M-4.5 5H-1" strokeWidth={1.6} />
    </>
  );
}

function Broccoli() {
  return (
    <>
      <Path d="M-4 3L-3 17H4L5 3Z" fill={C.leaf} />
      <Ink
        d="M-11 6C-18 5 -18 -5 -11 -6C-11 -14 0 -16 3 -10C10 -14 17 -7 13 -2C18 3 13 8 8 6C4 9 -6 9 -11 6Z"
        fill={C.green}
      />
      <Path d="M-6 -3C-5 -6 -2 -6 -1 -4M5 -2C6 -4 8 -4 9 -2" strokeWidth={1.6} />
    </>
  );
}

/** An ear of grain on a stem; 0,0 is the foot of the stem. */
function Wheat() {
  return (
    <>
      <Path d="M0 0C1 -14 0 -28 0 -44" />
      {[-18, -26, -34].map((y) => (
        <G key={y}>
          <Path
            d={`M0 ${y}C-9 ${y - 1} -9 ${y - 8} -7 ${y - 10}C-2 ${y - 8} 0 ${y - 5} 0 ${y}Z`}
            fill={C.yellow}
          />
          <Path
            d={`M0 ${y}C9 ${y - 1} 9 ${y - 8} 7 ${y - 10}C2 ${y - 8} 0 ${y - 5} 0 ${y}Z`}
            fill={C.yellow}
          />
        </G>
      ))}
      <Path d="M0 -42C-4 -46 -3 -52 0 -54C3 -52 4 -46 0 -42Z" fill={C.yellow} />
    </>
  );
}

/** A wall tap; water leaves it at 0,0. */
function Tap() {
  return (
    <>
      <Path d="M-40 -24H-12C-2 -24 5 -18 5 -8V-3H-5V-8C-5 -12 -8 -14 -12 -14H-40Z" fill={C.white} />
      <Path d="M-20 -24V-30M-28 -31H-12" strokeWidth={3} />
      <Path d="M-40 -28V-10" strokeWidth={3} />
    </>
  );
}

function Water({ h }: { h: number }) {
  return (
    <>
      <Path d={`M-4 0H4L5 ${h}H-5Z`} fill={C.water} stroke="none" />
      <Path
        d={`M-4 2C-3 ${h * 0.4} -5 ${h * 0.6} -4.5 ${h}M4 2C5 ${h * 0.4} 3 ${h * 0.6} 4.5 ${h}`}
        strokeWidth={1.6}
      />
    </>
  );
}

function Phone({ screen }: { screen: string }) {
  return (
    <>
      <Path
        d="M-11 -21H11C13 -21 14 -20 14 -18V18C14 20 13 21 11 21H-11C-13 21 -14 20 -14 18V-18C-14 -20 -13 -21 -11 -21Z"
        fill={C.white}
      />
      <Path d="M-10 -16H10V13H-10Z" fill={screen} strokeWidth={1.4} />
      <Path d="M-2 17H2" />
    </>
  );
}

function Drop({ fill }: { fill: string }) {
  return <Ink d="M0 -12C5 -5 8 -1 8 4A8 8 0 0 1 -8 4C-8 -1 -5 -5 0 -12Z" fill={fill} />;
}

/** Seen from the side, wings up, about to bite. */
function Mosquito() {
  return (
    <>
      <Path d="M-2 -5C-12 -14 -10 -24 -4 -26C2 -22 4 -12 -2 -5Z" fill={C.white} fillOpacity={0.8} />
      <Path d="M1 -5C2 -17 10 -23 16 -22C17 -15 10 -7 1 -5Z" fill={C.white} fillOpacity={0.8} />
      <Path d="M2 -4C10 -5 22 1 27 8C18 9 7 5 1 2Z" fill={C.white} />
      <Path d="M9 -3L7 4M15 -1L13 6.5M20.5 2.5L19 8" />
      <Path d={loop(-3, -1, 6.5, 5)} fill={C.purple} />
      <Path d={loop(-12, 2, 4)} fill={C.red} />
      <Path d="M-15 5L-23 13" />
      <Path d="M-5 4L-10 11L-8 19M-1 4L-1 12L3 19M4 3L9 11L15 17" strokeWidth={1.5} />
    </>
  );
}

/** Someone asleep in bed; 0,0 is the middle of the floor under it. */
function Bed({ cover }: { cover: string }) {
  return (
    <>
      <Path d="M-50 0V-38M50 0V-22M-50 -8H50" strokeWidth={3} />
      <Path d="M-48 -8V-18H48V-8Z" fill={C.white} />
      <Path d="M-46 -18C-48 -29 -22 -31 -21 -18Z" fill={C.white} />
      <At x={-31} y={-29} r={-14}>
        <Face r={9.5} sleepy />
      </At>
      <Path
        d="M-22 -10C-24 -24 -16 -30 -6 -31C8 -33 14 -26 26 -27C38 -28 48 -24 48 -10Z"
        fill={cover}
      />
      <Path d="M-12 -24C-9 -18 -9 -14 -10 -11M22 -23C24 -19 24 -15 23 -12" strokeWidth={1.6} />
    </>
  );
}

function Zzz() {
  return (
    <>
      <Path d="M0 0H6L0 7H6" />
      <Path d="M11 -12H19L11 -3H19" />
      <Path d="M24 -27H34L24 -16H34" />
    </>
  );
}

function Heart({ fill = C.red }: { fill?: string }) {
  return (
    <Ink
      d="M0 13C-9 6 -15 0 -14 -7C-13 -14 -4 -15 0 -7C4 -15 13 -14 14 -7C15 0 9 6 0 13Z"
      fill={fill}
    />
  );
}

const GROUND = 'M14 91C50 89 90 92 128 90C168 88.5 200 91.5 226 90';

// ---------------------------------------------------------------- one scene per tip

const SCENES: Record<string, () => ReactNode> = {
  // A bowl of vegetables with grain and fruit beside it.
  fiber_foods: () => (
    <>
      <Path d={GROUND} />
      <At x={40} y={90} r={-8}>
        <Wheat />
      </At>
      <At x={56} y={90} r={8} s={0.86}>
        <Wheat />
      </At>
      <At x={98} y={44} r={-24}>
        <Broccoli />
      </At>
      <At x={122} y={38} r={6}>
        <Carrot />
      </At>
      <At x={145} y={43} r={10}>
        <Apple />
      </At>
      <Path d="M76 52H164C162 76 148 89 120 89C92 89 78 76 76 52Z" fill={C.white} />
      <Path d="M86 62C90 72 96 78 103 81" stroke={C.blue} strokeWidth={3} />
      <At x={190} y={79} s={0.9}>
        <Apple />
      </At>
      <At x={212} y={80} s={0.75} r={12}>
        <Broccoli />
      </At>
    </>
  ),

  // Eyes leave the laptop for a tree far away.
  screen_break: () => (
    <>
      <Path d="M26 45H74V76H26Z" fill={C.white} />
      <Path d="M31 50H69V71H31Z" fill={C.blue} strokeWidth={1.4} />
      <Path d="M18 83L26 76H74L82 83Z" fill={C.white} />
      <Path d="M37 57H55M37 63H49" stroke={C.white} />
      <At x={118} y={42}>
        <Path d="M-24 2C-14 -15 14 -15 24 2C14 16 -14 16 -24 2Z" fill={C.white} />
        <Circle cx={7} cy={1} r={9} fill={C.green} />
        <Circle cx={9.5} cy={1} r={3.5} fill="currentColor" />
        <Path d="M-18 -10L-22 -15M-7 -15L-9 -21M7 -15L9 -21M18 -10L22 -15" />
      </At>
      <Path d="M149 42H176" strokeDasharray="1 6" strokeWidth={2.6} />
      <Path d="M176 36L183 42L176 48" />
      <Path d="M160 90C176 76 214 72 232 88Z" fill={C.leaf} />
      <Path d="M206 78V56" strokeWidth={4} />
      <Ink
        d="M194 58C184 55 187 42 195 42C194 30 212 27 216 38C226 38 228 54 217 58C210 62 201 62 194 58Z"
        fill={C.green}
      />
    </>
  ),

  // Out under the sun by day, and the moon waiting at the other end of the arc.
  sunlight: () => (
    <>
      <Path d="M12 91C48 72 92 78 120 84C152 90 196 74 230 91Z" fill={C.leaf} />
      <At x={44} y={34}>
        <Sun r={14} />
      </At>
      <Path d="M72 24C100 6 146 6 172 22" strokeDasharray="1 6.5" strokeWidth={2.6} />
      <Path d="M166 13L174 23L161 25" />
      <At x={197} y={36} s={0.95}>
        <Moon />
      </At>
      <Star x={219} y={21} />
      <Star x={222} y={48} s={0.7} />
      <Path d="M115 66L111 85M123 66L128 86" strokeWidth={3} />
      <Path d="M111 50L97 38M127 50L141 38" strokeWidth={3} />
      <Path d="M110 47C114 44 124 44 128 47L127 68H111Z" fill={C.orange} />
      <At x={119} y={34}>
        <Face r={9.5} />
      </At>
    </>
  ),

  // The capsule does nothing to the cold virus; with a prescription it is fine.
  antibiotic_viral: () => (
    <>
      <At x={42} y={50} s={1.2}>
        <Virus fill={C.purple} />
      </At>
      <At x={100} y={52} r={-28} s={1.2}>
        <Capsule />
      </At>
      <Path d="M77 40L71 35M74 52H67M77 63L71 68" />
      <Cross x={117} y={30} />
      <Path d="M143 18C142 40 144 62 143 84" strokeDasharray="1 7" strokeWidth={2.4} />
      <At x={186} y={50} r={4}>
        <Ink d="M-22 -34H14L24 -24V34H-22Z" fill={C.white} />
        <Path d="M14 -34V-24H24" />
        <Path d="M-11 -26V-14M-17 -20H-5" stroke={C.bad} strokeWidth={3} />
        <Path d="M-14 -4H14M-14 5H10M-14 14H2" />
        <Path d="M2 26C5 18 8 30 11 23C13 19 15 25 18 23" strokeWidth={1.6} />
      </At>
      <Tick x={211} y={24} />
    </>
  ),

  // One tablet at its time, never two together.
  no_double_dose: () => (
    <>
      <At x={54} y={52}>
        <Ink d={loop(0, 0, 27)} fill={C.white} />
        <Path d="M0 -21V-18M21 0H18M0 21V18M-21 0H-18" />
        <Path d="M0 -12V0L9 6" strokeWidth={2.6} />
        <Path d="M-19 -26C-25 -27 -30 -21 -28 -16M19 -26C25 -27 30 -21 28 -16" />
      </At>
      <At x={114} y={53}>
        <Tablet r={14} />
      </At>
      <Tick x={128} y={34} />
      <Path d="M147 20C146 42 148 64 147 86" strokeDasharray="1 7" strokeWidth={2.4} />
      <At x={178} y={56}>
        <Tablet r={14} />
      </At>
      <At x={203} y={51}>
        <Tablet r={14} />
      </At>
      <Cross x={219} y={30} />
    </>
  ),

  // A rainbow that ends in fruit and vegetables of its own colours.
  eat_rainbow: () => (
    <>
      {[
        [64, C.red],
        [56, C.orange],
        [48, C.yellow],
        [40, C.green],
        [32, C.purple],
      ].map(([r, c]) => (
        <Path
          key={c}
          d={`M${120 - Number(r)} 80A${r} ${r} 0 0 1 ${120 + Number(r)} 80`}
          stroke={String(c)}
          strokeWidth={8}
          strokeLinecap="butt"
        />
      ))}
      <Path d="M52 80A68 68 0 0 1 188 80M92 80A28 28 0 0 1 148 80" />
      <At x={46} y={76} s={1.1}>
        <Apple />
      </At>
      <At x={76} y={71} r={14}>
        <Carrot />
      </At>
      <At x={166} y={72} s={1.1}>
        <Broccoli />
      </At>
      <At x={199} y={70}>
        <Path d="M0 -10C0 -15 2 -18 5 -20" />
        <Path d="M1 -13C-5 -20 -11 -18 -13 -16C-9 -10 -3 -10 1 -13Z" fill={C.leaf} />
        {[
          [-8, -5],
          [1, -6],
          [10, -5],
          [-4, 3],
          [6, 3],
          [1, 11],
        ].map(([x, y]) => (
          <Path key={`${x}${y}`} d={loop(x!, y!, 5.5)} fill={C.purple} />
        ))}
      </At>
      <At x={120} y={76} s={0.95}>
        <Face r={11} />
      </At>
    </>
  ),

  // Up from the chair and off for a brisk walk; the heart likes it.
  move_more: () => (
    <>
      <Path d={GROUND} />
      <Path d="M30 34C29 48 31 56 31 66H58V90M31 66V90" strokeWidth={3} />
      <Path d="M31 60H58V67H31Z" fill={C.blue} />
      <Path d="M66 60C76 44 86 42 95 46" strokeDasharray="1 6" strokeWidth={2.6} />
      <At x={124} y={0}>
        <Path d="M-1 58L-13 72L-22 84M1 58L13 70L14 88" strokeWidth={3.2} />
        <Path d="M-22 84L-27 80M14 88H21" strokeWidth={3.2} />
        <Path d="M-5 40L-17 48L-22 41M7 40L14 51L24 46" strokeWidth={3} />
        <Path d="M-7 35C-3 31 7 31 11 35L7 60H-6Z" fill={C.green} />
        <At x={5} y={21}>
          <Face r={9.5} />
        </At>
      </At>
      <Path d="M84 58H92M80 68H90M86 78H93" strokeWidth={1.8} />
      <At x={192} y={42} s={1.35}>
        <Heart />
      </At>
      <Path d="M172 43H183L187 34L194 53L199 43H212" stroke={C.white} strokeWidth={2.4} />
      <Path d="M167 26L162 21M217 26L222 21" />
    </>
  ),

  // Sitting still, eyes closed, with the breath curling away.
  deep_breath: () => (
    <>
      <Path d="M76 90C104 94 138 94 164 90" />
      <Path
        d="M98 74C82 78 80 88 92 89C104 90 112 86 120 84C128 86 136 90 148 89C160 88 158 78 142 74Z"
        fill={C.blue}
      />
      <Path d="M107 52L93 64L89 76M133 52L147 64L151 76" strokeWidth={3} />
      <Path d="M106 49C111 44 129 44 134 49L131 78H109Z" fill={C.orange} />
      <At x={120} y={30}>
        <Face r={12.5} sleepy />
      </At>
      <Path d="M152 34C166 26 176 42 190 34C200 28 199 16 190 17C184 18 185 26 191 25" />
      <Path d="M158 50C172 44 182 58 198 50C210 44 217 52 211 57C207 60 203 56 206 53" />
      <Path d="M88 34C74 26 64 42 50 34C40 28 41 16 50 17C56 18 55 26 49 25" />
      <Path d="M82 50C68 44 58 58 42 50C30 44 23 52 29 57C33 60 37 56 34 53" />
      <Path d="M34 80C36 70 46 69 50 71C49 79 42 83 34 80ZM34 80L44 75" fill={C.leaf} />
      <Path d="M206 80C204 70 194 69 190 71C191 79 198 83 206 80ZM206 80L196 75" fill={C.leaf} />
    </>
  ),

  // A full night in bed.
  sleep: () => (
    <>
      <Path d={GROUND} />
      <At x={112} y={90} s={1.12}>
        <Bed cover={C.purple} />
      </At>
      <At x={94} y={46} s={0.95}>
        <Zzz />
      </At>
      <At x={196} y={34} s={1.25}>
        <Moon />
      </At>
      <Star x={160} y={20} />
      <Star x={222} y={20} s={0.8} />
      <Star x={66} y={18} s={0.8} />
      <Star x={176} y={50} s={0.7} />
      <At x={30} y={42}>
        <Ink d={loop(0, 0, 14)} fill={C.white} />
        <Path d="M0 -8V0L-6 4" />
      </At>
    </>
  ),

  // Right for a fever; too much hurts the liver.
  paracetamol: () => (
    <>
      <At x={40} y={50} r={-8}>
        <Ink d="M-20 -32H20V32H-20Z" fill={C.white} />
        {[-20, 0, 20].map((y) => (
          <G key={y}>
            <Path d={loop(-9, y, 6.5)} fill={C.water} />
            <Path d={loop(9, y, 6.5)} fill={y === 20 ? C.white : C.water} />
          </G>
        ))}
      </At>
      <At x={92} y={50} r={24}>
        <Path d="M-5 14V-28A5 5 0 0 1 5 -28V14A10 10 0 1 1 -5 14Z" fill={C.white} />
        <Circle cx={0} cy={22} r={6} fill={C.red} stroke="none" />
        <Path d="M0 18V-12" stroke={C.red} strokeWidth={3.5} />
        <Path d="M9 -24H13M9 -15H13M9 -6H13" strokeWidth={1.6} />
      </At>
      <Tick x={112} y={72} />
      <Path d="M132 18C131 40 133 62 132 84" strokeDasharray="1 7" strokeWidth={2.4} />
      <Ink
        d="M148 46C150 28 178 26 196 31C212 35 226 36 224 44C221 55 204 52 196 62C188 74 176 82 163 78C150 74 146 60 148 46Z"
        fill={C.red}
      />
      <Path d="M190 32C187 42 189 52 196 61M160 40C157 44 156 49 157 54" />
      <Warning x={211} y={70} s={1.15} />
    </>
  ),

  // The fever line comes down, and that is where the warning sign stands.
  dengue_days: () => (
    <>
      <At x={40} y={50} s={1.2}>
        <Mosquito />
      </At>
      <Path d="M88 14V84H194" />
      <Path d="M140 18V80H188V18Z" fill={C.yellow} fillOpacity={0.45} stroke="none" />
      <Path d="M88 34H91M88 50H91M88 66H91M106 84V81M124 84V81M142 84V81M160 84V81M178 84V81" />
      <Path
        d="M93 70C99 66 101 34 108 29C116 24 124 33 132 28C142 24 146 56 158 62C168 66 176 64 188 66"
        stroke={C.bad}
        strokeWidth={3.2}
      />
      <Warning x={167} y={38} s={1.2} />
      <At x={216} y={68}>
        <Path d="M-14 -20H14V22H-14Z" fill={C.white} />
        <Path d="M0 -15V-3M-6 -9H6" stroke={C.bad} strokeWidth={3} />
        <Path d="M-5 22V8H5V22" fill={C.water} />
      </At>
    </>
  ),

  // Germs that have learned to shield themselves; the capsules bounce off.
  antibiotic_resistance: () => (
    <>
      <At x={44} y={32} r={18}>
        <Capsule fill={C.blue} />
      </At>
      <At x={38} y={70} r={-24}>
        <Capsule fill={C.orange} />
      </At>
      <Path d="M68 38L84 42M62 62L82 56" strokeDasharray="1 5.5" strokeWidth={2.6} />
      <Path d="M92 28L87 22M89 50H82M93 72L88 78" />
      <Ink
        d="M118 18C126 22 133 23 140 23C141 48 136 68 118 80C100 68 95 48 96 23C103 23 110 22 118 18Z"
        fill={C.white}
      />
      <Path d="M118 26C124 29 128 30 132 30C132 48 129 61 118 70Z" fill={C.blue} stroke="none" />
      <At x={182} y={30} s={1.05}>
        <Germ fill={C.green} happy={false} />
      </At>
      <At x={206} y={62} s={1.05}>
        <Germ fill={C.purple} happy={false} />
      </At>
      <At x={164} y={74} s={0.85}>
        <Germ fill={C.red} happy={false} />
      </At>
    </>
  ),

  // Face, arm, speech, time: the four signs in order.
  stroke_fast: () => (
    <>
      <At x={32} y={50}>
        <Path d={loop(0, 0, 21, 23)} fill={C.skin} />
        <Path
          d="M-21 -3C-23 -19 -12 -27 0 -27C13 -27 23 -18 21 -3C17 -8 15 -12 13 -16C4 -11 -8 -11 -14 -16C-15 -11 -17 -7 -21 -3Z"
          fill="currentColor"
        />
        <Path d="M-8 -2V-1.800M5 1C7 3 10 3 12 1.5" strokeWidth={2.6} />
        <Path d="M-9 10C-4 12 3 10 11 17" strokeWidth={2.6} />
        <Path d="M26 2V14M23 11L26 15L29 11" stroke={C.bad} />
      </At>
      <At x={94} y={0}>
        <Path d="M-5 70V89M5 70V89" strokeWidth={3} />
        <Path d="M-9 48L-22 42L-25 27" strokeWidth={3} />
        <Path d="M9 48L18 58L18 72" strokeWidth={3} />
        <Path d="M-10 46C-5 42 5 42 10 46L8 72H-8Z" fill={C.green} />
        <At x={0} y={31}>
          <Face r={10} />
        </At>
        <Path d="M27 56V70M24 67L27 71L30 67" stroke={C.bad} />
      </At>
      <At x={154} y={46}>
        <Ink
          d="M-22 -20C-12 -25 14 -25 22 -19C27 -10 27 8 21 14C14 18 2 18 -6 17L-17 28L-15 15C-26 12 -27 -12 -22 -20Z"
          fill={C.white}
        />
        <Path d="M-15 -8C-11 -15 -8 -1 -4 -8C0 -15 2 -1 6 -8C9 -13 12 -5 15 -8M-13 5C-9 -1 -6 11 -2 5C2 0 5 9 9 4" />
      </At>
      <At x={209} y={52} s={1.15}>
        <Phone screen={C.water} />
        <At x={0} y={-2} s={0.6}>
          <Path
            d="M-9 -12C-13 -9 -12 -1 -5 6C2 13 10 14 13 9L7 3L2 5C-1 3 -4 0 -5 -3L-3 -7Z"
            fill={C.bad}
            stroke={C.bad}
          />
        </At>
      </At>
      <Path d="M189 34C185 38 184 43 185 48M229 34C233 38 234 43 233 48" />
    </>
  ),

  // The hand belongs under the tap, not under ice.
  burn_no_ice: () => (
    <>
      <At x={74} y={38}>
        <Water h={26} />
        <Tap />
      </At>
      <Path
        d="M18 68C30 62 46 60 58 62L94 63C101 64 101 71 94 71L104 72C110 73 109 80 103 80L72 84C54 87 36 85 18 84Z"
        fill={C.skin}
      />
      <Path d="M94 71H80M103 80H84" strokeWidth={1.6} />
      <Circle cx={66} cy={71} r={5} fill={C.red} stroke="none" />
      <Path d="M66 88L64 93M78 88L80 93M88 87L92 91" stroke={C.blue} />
      <Tick x={116} y={50} />
      <Path d="M140 18C139 40 141 62 140 84" strokeDasharray="1 7" strokeWidth={2.4} />
      <At x={176} y={66} r={-6}>
        <Path d="M-15 -8L-5 -15H17L9 -8Z" fill={C.white} />
        <Path d="M9 -8L17 -15V7L9 15Z" fill={C.blue} />
        <Path d="M-15 -8H9V15H-15Z" fill={C.water} />
        <Path d="M-9 -2V5M-4 -2V1" stroke={C.white} />
      </At>
      <At x={201} y={44} r={10} s={0.9}>
        <Path d="M-15 -8L-5 -15H17L9 -8Z" fill={C.white} />
        <Path d="M9 -8L17 -15V7L9 15Z" fill={C.blue} />
        <Path d="M-15 -8H9V15H-15Z" fill={C.water} />
        <Path d="M-9 -2V5M-4 -2V1" stroke={C.white} />
      </At>
      <Cross x={220} y={24} />
    </>
  ),

  // Swallow it whole with water; leave the mortar alone.
  no_crush: () => (
    <>
      <At x={46} y={54}>
        <Path d="M-17 -30L-12 32H12L17 -30Z" fill={C.white} fillOpacity={0.85} />
        <Path d="M-15.5 -14C-8 -18 4 -10 15.5 -14L12 32H-12Z" fill={C.water} />
      </At>
      <At x={88} y={64}>
        <Tablet r={14} />
      </At>
      <Tick x={104} y={44} />
      <Path d="M128 18C127 40 129 62 128 84" strokeDasharray="1 7" strokeWidth={2.4} />
      <At x={178} y={0}>
        <Path d="M8 52L24 16C26 11 34 14 32 20L18 54Z" fill={C.orange} />
        <Path d="M-14 47C-8 40 2 40 8 47" fill={C.white} />
        <Path
          d="M-28 48H28C28 68 18 78 10 80L14 88H-14L-10 80C-18 78 -28 68 -28 48Z"
          fill={C.white}
        />
        <Path d="M-19 56C-18 64 -14 69 -10 72" stroke={C.blue} strokeWidth={3} />
        <Path d="M-22 40L-26 34M-10 34L-12 27M-32 42L-38 40" />
      </At>
      <Cross x={218} y={42} />
    </>
  ),

  // The mosquito comes round again; only the first of four types is covered.
  dengue_again: () => (
    <>
      <At x={54} y={50}>
        <Path d="M-30 -22A37 37 0 0 1 35 -14M30 23A37 37 0 0 1 -35 14" strokeWidth={2.4} />
        <Path d="M36 -25L35.5 -13L24 -16M-36 25L-35.5 13L-24 16" strokeWidth={2.4} />
        <At x={0} y={3} s={0.9}>
          <Mosquito />
        </At>
      </At>
      <At x={128} y={50} s={0.85}>
        <Ink
          d="M0 -32C9 -27 17 -26 25 -26C26 3 20 24 0 36C-20 24 -26 3 -25 -26C-17 -26 -9 -27 0 -32Z"
          fill={C.white}
        />
        <Virus fill={C.green} />
      </At>
      <Tick x={149} y={76} />
      <At x={181} y={30} s={0.9}>
        <Virus fill={C.red} />
      </At>
      <At x={218} y={44} s={0.9}>
        <Virus fill={C.orange} />
      </At>
      <At x={188} y={72} s={0.9}>
        <Virus fill={C.purple} />
      </At>
    </>
  ),

  // Feeling fine, yet a drop of blood on the meter tells.
  silent_diabetes: () => (
    <>
      <Path d="M22 91C22 72 34 67 50 67C66 67 78 72 78 91Z" fill={C.blue} />
      <Path d="M43 60V68C46 72 54 72 57 68V60Z" fill={C.skin} />
      <At x={50} y={44}>
        <Face r={20} />
      </At>
      <Path
        d="M80 32C88 28 94 30 97 35M84 44C90 42 95 44 98 48"
        strokeDasharray="1 5.5"
        strokeWidth={2.6}
      />
      <At x={122} y={46} s={1.45}>
        <Drop fill={C.red} />
      </At>
      <Path d="M118 46C117 50 118 53 120 55" stroke={C.white} />
      <Path d="M140 50H152M147 45L153 50L147 55" />
      <At x={190} y={50}>
        <Path d="M-5 24H5V40H-5Z" fill={C.white} />
        <Ink
          d="M-20 -36H20C25 -36 27 -33 27 -28V14C27 24 18 28 0 28C-18 28 -27 24 -27 14V-28C-27 -33 -25 -36 -20 -36Z"
          fill={C.white}
        />
        <Path d="M-19 -28H19V4H-19Z" fill={C.water} />
        <Path
          d="M-12 0V-7M-4 0V-12M4 0V-18M12 0V-23"
          stroke={C.bad}
          strokeWidth={4}
          strokeLinecap="butt"
        />
        <Circle cx={0} cy={15} r={5} fill={C.green} />
      </At>
    </>
  ),

  // A stomach full of cheerful germs, fed with fibre.
  gut_ecosystem: () => (
    <>
      <At x={30} y={84} r={10} s={0.95}>
        <Wheat />
      </At>
      <At x={62} y={66} s={0.9} r={-12}>
        <Broccoli />
      </At>
      <Path d="M76 42C84 34 92 33 99 36" strokeDasharray="1 5.5" strokeWidth={2.6} />
      <Path d="M94 29L101 37L91 40" />
      <Ink
        d="M122 6C122 18 124 24 132 25C150 8 196 10 200 42C203 72 172 92 142 88C128 86 122 80 116 84C112 87 111 90 111 93H98C98 80 104 72 114 70C124 68 126 60 122 50C116 38 109 24 109 6"
        fill="#FFC2B8"
      />
      <At x={160} y={34} s={0.72} r={-10}>
        <Germ fill={C.green} />
      </At>
      <At x={180} y={55} s={0.72} r={14}>
        <Germ fill={C.yellow} />
      </At>
      <At x={146} y={58} s={0.62}>
        <Virus fill={C.blue} face={false} />
        <Path d="M-5 -2.500V-2.400M5 -2.500V-2.400M-4 2.500C-2 5.5 2 5.5 4 2.5" />
      </At>
      <At x={158} y={76} s={0.62} r={-6}>
        <Germ fill={C.purple} />
      </At>
      <At x={219} y={30} s={0.7}>
        <Heart />
      </At>
      <Star x={216} y={62} s={0.9} />
    </>
  ),

  // Vegetables under running water.
  pesticide_wash: () => (
    <>
      <At x={122} y={34}>
        <Water h={34} />
        <Tap />
      </At>
      <At x={94} y={60} r={-22}>
        <Broccoli />
      </At>
      <At x={148} y={58} r={8}>
        <Apple />
      </At>
      <At x={170} y={56} r={14} s={0.9}>
        <Carrot />
      </At>
      <Path d="M108 62C112 56 116 60 121 58C127 60 132 56 136 62L134 70H110Z" fill={C.leaf} />
      <Path d="M66 66H190C188 82 178 91 162 91H94C78 91 68 82 66 66Z" fill={C.white} />
      <Path
        d="M76 75C86 71 94 79 104 75C114 71 122 79 132 75C142 71 150 79 160 75C168 72 174 77 180 75"
        stroke={C.blue}
        strokeWidth={2.6}
      />
      <Path d="M104 48L98 44M140 44L146 39M108 38L104 33" stroke={C.blue} />
      <Circle cx={204} cy={54} r={5} fill={C.water} />
      <Circle cx={214} cy={40} r={3.5} fill={C.water} />
      <Circle cx={50} cy={56} r={4.5} fill={C.water} />
      <Circle cx={40} cy={42} r={3} fill={C.water} />
    </>
  ),

  // The glowing phone stays out of bed.
  blue_light: () => (
    <>
      <Path d={GROUND} />
      <At x={42} y={50} r={-8} s={1.2}>
        <Phone screen={C.blue} />
      </At>
      <Path
        d="M70 34L78 30M72 48H81M70 62L78 66M14 38L7 35M13 52H5M16 66L9 70"
        stroke={C.blue}
        strokeWidth={3}
      />
      <Cross x={60} y={22} />
      <At x={156} y={90} s={1.06}>
        <Bed cover={C.green} />
      </At>
      <At x={138} y={46} s={0.85}>
        <Zzz />
      </At>
      <At x={206} y={28}>
        <Moon />
      </At>
      <Star x={186} y={46} s={0.8} />
      <Star x={104} y={22} s={0.9} />
    </>
  ),
};

/** The tip's drawing at the given size; nothing for a tip that has none yet. */
export function TipSketch({
  id,
  ink,
  width,
  height,
}: {
  id: string;
  ink: string;
  width: number;
  height: number;
}) {
  const scene = SCENES[id];
  if (!scene || width <= 0 || height <= 0) return null;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${SHEET_W} ${SHEET_H}`} color={ink}>
      <G stroke={ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none">
        {scene()}
      </G>
    </Svg>
  );
}
