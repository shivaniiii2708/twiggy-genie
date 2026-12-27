import { useEffect, useRef, useState } from 'react';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

const ORDER_STAGES = [
  { key: 'PLACED', label: 'Placed', icon: '🧾' },
  { key: 'ACCEPTED', label: 'Accepted', icon: '👨‍🍳' },
  { key: 'PREPARING', label: 'Cooking', icon: '🔥' },
  { key: 'OUT_FOR_DELIVERY', label: 'On Way', icon: '🛵' },
  { key: 'DELIVERED', label: 'Delivered', icon: '🎉' },
];

const CUISINE_EMOJI = {
  'South Indian': '🥘',
  'North Indian': '🍛',
  Biryani: '🍲',
  Chinese: '🥡',
  Italian: '🍕',
  'Street Food': '🧆',
  Continental: '🥗',
  Mughlai: '🍖',
};

function Tilt3DCard({ children, className = '', onClick }) {
  const handleMouseMove = (e) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - y) * 11;
    const ry = (x - 0.5) * 11;
    el.style.setProperty('--rx', `\${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`); el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${(y * 100).toFixed(1)}\%`); };  const handleMouseLeave = (e) => { const el = e.currentTarget; el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); el.style.setProperty('--gx', '50\%'); el.style.setProperty('--gy', '50\%'); };  return ( <div className={`tilt-3d ${className}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
    >
      <div className="tilt-glare" />
      {children}
    </div>
  );
}

function FormattedMessage({ text }) {
  if (!text) return null;
  const lines = text.split('\n');

  const renderInline = (str) => {
    const parts = str.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={idx} className="inline-code">
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div>
      {lines.map((line, i) => (
        <div key={i} className="formatted-line">
          {renderInline(line)}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('twiggy_token') || '');
  const [displayName, setDisplayName] = useState(
    () => localStorage.getItem('twiggy_user_name') || 'Private Diner'
  );
  const [profile, setProfile] = use
