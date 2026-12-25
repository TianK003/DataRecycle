import { Rect } from 'react-native-svg';
import { useMoves, type Move } from '../../hooks/useMoves';
import { colors } from '../../theme';
import { Block, Book, Drawing, follow, LoopAtWork, type SceneProps } from './scenery';

const HANDING_OUT: readonly Move[] = [[1, 6000]];
const FLOOR = 236;

/** Where each book flies to, and where it lies while nobody asks for it. Left and right take turns. */
const BOOKS = [
  { color: colors.coral, x: -160, y: -74, turn: '-12deg', shelf: [3, 206] },
  { color: colors.sky, x: 172, y: -84, turn: '12deg', shelf: [336, 206] },
  { color: colors.mintDark, x: -170, y: 12, turn: '-9deg', shelf: [6, 177] },
  { color: colors.sun, x: 178, y: -6, turn: '9deg', shelf: [340, 177] },
] as const;
/** The middle of Loop, where the books come from. */
const FROM = { x: 152, y: 96 };

/** Loop sits on a pile of books and hands out others. */
export function BookwormScene(props: SceneProps) {
  const { frame, busy } = props;
  const flight = useMoves(busy ? HANDING_OUT : null, true);
  const { unit, left, right, bottom } = frame;

  return (
    <>
      <Block frame={frame} x={56} y={-8} width={236} height={236} round={118} color="#FFECE6" />
      {BOOKS.map(({ color, x, y, turn, shelf }, i) => {
        const ahead = i / BOOKS.length;
        // The keys differ, so that a book on the shelf is a new view: Android keeps the last animated place and opacity of
        // a view, even once it is no longer animated.
        return props.phase === 'giving' ? (
          <Drawing
            key={`flying ${color}`}
            testID="book"
            frame={frame}
            x={FROM.x}
            y={FROM.y}
            width={44}
            height={30}
            moving={{
              opacity: follow(flight, [[0, 0], [0.12, 1], [0.82, 1], [1, 0]], ahead),
              transform: [
                { translateX: follow(flight, [[0, x * 0.35 * unit], [1, x * unit]], ahead) },
                { translateY: follow(flight, [[0, y * 0.35 * unit], [1, y * unit]], ahead) },
                { rotate: turn },
                { scale: 1.2 },
              ],
            }}
          >
            <Book color={color} />
          </Drawing>
        ) : (
          <Drawing key={`lying ${color}`} testID="book" frame={frame} x={shelf[0]} y={shelf[1]} width={44} height={30}>
            <Book color={color} />
          </Drawing>
        );
      })}
      <Block frame={frame} x={left} y={FLOOR} width={right - left} height={bottom - FLOOR} color="#E9A99C" />
      <Pile frame={frame} x={70} y={209} color={colors.skyDark} />
      <Pile frame={frame} x={54} y={182} color={colors.sun} flip />
      <LoopAtWork {...props} cause="library" x={86} y={10} size={176} />
    </>
  );
}

/** A thick book lying flat, 254 by 27. */
function Pile({ flip = false, color, ...place }: Pick<SceneProps, 'frame'> & { x: number; y: number; color: string; flip?: boolean }) {
  return (
    <Drawing {...place} width={254} height={27}>
      <Rect width={254} height={27} rx={5} fill={color} />
      <Rect x={flip ? 0 : 10} y={5.5} width={244} height={16} fill="#FFFFFF" />
    </Drawing>
  );
}
