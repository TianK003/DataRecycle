import { Circle, Path, Rect } from 'react-native-svg';
import { useMoves, type Motion, type Move } from '../../hooks/useMoves';
import { colors } from '../../theme';
import { Block, Drawing, follow, LoopAtWork, range, type Frame, type SceneProps } from './scenery';

const SWELL: readonly Move[] = [[1, 4600]];
const RIPPLE: readonly Move[] = [[1, 6400]];
const BOB: readonly Move[] = [[1, 2400], [0, 2400]];
const CROSSING: readonly Move[] = [[1, 13_000]];

/** The waves repeat after this many units, so jumping back is invisible. */
const REPEAT = 80;
const WALL_WIDTH = 62;
const BEACH_WIDTH = 72;
const BOTTLES = [0, 1 / 3, 2 / 3];

/** Messages in bottles get past a wall, with Loop on guard. */
export function LifeguardScene(props: SceneProps) {
  const { frame, busy, calm } = props;
  const swell = useMoves(calm ? SWELL : null, true);
  const ripple = useMoves(calm ? RIPPLE : null, true);
  const bob = useMoves(calm ? BOB : null);
  const crossing = useMoves(busy ? CROSSING : null, true);
  const { unit, left, right, bottom } = frame;
  const drift = [{ translateY: range(bob, -3 * unit, 4 * unit) }];

  return (
    <>
      <Block frame={frame} x={right - 68} y={18} width={44} height={44} round={22} color={colors.sun} />
      <Drawing frame={frame} x={left + 82} y={18} width={60} height={44} moving={{ transform: drift }}>
        <Cloud />
      </Drawing>
      <Drawing frame={frame} x={right - 132} y={52} width={60} height={44} moving={{ transform: drift }}>
        <Cloud />
      </Drawing>
      <Sea frame={frame} y={134} color="#9CCBEE" motion={ripple} />
      <LoopAtWork {...props} cause="relay" x={107} y={12} size={176} moving={{ transform: drift }} />
      <Sea frame={frame} y={172} color="#7FB5E3" motion={swell} />
      {props.phase === 'giving' &&
        BOTTLES.map((ahead, i) => (
          <Drawing
            key={ahead}
            frame={frame}
            x={0}
            y={190}
            width={84}
            height={40}
            moving={{
              transform: [
                { translateX: follow(crossing, [[0, (left - 30) * unit], [1, (right - 40) * unit]], ahead) },
                { translateY: range(bob, (i - 1) * 3 * unit, (1 - i) * 3 * unit) },
              ],
            }}
          >
            <Bottle />
          </Drawing>
        ))}
      <Sea frame={frame} y={212} color="#5F9BD3" motion={ripple} />
      <Drawing frame={frame} x={right - BEACH_WIDTH} y={84} width={BEACH_WIDTH + 2} height={bottom - 84}>
        <Path d={`M0 ${bottom - 84} Q8 60 74 44 V${bottom - 84} Z`} fill="#F6D9A0" />
        <Path d="M46 74 V10" stroke="#9A6B4B" strokeWidth="5" strokeLinecap="round" />
        <Path d="M46 11 L20 21 L46 32 Z" fill={colors.coral} />
      </Drawing>
      <Wall frame={frame} />
    </>
  );
}

/** Water from here to the bottom of the room, with waves that move to the left. */
function Sea({ frame, y, color, motion }: { frame: Frame; y: number; color: string; motion: Motion }) {
  const width = frame.right - frame.left + REPEAT;
  const crests = Array.from({ length: Math.ceil(width / REPEAT) }, () => 'q20 -9 40 0 t40 0').join(' ');
  return (
    <>
      <Drawing
        frame={frame}
        x={frame.left}
        y={y}
        width={width}
        height={14}
        moving={{ transform: [{ translateX: range(motion, 0, -REPEAT * frame.unit) }] }}
      >
        <Path d={`M0 14 V7 ${crests} V14 Z`} fill={color} />
      </Drawing>
      {/* Overlaps the waves a little, so that no line shows between them. */}
      <Block frame={frame} x={frame.left} y={y + 13} width={width} height={frame.bottom - y - 13} color={color} />
    </>
  );
}

const Cloud = () => <Path d="M14 42 a15 15 0 0 1 3 -29 a19 19 0 0 1 33 -1 a16 16 0 0 1 -2 30 Z" fill="#FFFFFF" />;

const Bottle = () => (
  <>
    <Path
      d="M12 14 L48 9 Q54 8 59 13 L73 11 L75 23 L61 25 Q57 31 51 32 L15 36 Q8 37 7 30 L6 22 Q6 15 12 14 Z"
      fill="#BFE8D2"
      stroke="#4FA583"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <Path d="M14 18 L43 14 L45 28 L16 32 Z" fill="#FFFFFF" />
    <Path d="M20 26 L36 23.500" stroke={colors.coral} strokeWidth="3.500" strokeLinecap="round" />
    <Rect x="72" y="9" width="9" height="13" rx="2" fill="#9A6B4B" transform="rotate(-8 76 15)" />
  </>
);

const BRICK = { width: 34, height: 17 };

function Wall({ frame }: { frame: Frame }) {
  const top = 66;
  const height = frame.bottom - top;
  let joints = '';
  for (let row = 0; 12 + row * BRICK.height < height; row++) {
    const y = 12 + row * BRICK.height;
    joints += `M0 ${y} h${WALL_WIDTH} `;
    for (let x = row % 2 ? 17 : 34; x < WALL_WIDTH; x += BRICK.width) joints += `M${x} ${y} v${BRICK.height} `;
  }
  return (
    <Drawing frame={frame} x={frame.left} y={top} width={WALL_WIDTH} height={height}>
      <Path d={`M0 0 H14 V8 H24 V0 H38 V8 H48 V0 H62 V${height} H0 Z`} fill="#8792AC" />
      <Path d={joints} stroke="#6E7995" strokeWidth="2.500" />
      {/* The gate that the bottles come out of. */}
      <Circle cx={42} cy={132} r={20} fill="#4B5678" />
      <Rect x={22} y={132} width={40} height={height - 132} fill="#4B5678" />
    </Drawing>
  );
}
