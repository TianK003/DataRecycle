import { Path, Rect } from 'react-native-svg';
import { useMoves, type Move } from '../../hooks/useMoves';
import { colors } from '../../theme';
import { Block, Drawing, LoopAtWork, range, type SceneProps } from './scenery';

const DOWNLOAD: readonly Move[] = [[1, 1300], [0, 1300]];
const UPLOAD: readonly Move[] = [[1, 1700], [0, 1700]];
const DESK = 188;

/** White bars show download speed, yellow ones upload speed. */
const BARS = [
  { height: 60, low: 0.55, high: 1 },
  { height: 84, low: 1, high: 0.5 },
  { height: 48, low: 1, high: 0.6 },
  { height: 72, low: 0.5, high: 1 },
  { height: 88, low: 0.6, high: 1 },
];

/** Loop measures the speed of the connection and keeps a chart of it. */
export function ProfessorScene(props: SceneProps) {
  const { frame, busy } = props;
  const download = useMoves(busy ? DOWNLOAD : null);
  const upload = useMoves(busy ? UPLOAD : null);
  const { left, right, bottom } = frame;

  return (
    <>
      <Drawing frame={frame} x={16} y={8} width={222} height={140}>
        <Rect width={222} height={140} rx={7} fill="#9A6B4B" />
        <Rect x={9} y={9} width={204} height={122} fill="#2F6B5A" />
        <Path d="M26 20 V116 H176" stroke="#DDEFE7" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Rect x={20} y={131} width={46} height={6} rx={3} fill="#FFFFFF" />
        <Rect x={72} y={131} width={18} height={6} rx={3} fill={colors.sun} />
      </Drawing>
      {BARS.map(({ height, low, high }, i) => (
        <Block
          key={height}
          frame={frame}
          x={52 + i * 27}
          y={122 - height}
          width={17}
          height={height}
          round={3}
          color={i % 2 === 0 ? '#FFFFFF' : colors.sun}
          moving={{ transformOrigin: ['50%', '100%', 0], transform: [{ scaleY: range(i % 2 === 0 ? download : upload, low, high) }] }}
        />
      ))}
      <Block frame={frame} x={left} y={DESK - 6} width={right - left} height={bottom - DESK + 6} color="#C2925A" />
      <Block frame={frame} x={left} y={DESK - 6} width={right - left} height={7} color="#A87A47" />
      <Drawing frame={frame} x={36} y={DESK - 38} width={84} height={34}>
        <Rect y={4} width={16} height={30} rx={2} fill={colors.coral} />
        <Rect x={18} y={10} width={13} height={24} rx={2} fill="#4A5575" />
        <Rect x={33} width={18} height={34} rx={2} fill={colors.mintDark} />
        <Rect x={53} y={8} width={12} height={26} rx={2} fill={colors.sun} />
      </Drawing>
      <LoopAtWork {...props} cause="science" x={202} y={20} size={176} />
    </>
  );
}
