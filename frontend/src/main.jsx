import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import './styles.css';

// HashRouter: page URLs look like  .../index.html#/listings/123
// Why not BrowserRouter? On S3 every path must be a real file. A refresh on
// "/listings/123" would ask S3 for a file that does not exist -> 404.
// With a hash, S3 always serves index.html and React reads the part after #.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </HashRouter>
  </React.StrictMode>,
);
