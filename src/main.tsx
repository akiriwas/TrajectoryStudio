import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import { bootstrapTrajectoryStudio } from './state/bootstrap';
import { App } from './App';
import './styles/index.css';

bootstrapTrajectoryStudio();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
