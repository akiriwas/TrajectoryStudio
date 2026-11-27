import React from 'react';
import ReactDOM from 'react-dom/client';
import 'katex/dist/katex.min.css';
import { bootstrapTrajectoryStudio } from './state/bootstrap';
import { App } from './App';
import { ReferencePage } from './ui/reference/ReferencePage';
import './styles/index.css';

const isReferenceView =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('view') === 'reference';

if (isReferenceView) {
  document.documentElement.classList.add('reference-scroll');
} else {
  bootstrapTrajectoryStudio();
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isReferenceView ? <ReferencePage /> : <App />}
  </React.StrictMode>
);
