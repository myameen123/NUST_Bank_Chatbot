import api from './api';

function jsonResponse(body, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

beforeEach(() => {
  global.fetch = jest.fn();
});

test('sendMessage posts the question and history to the backend', async () => {
  fetch.mockReturnValue(jsonResponse({ answer: 'Hello', sources: ['gpt_qa.json'] }));
  const history = [{ role: 'user', content: 'Hi' }];

  const result = await api.sendMessage('What is NAA?', history);

  expect(fetch).toHaveBeenCalledWith('http://localhost:8000/chat', expect.objectContaining({ method: 'POST' }));
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ query: 'What is NAA?', history });
  expect(result).toEqual({ response: 'Hello', sources: ['gpt_qa.json'] });
});

test('addDocument sends the admin key', async () => {
  fetch.mockReturnValue(jsonResponse({ file_id: 'abc', filename: 'faq.json', size: 10, status: 'added' }));

  const result = await api.addDocument(new FormData(), 'secret-key');

  expect(fetch.mock.calls[0][0]).toBe('http://localhost:8000/vector-db/add-document');
  expect(fetch.mock.calls[0][1].headers).toEqual({ 'X-API-Key': 'secret-key' });
  expect(result.status).toBe('added');
});

test("errors carry the server's reason", async () => {
  fetch.mockReturnValue(jsonResponse({ detail: 'A valid admin key is needed to add documents.' }, 401));

  await expect(api.addDocument(new FormData(), 'wrong')).rejects.toThrow('A valid admin key is needed to add documents.');
});

test('says so when the server cannot be reached', async () => {
  fetch.mockRejectedValue(new TypeError('Failed to fetch'));

  await expect(api.sendMessage('Hi')).rejects.toThrow("Couldn't reach the server at http://localhost:8000");
});
