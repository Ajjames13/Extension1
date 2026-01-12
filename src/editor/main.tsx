import React from 'react';
import ReactDOM from 'react-dom/client';
// Now we import UP one level (..) to src, then DOWN to components
import { VideoEditor } from '../components/editor/VideoEditor'; 
import '../shared/app.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <VideoEditor />
  </React.StrictMode>
);
