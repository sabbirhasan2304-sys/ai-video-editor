import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {connect, set} from './store';
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/900.css';
import './styles.css';
import './pro.css';

connect();
if (new URLSearchParams(location.search).get('follow') === '1') set({follow: true});
createRoot(document.getElementById('root')!).render(<App />);
