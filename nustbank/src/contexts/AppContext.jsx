// src/contexts/AppContext.jsx
import React, { createContext, useState, useContext } from 'react';
import api from '../services/api';

const AppContext = createContext();

export function AppProvider({ children }) {
  const [isLoading, setIsLoading] = useState(false);
  // Kept here rather than in the chat component, so the conversation survives
  // switching between the Assistant and Documents tabs
  const [chatMessages, setChatMessages] = useState([]);

  // Upload a file. Resolves with the server's result ({ filename, status, ... });
  // throws an Error explaining what went wrong if it fails.
  const uploadFile = async (file, adminKey) => {
    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      return await api.addDocument(formData, adminKey);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppContext.Provider
      value={{
        isLoading,
        uploadFile,
        chatMessages,
        setChatMessages,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
