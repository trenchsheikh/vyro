import React from 'react';import {createRoot} from 'react-dom/client';import App from './App.jsx';import './styles.css';if(location.hostname==='vyro-lyart.vercel.app'){
  location.replace('https://veyrochat.com/'+location.search+location.hash)
}else createRoot(document.getElementById('root')).render(<App/>);
import './theme.css'
import './games.css'
import './tournaments.css'
import './intro.css'

import './finish.css'
import './profile.css'
