import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { installImperialBridge } from './bridge/imperialBridge';
import { useEditorStore } from './store/editorStore';
import './index.css';

// Must run before any component touches window.imperialEditor.
installImperialBridge();

// Automated end-to-end tests (apps/desktop/_e2e-video-editor.js) load the page with ?e2e=1 to drive the store.
if (new URLSearchParams(window.location.search).has('e2e')) {
  (window as unknown as { __siEditorStore?: typeof useEditorStore }).__siEditorStore = useEditorStore;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
