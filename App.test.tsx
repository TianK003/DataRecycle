import { render, screen } from '@testing-library/react-native';
import App from './App';

it('shows the app name', async () => {
  await render(<App />);
  expect(screen.getByText('DataRecycle')).toBeTruthy();
});
