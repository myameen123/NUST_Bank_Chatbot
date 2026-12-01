import React, { useRef, useState } from 'react';
import { useApp } from '../contexts/AppContext';
import '../styles/FileUpload.css';

// Keep in step with ALLOWED_EXTENSIONS and MAX_UPLOAD_BYTES in Rag_Part.ipynb
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt', '.csv', '.json'];
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ADMIN_KEY_STORAGE = 'nustbank-admin-key';

function getExtension(filename) {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot).toLowerCase();
}

function describeResult(result) {
  if (result.status === 'added') {
    return `${result.filename} was added to the knowledge base.`;
  }
  if (result.status === 'already_exists') {
    return `${result.filename} is already in the knowledge base.`;
  }
  return `${result.filename}: ${result.status}`;
}

function FileUpload() {
  const { uploadFile, isLoading } = useApp();
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem(ADMIN_KEY_STORAGE) || '');
  const fileInputRef = useRef(null);

  const handleAdminKeyChange = (event) => {
    setAdminKey(event.target.value);
    sessionStorage.setItem(ADMIN_KEY_STORAGE, event.target.value);
  };

  const handleFileSelect = (event) => {
    const file = event.target.files[0];
    setUploadResult(null);
    if (file) {
      // Check the extension, not file.type: browsers report types inconsistently
      // (on Windows a .csv often arrives as application/vnd.ms-excel)
      if (!ALLOWED_EXTENSIONS.includes(getExtension(file.name))) {
        setUploadError('Please upload a PDF, DOCX, TXT, CSV or JSON file');
        setSelectedFile(null);
        return;
      }

      // Check file size (10MB limit)
      if (file.size > MAX_FILE_BYTES) {
        setUploadError('File size should be less than 10MB');
        setSelectedFile(null);
        return;
      }

      setSelectedFile(file);
      setUploadError(null);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) return;

    if (!adminKey.trim()) {
      setUploadError('Enter the admin key that the backend notebook printed');
      return;
    }

    setUploadError(null);
    setUploadResult(null);
    setUploadProgress(0);
    try {
      const result = await uploadFile(selectedFile, adminKey.trim());
      setUploadResult(describeResult(result));
      setSelectedFile(null);
      // Clear the input so picking the same file again still registers
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setUploadProgress(100);
      // Reset progress after a delay
      setTimeout(() => setUploadProgress(0), 1000);
    } catch (error) {
      setUploadError(error.message || 'Failed to upload file. Please try again.');
    }
  };

  return (
    <div className="file-upload-container">
      <div className="upload-section">
        <h2>Upload Banking Documents</h2>
        <div className="upload-box">
          <label className="admin-key-field">
            <span>Admin key</span>
            <input
              type="password"
              value={adminKey}
              onChange={handleAdminKeyChange}
              placeholder="Printed by the backend notebook"
              autoComplete="off"
            />
          </label>
          <input
            ref={fileInputRef}
            type="file"
            id="file-upload"
            onChange={handleFileSelect}
            disabled={isLoading}
            accept={ALLOWED_EXTENSIONS.join(',')}
            style={{ display: 'none' }}
          />
          <div className="upload-controls">
            <label htmlFor="file-upload" className="upload-button">
              {isLoading ? 'Uploading...' : 'Choose File'}
            </label>
            {selectedFile && (
              <button
                className="upload-submit-button"
                onClick={handleUpload}
                disabled={isLoading}
              >
                Upload
              </button>
            )}
          </div>

          {selectedFile && (
            <div className="selected-file">
              <span className="file-name">{selectedFile.name}</span>
              <span className="file-size">
                ({(selectedFile.size / 1024 / 1024).toFixed(2)} MB)
              </span>
            </div>
          )}

          {uploadError && (
            <div className="error-message" role="alert">{uploadError}</div>
          )}

          {uploadResult && (
            <div className="success-message" role="status">{uploadResult}</div>
          )}

          {uploadProgress > 0 && (
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: `${uploadProgress}%` }}
              ></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default FileUpload;
