import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AppProvider } from './contexts/AppContext';
import Layout from './components/Layout/Layout';
import FilesPage from './pages/FilesPage';
import ChatPage from './pages/ChatPage';
import './styles/global.css';

function App() {
  return (
    <AppProvider>
      <Router>
        <Layout>
          <Routes>
            <Route path="/" element={<ChatPage />} />
            <Route path="/files" element={<FilesPage />} />
            <Route path="*" element={<ChatPage />} />
          </Routes>
        </Layout>
      </Router>
    </AppProvider>
  );
}

export default App;