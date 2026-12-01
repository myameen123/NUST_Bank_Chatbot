import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

test('opens on the chat and keeps the conversation when switching tabs', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ answer: 'Hello from NUST Bank', sources: [] }),
  });
  render(<App />);

  expect(screen.getByText('Welcome to NUST Bank Assistant')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'Hi' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('Hello from NUST Bank')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'Documents' }));
  expect(screen.getByText('Upload Banking Documents')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'Banking Assistant' }));
  expect(screen.getByText('Hello from NUST Bank')).toBeInTheDocument();
});
