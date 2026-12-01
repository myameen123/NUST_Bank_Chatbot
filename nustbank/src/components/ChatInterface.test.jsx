import { render, screen, fireEvent } from '@testing-library/react';
import { AppProvider } from '../contexts/AppContext';
import ChatInterface from './ChatInterface';

function reply(answer, sources = []) {
  return Promise.resolve({ ok: true, status: 200, json: async () => ({ answer, sources }) });
}

function ask(question) {
  fireEvent.change(screen.getByLabelText('Your question'), { target: { value: question } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

function sentBody(callIndex) {
  return JSON.parse(fetch.mock.calls[callIndex][1].body);
}

beforeEach(() => {
  global.fetch = jest.fn();
});

test('shows the answer with its sources', async () => {
  fetch.mockReturnValueOnce(reply('NAA is a savings and current account.', ['gpt_qa.json']));
  render(<AppProvider><ChatInterface /></AppProvider>);

  ask('What is NAA?');

  expect(await screen.findByText('NAA is a savings and current account.')).toBeInTheDocument();
  expect(screen.getByText('Sources: gpt_qa.json')).toBeInTheDocument();
});

test('sends earlier messages as history with follow-up questions', async () => {
  fetch
    .mockReturnValueOnce(reply('NAA is a savings and current account.'))
    .mockReturnValueOnce(reply('It pays 20.50% a year.'));
  render(<AppProvider><ChatInterface /></AppProvider>);

  ask('What is NAA?');
  await screen.findByText('NAA is a savings and current account.');
  ask('What does it pay?');
  await screen.findByText('It pays 20.50% a year.');

  expect(sentBody(0)).toEqual({ query: 'What is NAA?', history: [] });
  expect(sentBody(1)).toEqual({
    query: 'What does it pay?',
    history: [
      { role: 'user', content: 'What is NAA?' },
      { role: 'assistant', content: 'NAA is a savings and current account.' },
    ],
  });
});

test('shows an error message when the request fails', async () => {
  fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  render(<AppProvider><ChatInterface /></AppProvider>);

  ask('Hi');

  expect(await screen.findByText('Sorry, I encountered an error. Please try again.')).toBeInTheDocument();
});
