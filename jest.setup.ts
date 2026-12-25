/**
 * An error that is only logged fails the test: react-native-svg logs broken drawings and leaves them out. This runs before
 * any import, because it keeps the console.error that it finds then.
 */
const logged: unknown[][] = [];
console.error = (...details: unknown[]) => void logged.push(details);

afterEach(() => {
  expect(logged.splice(0)).toEqual([]);
});
