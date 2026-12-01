import { render, screen, fireEvent } from '@testing-library/react';
import { AppProvider } from '../contexts/AppContext';
import FileUpload from './FileUpload';

function renderUpload() {
  return render(
    <AppProvider>
      <FileUpload />
    </AppProvider>
  );
}

function chooseFile(name, type = '') {
  const file = new File(['content'], name, { type });
  fireEvent.change(document.getElementById('file-upload'), { target: { files: [file] } });
}

function enterAdminKey(key) {
  fireEvent.change(screen.getByLabelText('Admin key'), { target: { value: key } });
}

beforeEach(() => {
  global.fetch = jest.fn();
  sessionStorage.clear();
});

test('rejects file types the backend cannot read', () => {
  renderUpload();
  chooseFile('rates.xlsx');

  expect(screen.getByRole('alert')).toHaveTextContent('Please upload a PDF, DOCX, TXT, CSV or JSON file');
});

test('accepts a CSV even when the browser labels it as Excel', () => {
  renderUpload();
  chooseFile('rates.csv', 'application/vnd.ms-excel');

  expect(screen.getByText('rates.csv')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('asks for the admin key before uploading', () => {
  renderUpload();
  chooseFile('faq.json', 'application/json');
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

  expect(screen.getByRole('alert')).toHaveTextContent('Enter the admin key');
  expect(fetch).not.toHaveBeenCalled();
});

test('shows the reason when the server rejects the upload', async () => {
  fetch.mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({ detail: 'A valid admin key is needed to add documents.' }),
  });
  renderUpload();
  enterAdminKey('wrong');
  chooseFile('faq.json', 'application/json');
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('A valid admin key is needed to add documents.');
  expect(fetch.mock.calls[0][1].headers).toEqual({ 'X-API-Key': 'wrong' });
});

test('confirms when the document was added', async () => {
  fetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ file_id: 'abc', filename: 'faq.json', size: 7, status: 'added' }),
  });
  renderUpload();
  enterAdminKey('right');
  chooseFile('faq.json', 'application/json');
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

  expect(await screen.findByRole('status')).toHaveTextContent('faq.json was added to the knowledge base.');
});
