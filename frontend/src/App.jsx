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

const CITY_NODES_3D = [
  { name: 'Bengaluru', lat: -0.35, lon: 0.2 },
  { name: 'Chennai', lat: -0.38, lon: 0.85 },
  { name: 'Hyderabad', lat: -0.05, lon: 0.45 },
  { name: 'Mumbai', lat: 0.12, lon: -0.55 },
  { name: 'Pune', lat: 0.02, lon: -0.35 },
  { name: 'Delhi', lat: 0.65, lon: 0.15 },
];

const MCP_SATELLITES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

function Genie3DGlobe({ activeCity = 'Bengaluru', activeOrder = null, lastTools = [] }) {
  const canvasRef = useRef(null);
  const rotRef = useRef({ x: 0.28, y: 0.4, vx: 0, vy: 0.006, dragging: false, lx: 0, ly: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animId;
    let tick = 0;

    const project = (x, y, z, rx, ry, cx, cy) => {
      const y1 = y * Math.cos(rx) - z * Math.sin(rx);
      const z1 = y * Math.sin(rx) + z * Math.cos(rx);
      const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
      const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
      const fov = 330;
      const scale = fov / (fov + z2 + 230);
      return { px: cx + x2 * scale, py: cy + y1 * scale, z: z2, scale };
    };

    const render = () => {
      tick += 0.03;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2 + 4;
      const R = Math.min(w, h) * 0.31;

      ctx.clearRect(0, 0, w, h);

      const st = rotRef.current;
      if (!st.dragging) {
        st.y += st.vy;
        st.x += (0.26 - st.x) * 0.02;
      }

      // Soft 3D Core Sphere Glow
      const coreGrad = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.25, R * 0.1, cx, cy, R * 1.15);
      coreGrad.addColorStop(0, 'rgba(255, 138, 80, 0.22)');
      coreGrad.addColorStop(0.65, 'rgba(255, 87, 34, 0.08)');
      coreGrad.addColorStop(1, 'rgba(255, 87, 34, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // 3D Latitude Rings
      for (let latIdx = -2; latIdx <= 2; latIdx++) {
        const phi = (latIdx / 3) * (Math.PI / 2);
        const rRing = Math.cos(phi) * R;
        const yRing = Math.sin(phi) * R;
        ctx.beginPath();
        for (let i = 0; i <= 48; i++) {
          const theta = (i / 48) * Math.PI * 2;
          const p = project(Math.cos(theta) * rRing, yRing, Math.sin(theta) * rRing, st.x, st.y, cx, cy);
          if (i === 0) ctx.moveTo(p.px, p.py);
          else ctx.lineTo(p.px, p.py);
        }
        ctx.strokeStyle = latIdx === 0 ? 'rgba(255, 87, 34, 0.34)' : 'rgba(97, 107, 130, 0.16)';
        ctx.lineWidth = latIdx === 0 ? 1.5 : 1;
        ctx.stroke();
      }

      // 3D Longitude Meridians
      for (let lonIdx = 0; lonIdx < 6; lonIdx++) {
        const lon = (lonIdx / 6) * Math.PI;
        ctx.beginPath();
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          const x = Math.cos(a) * Math.cos(lon) * R;
          const y = Math.sin(a) * R;
          const z = Math.cos(a) * Math.sin(lon) * R;
          const p = project(x, y, z, st.x, st.y, cx, cy);
          if (i === 0) ctx.moveTo(p.px, p.py);
          else ctx.lineTo(p.px, p.py);
        }
        ctx.strokeStyle = 'rgba(97, 107, 130, 0.15)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 3D City Beacons on Globe
      let activeCityPt = null;
      CITY_NODES_3D.forEach((c) => {
        const x = Math.cos(c.lat) * Math.cos(c.lon) * R;
        const y = -Math.sin(c.lat) * R;
        const z = Math.cos(c.lat) * Math.sin(c.lon) * R;
        const p = project(x, y, z, st.x, st.y, cx, cy);
        const isCurrent = c.name.toLowerCase() === activeCity.toLowerCase();
        if (isCurrent) activeCityPt = { x, y, z, p };

        const front = p.z < 15;
        ctx.beginPath();
        ctx.arc(p.px, p.py, (isCurrent ? 5.2 : 3) * p.scale, 0, Math.PI * 2);
        ctx.fillStyle = isCurrent
          ? '#ff5722'
          : front
          ? 'rgba(20, 24, 36, 0.55)'
          : 'rgba(20, 24, 36, 0.18)';
        ctx.fill();

        if (isCurrent) {
          const pulseR = (8 + Math.sin(tick * 2.5) * 4) * p.scale;
          ctx.beginPath();
          ctx.arc(p.px, p.py, pulseR, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 87, 34, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.font = '700 11px Inter, sans-serif';
          ctx.fillStyle = '#141824';
          ctx.fillText(`📍 ${c.name}`, p.px + 8, p.py + 4);
        }
      });

      // 3D Parabolic Delivery Route Arc when an order is active
      if (activeOrder && activeOrder.status !== 'CANCELLED' && activeCityPt) {
        const start3D = { x: activeCityPt.x * 0.7 - 28, y: activeCityPt.y - 22, z: activeCityPt.z + 24 };
        const end3D = { x: activeCityPt.x, y: activeCityPt.y, z: activeCityPt.z };
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const lift = Math.sin(t * Math.PI) * 32;
          const ax = start3D.x + (end3D.x - start3D.x) * t;
          const ay = start3D.y + (end3D.y - start3D.y) * t - lift;
          const az = start3D.z + (end3D.z - start3D.z) * t + lift * 0.4;
          const ap = project(ax, ay, az, st.x, st.y, cx, cy);
          if (i === 0) ctx.moveTo(ap.px, ap.py);
          else ctx.lineTo(ap.px, ap.py);
        }
        ctx.strokeStyle = '#12945a';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        const stageMap = { PLACED: 0.15, ACCEPTED: 0.35, PREPARING: 0.55, OUT_FOR_DELIVERY: 0.8, DELIVERED: 1 };
        const prog = stageMap[activeOrder.status] ?? 0.5;
        const lift = Math.sin(prog * Math.PI) * 32;
        const sx = start3D.x + (end3D.x - start3D.x) * prog;
        const sy = start3D.y + (end3D.y - start3D.y) * prog - lift;
        const sz = start3D.z + (end3D.z - start3D.z) * prog + lift * 0.4;
        const sp = project(sx, sy, sz, st.x, st.y, cx, cy);
        ctx.font = '14px sans-serif';
        ctx.fillText('🛵', sp.px - 7, sp.py + 5);
      }

      // 8 Orbiting 3D MCP Tool Satellites
      const orbitR = R * 1.48;
      MCP_SATELLITES.forEach((toolName, idx) => {
        const angle = (idx / MCP_SATELLITES.length) * Math.PI * 2 + tick * 0.45;
        const ox = Math.cos(angle) * orbitR;
        const oy = Math.sin(angle * 2) * 14;
        const oz = Math.sin(angle) * orbitR;
        const op = project(ox, oy, oz, st.x * 0.6, st.y * 0.3, cx, cy);
        const isActiveTool = lastTools.includes(toolName);

        ctx.beginPath();
        ctx.arc(op.px, op.py, (isActiveTool ? 5 : 3.2) * op.scale, 0, Math.PI * 2);
        ctx.fillStyle = isActiveTool ? '#16a34a' : op.z < 0 ? '#2563eb' : 'rgba(37, 99, 235, 0.35)';
        ctx.fill();

        if (isActiveTool && op.z < 20) {
          ctx.font = '700 9.5px monospace';
          ctx.fillStyle = '#15803d';
          ctx.fillText(toolName, op.px + 6, op.py + 3);
        }
      });

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [activeCity, activeOrder, lastTools]);

  return (
    <div className="stage-card-3d" style={{ marginBottom: 0 }}>
      <div className="section-head-3d">
        <span>🌐 3D Spatial Route & MCP Radar</span>
        <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>Drag 360°</span>
      </div>
      <div style={{ position: 'relative', height: 185, background: 'radial-gradient(circle at 50% 45%, #ffffff, #f3f6fc)' }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', cursor: 'grab', touchAction: 'none' }}
          onPointerDown={(e) => {
            rotRef.current.dragging = true;
            rotRef.current.lx = e.clientX;
            rotRef.current.ly = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!rotRef.current.dragging) return;
            const dx = e.clientX - rotRef.current.lx;
            const dy = e.clientY - rotRef.current.ly;
            rotRef.current.y += dx * 0.012;
            rotRef.current.x = Math.max(-1.1, Math.min(1.1, rotRef.current.x + dy * 0.012));
            rotRef.current.lx = e.clientX;
            rotRef.current.ly = e.clientY;
          }}
          onPointerUp={() => {
            rotRef.current.dragging = false;
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: 8,
            left: 12,
            right: 12,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 10.5,
            fontWeight: 700,
            color: 'var(--muted)',
            pointerEvents: 'none',
          }}
        >
          <span>🔵 8 MCP Satellites</span>
          <span>🟠 {activeCity} Hub</span>
          <span>{activeOrder && activeOrder.status !== 'CANCELLED' ? '🛵 Route Active' : '✨ Interactive 3D'}</span>
        </div>
      </div>
    </div>
  );
}

function Tilt3DCard({ children, className = '', onClick }) {
  const handleMouseMove = (e) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - y) * 11;
    const ry = (x - 0.5) * 11;
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  };

  const handleMouseLeave = (e) => {
    const el = e.currentTarget;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--gx', '50%');
    el.style.setProperty('--gy', '50%');
  };

  return (
    <div
      className={`tilt-3d ${className}`}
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
  const [profile, setProfile] = useState(null);
  const [serverStatus, setServerStatus] = useState('connecting');
  const [activeTab, setActiveTab] = useState('chat');
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Vanakkam! I am **Twiggy Genie** — your private AI food concierge. Tap the mic to speak or type in English / Hinglish, or open **3D Menu Explorer** for allergen-safe dishes!',
      toolCalls: [],
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [cart, setCart] = useState(null);
  const [orders, setOrders] = useState([]);
  const [recs, setRecs] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [selectedRestMenu, setSelectedRestMenu] = useState(null);
  const [cuisineFilter, setCuisineFilter] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [listening, setListening] = useState(false);
  const [interimSpeech, setInterimSpeech] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [voiceSpeak, setVoiceSpeak] = useState(true);
  const recognitionRef = useRef(null);

  const [editForm, setEditForm] = useState({
    name: localStorage.getItem('twiggy_user_name') || 'Private Diner',
    city: 'Bengaluru',
    diet: 'veg',
    allergens: 'peanut',
    budget: 500,
  });

  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function mintPrivateToken(prefs = {}) {
    const res = await fetch(`${API_BASE}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diet: prefs.diet || 'veg',
        allergens: prefs.allergens || ['peanut'],
        city: prefs.city || 'Bengaluru',
        budget: prefs.budget || 500,
      }),
    });
    if (!res.ok) throw new Error('Could not initialize private session');
    const data = await res.json();
    localStorage.setItem('twiggy_token', data.token);
    setToken(data.token);
    return data.token;
  }

  async function bootstrapSession(attempt = 1) {
    setServerStatus('connecting');
    try {
      let activeToken = localStorage.getItem('twiggy_token') || token;
      if (!activeToken) {
        activeToken = await mintPrivateToken();
      }
      const ok = await refreshAll(activeToken);
      if (!ok) {
        const freshToken = await mintPrivateToken();
        await refreshAll(freshToken);
      }
      setServerStatus('live');
    } catch {
      if (attempt < 7) {
        setTimeout(() => bootstrapSession(attempt + 1), 4500);
      } else {
        setServerStatus('error');
      }
    }
  }

  useEffect(() => {
    bootstrapSession(1);
  }, []);

  useEffect(() => {
    if (!token) return;
    const timer = setInterval(() => {
      fetchOrders(token);
    }, 6000);
    return () => clearInterval(timer);
  }, [token]);

  async function refreshAll(activeToken) {
    const headers = { Authorization: `Bearer ${activeToken}` };
    const [meRes, cartRes, ordRes, recRes, restRes] = await Promise.all([
      fetch(`${API_BASE}/api/auth/me`, { headers }),
      fetch(`${API_BASE}/api/cart`, { headers }),
      fetch(`${API_BASE}/api/orders`, { headers }),
      fetch(`${API_BASE}/api/recommendations`, { headers }),
      fetch(`${API_BASE}/api/restaurants`, { headers }),
    ]);

    if (meRes.status === 401) {
      localStorage.removeItem('twiggy_token');
      setToken('');
      return false;
    }

    if (!meRes.ok) throw new Error('Backend warming up');

    const meData = await meRes.json();
    setProfile(meData);
    setEditForm((prev) => ({
      ...prev,
      name: localStorage.getItem('twiggy_user_name') || prev.name,
      city: meData.city,
      diet: meData.diet,
      allergens: (meData.allergens || []).join(', '),
      budget: meData.budget,
    }));
    setCart(await cartRes.json());
    const ordData = await ordRes.json();
    setOrders(ordData.orders || []);
    setRecs(await recRes.json());
    const restData = await restRes.json();
    setRestaurants(restData.restaurants || []);
    return true;
  }

  async function fetchOrders(activeToken) {
    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } catch {
      // Ignore background poll hiccup
    }
  }

  async function openRestaurantMenu(restId) {
    const res = await fetch(`${API_BASE}/api/restaurants/${restId}/menu`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setSelectedRestMenu(await res.json());
    }
  }

  async function quickAddDish(dishId) {
    const res = await fetch(`${API_BASE}/api/cart/add`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dish_id: dishId, quantity: 1 }),
    });
    if (res.ok) {
      setCart(await res.json());
    } else {
      const err = await res.json();
      alert(err.detail || 'Blocked by dietary/allergen guardrail');
    }
  }

  function speakText(text) {
    if (!voiceSpeak || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text
        .replace(/[*`#]/g, '')
        .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
        .slice(0, 320);
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-IN';
      utter.rate = 1.03;
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech synthesis blocked by browser policy
    }
  }

  function stopVoiceInput() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setListening(false);
    setInterimSpeech('');
  }

  function startVoiceInput() {
    setVoiceError('');
    if (listening) {
      stopVoiceInput();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice input works in Chrome or Edge browser.');
      return;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    try {
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let finalTranscript = '';

      recognition.onstart = () => {
        setListening(true);
        setInterimSpeech('');
      };

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interim += piece;
          }
        }
        setInterimSpeech(finalTranscript || interim);
        if (finalTranscript.trim()) {
          setInput(finalTranscript.trim());
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        setInterimSpeech('');
        if (event.error === 'not-allowed') {
          setVoiceError('Mic permission blocked. Click the lock/tune icon in Chrome address bar -> Allow Microphone.');
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech heard. Tap the mic and speak clearly.');
        } else if (event.error !== 'aborted') {
          setVoiceError(`Voice error (${event.error}). Try again or type below.`);
        }
      };

      recognition.onend = () => {
        setListening(false);
        setInterimSpeech('');
        if (finalTranscript.trim()) {
          sendMessage(finalTranscript.trim());
        }
      };

      recognition.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone. Check browser permissions.');
    }
  }

  async function sendMessage(overrideText) {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || sending) return;

    setActiveTab('chat');
    setVoiceError('');
    const historyPayload = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: textToSend, toolCalls: [] },
      { role: 'assistant', content: '', toolCalls: [] },
    ]);
    setInput('');
    setSending(true);

    try {
      let activeToken = token;
      if (!activeToken) {
        activeToken = await mintPrivateToken();
        await refreshAll(activeToken);
      }

      let res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ message: textToSend, history: historyPayload }),
      });

      if (res.status === 401) {
        activeToken = await mintPrivateToken();
        await refreshAll(activeToken);
        res = await fetch(`${API_BASE}/api/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({ message: textToSend, history: historyPayload }),
        });
      }

      if (!res.ok || !res.body) {
        throw new Error(`Server returned ${res.status}`);
      }

      setServerStatus('live');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullReply = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const chunk of lines) {
          if (!chunk.startsWith('data: ')) continue;
          const evt = JSON.parse(chunk.slice(6));

          if (evt.type === 'tool_result') {
            setMessages((prev) => {
              const copy = [...prev];
              const last = { ...copy[copy.length - 1] };
              last.toolCalls = [...(last.toolCalls || []), evt];
              copy[copy.length - 1] = last;
              return copy;
            });
          } else if (evt.type === 'token') {
            fullReply += evt.text;
            setMessages((prev) => {
              const copy = [...prev];
              const last = { ...copy[copy.length - 1] };
              last.content = fullReply;
              copy[copy.length - 1] = last;
              return copy;
            });
          } else if (evt.type === 'cart') {
            setCart(evt.cart);
          } else if (evt.type === 'done') {
            speakText(evt.reply || fullReply);
            await fetchOrders(activeToken);
          }
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = {
          role: 'assistant',
          content: `Render AI Engine is waking up (${err.message}). Wait ~20 seconds and send again.`,
          toolCalls: [],
        };
        return copy;
      });
    } finally {
      setSending(false);
    }
  }

  async function updateQty(dishId, qty) {
    const res = await fetch(`${API_BASE}/api/cart/update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dish_id: dishId, quantity: qty }),
    });
    if (res.ok) setCart(await res.json());
  }

  async function cancelOrder(orderId) {
    const res = await fetch(`${API_BASE}/api/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) await fetchOrders(token);
  }

  async function saveProfile(e) {
    e.preventDefault();
    const cleanName = editForm.name.trim() || 'Private Diner';
    localStorage.setItem('twiggy_user_name', cleanName);
    setDisplayName(cleanName);

    const allergensArr = editForm.allergens
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const res = await fetch(`${API_BASE}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        city: editForm.city,
        diet: editForm.diet,
        allergens: allergensArr,
        budget: Number(editForm.budget),
      }),
    });
    if (res.ok) {
      setShowProfileModal(false);
      setSelectedRestMenu(null);
      await refreshAll(token);
    }
  }

  async function startFreshIsolatedSession() {
    localStorage.removeItem('twiggy_token');
    setCart(null);
    setOrders([]);
    setSelectedRestMenu(null);
    setMessages([
      {
        role: 'assistant',
        content:
          'Started a **new isolated private session** with a fresh Bearer token. Your cart, orders, and guardrails are completely isolated.',
        toolCalls: [],
      },
    ]);
    const freshToken = await mintPrivateToken({
      city: editForm.city,
      diet: editForm.diet,
      allergens: editForm.allergens
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
      budget: Number(editForm.budget) || 500,
    });
    await refreshAll(freshToken);
    setShowProfileModal(false);
  }

  const filteredRestaurants = restaurants.filter((r) =>
    !cuisineFilter
      ? true
      : r.name.toLowerCase().includes(cuisineFilter.toLowerCase()) ||
        r.cuisine.toLowerCase().includes(cuisineFilter.toLowerCase())
  );

  const sessionTag = token ? `#${token.slice(-4).toUpperCase()}` : 'INIT';
  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');
  const recentToolNames = (lastAssistantMsg?.toolCalls || []).map((t) => t.name);
  const activeOrder = orders.find((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED') || orders[0] || null;

  return (
    <div className="app-shell">
      <div className="ambient-3d-bg">
        <div className="blob-3d blob-1" />
        <div className="blob-3d blob-2" />
      </div>

      <header className="topbar-3d">
        <div className="brand-3d">
          <div className="genie-orb-3d">
            <div className="orb-ring" />
            <span>✦</span>
          </div>
          <div className="brand-title">
            <h1>
              Twiggy Genie <span className="mcp-badge-3d">MCP 2.0</span>
            </h1>
            <div className="brand-sub">
              <span className={`status-dot ${serverStatus}`} />
              {serverStatus === 'live'
                ? 'Private Isolated Session • 8 MCP Tools Active'
                : serverStatus === 'connecting'
                ? 'Waking Render AI Engine (~30s)...'
                : 'Backend Offline'}
              {serverStatus === 'error' && (
                <button
                  type="button"
                  className="retry-link-btn"
                  onClick={() => bootstrapSession(1)}
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="profile-bar-3d">
          <div className="private-user-chip" title="Strict Per-User Bearer Token Isolation">
            <span className="lock-icon">🔒</span>
            <div>
              <div className="user-chip-name">{displayName}</div>
              <div className="user-chip-id">Session {sessionTag}</div>
            </div>
          </div>

          {profile && (
            <>
              <span className="pill-3d">📍 {profile.city}</span>
              <span className="pill-3d diet">🥗 {profile.diet.toUpperCase()}</span>
              <span className="pill-3d allergen">
                🛡️ No {profile.allergens?.length ? profile.allergens.join(', ') : 'Allergens'}
              </span>
              <span className="pill-3d">💰 ₹{profile.budget}</span>
            </>
          )}

          <button
            className={`btn-3d-ghost ${voiceSpeak ? 'voice-on' : ''}`}
            onClick={() => {
              if (voiceSpeak && 'speechSynthesis' in window) window.speechSynthesis.cancel();
              setVoiceSpeak((v) => !v);
            }}
            title="Toggle Spoken AI Replies"
          >
            {voiceSpeak ? '🔊 Voice ON' : '🔇 Voice OFF'}
          </button>

          <button className="btn-3d-primary-sm" onClick={() => setShowProfileModal(true)}>
            ⚙️ My Guardrails
          </button>
        </div>
      </header>

      <main className="main-grid-3d">
        <section className="stage-card-3d workspace-panel">
          <div className="workspace-header-3d">
            <div className="tab-switch-3d">
              <button
                className={`tab-btn-3d ${activeTab === 'chat' ? 'active' : ''}`}
                onClick={() => setActiveTab('chat')}
              >
                ✨ Genie AI Concierge
              </button>
              <button
                className={`tab-btn-3d ${activeTab === 'explore' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('explore');
                  setSelectedRestMenu(null);
                }}
              >
                🍽️ 3D Menu Explorer ({restaurants.length})
              </button>
            </div>
            <div className="catalog-pill-3d">120 Restaurants • 3,000 Safe Dishes</div>
          </div>

          {activeTab === 'chat' ? (
            <>
              <div className="suggestion-strip-3d">
                <span className="strip-label">⚡ {recs?.meal_period || 'Smart Prompts'}:</span>
                {recs?.time_suggestion && (
                  <button className="chip-3d" onClick={() => sendMessage(recs.time_suggestion)}>
                    {recs.time_suggestion}
                  </button>
                )}
                <button
                  className="chip-3d"
                  onClick={() => sendMessage('Order something spicy under 300 in 30 minutes')}
                >
                  🌶️ Spicy under ₹300
                </button>
                <button
                  className="chip-3d"
                  onClick={() => sendMessage('Bhai 350 ke andar kuch tasty dinner bhejo')}
                >
                  🇮🇳 Hinglish Dinner
                </button>
              </div>

              {listening && (
                <div className="voice-hud-3d">
                  <div className="voice-waves">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="voice-hud-text">
                    <strong>Listening...</strong>{' '}
                    {interimSpeech || 'Speak your order (e.g., "Order veg biryani under 300")'}
                  </div>
                  <button type="button" className="btn-3d-ghost" onClick={stopVoiceInput}>
                    Stop
                  </button>
                </div>
              )}

              {voiceError && (
                <div className="voice-error-banner">
                  <span>⚠️ {voiceError}</span>
                  <button onClick={() => setVoiceError('')}>✕</button>
                </div>
              )}

              <div className="messages-area-3d">
                {messages.map((m, idx) => {
                  const hasConfirm =
                    m.role === 'assistant' &&
                    idx === messages.length - 1 &&
                    (/CONF-[A-Za-z0-9-]+/i.test(m.content) ||
                      /reply\s+\*?\*?yes\*?\*?\s+to\s+confirm/i.test(m.content));

                  return (
                    <div key={idx} className={`msg-wrap-3d ${m.role}`}>
                      <div className={`avatar-3d ${m.role === 'assistant' ? 'ai' : 'usr'}`}>
                        {m.role === 'assistant' ? '✦' : displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="msg-body-col">
                        {m.toolCalls?.length > 0 && (
                          <div className="tool-trace-3d">
                            {m.toolCalls.map((tc, tIdx) => (
                              <span
                                key={tIdx}
                                className={`tool-badge-3d ${tc.is_error ? 'err' : ''}`}
                                title={JSON.stringify(tc.result)}
                              >
                                ⚙ {tc.name} {tc.is_error ? '✕' : '✓'}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="msg-bubble-3d">
                          {m.content ? (
                            <FormattedMessage text={m.content} />
                          ) : (
                            <span className="thinking-dots">
                              Genie is verifying safe menus & guardrails...
                            </span>
                          )}
                          {hasConfirm && (
                            <div>
                              <button
                                className="btn-confirm-3d"
                                onClick={() => sendMessage('yes')}
                              >
                                ✓ Confirm & Place Order Now
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form
                className="chat-input-bar-3d"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
              >
                <button
                  type="button"
                  className={`mic-btn-3d ${listening ? 'active' : ''}`}
                  onClick={startVoiceInput}
                  title={listening ? 'Stop Voice Listening' : 'Tap to Speak Order'}
                >
                  {listening ? '🛑' : '🎤'}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Speak or type in English / Hinglish... (e.g., 'spicy veg biryani under 300')"
                />
                <button className="btn-send-3d" type="submit" disabled={sending || !input.trim()}>
                  {sending ? 'Thinking...' : 'Send ➤'}
                </button>
              </form>
            </>
          ) : (
            <div className="explore-area-3d">
              {!selectedRestMenu ? (
                <>
                  <div className="explore-toolbar-3d">
                    <input
                      value={cuisineFilter}
                      onChange={(e) => setCuisineFilter(e.target.value)}
                      placeholder={`Filter open restaurants or cuisines in ${profile?.city || 'your city'}...`}
                    />
                  </div>
                  <div className="rest-grid-3d">
                    {filteredRestaurants.map((r, i) => (
                      <Tilt3DCard
                        key={r.id}
                        className="rest-card-3d"
                        onClick={() => openRestaurantMenu(r.id)}
                      >
                        <div className={`rest-banner-3d alt-${i % 3}`}>
                          <div className="rest-emoji-3d">
                            {CUISINE_EMOJI[r.cuisine] || '🍽️'}
                          </div>
                          <span className="rating-badge-3d">★ {r.rating}</span>
                        </div>
                        <div className="rest-info-3d">
                          <div className="rest-name">{r.name}</div>
                          <div className="rest-meta">
                            {r.cuisine} • ~{r.estimated_eta_minutes} mins
                          </div>
                          <div className="rest-meta">
                            {r.matching_safe_dishes_count} safe dishes • Starts ₹{r.starting_price}
                          </div>
                          <div className="rest-footer-3d">
                            <span>Open Safe Menu</span>
                            <span>→</span>
                          </div>
                        </div>
                      </Tilt3DCard>
                    ))}
                  </div>
                </>
              ) : (
                <div>
                  <button
                    className="btn-3d-ghost"
                    style={{ marginBottom: 14 }}
                    onClick={() => setSelectedRestMenu(null)}
                  >
                    ← Back to 3D Restaurants
                  </button>
                  <div className="menu-header-3d">
                    <h2>{selectedRestMenu.restaurant.name}</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {selectedRestMenu.restaurant.cuisine} • ★ {selectedRestMenu.restaurant.rating} •{' '}
                      {selectedRestMenu.restaurant.open_hours}
                    </div>
                  </div>
                  <div className="dish-list-3d">
                    {selectedRestMenu.dishes.map((d) => (
                      <Tilt3DCard
                        key={d.id}
                        className={`dish-card-3d ${!d.safe_for_user ? 'unsafe' : ''}`}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                            <span className={`veg-mark ${d.veg_type}`} />
                            {d.name}{' '}
                            {d.jain_friendly && (
                              <span className="pill-3d diet" style={{ fontSize: 10, padding: '1px 7px' }}>
                                JAIN
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                            ₹{d.price} • {'🌶️'.repeat(d.spice_level)} • ~{d.eta_minutes} mins
                            {d.allergens?.length > 0 && ` • Allergens: ${d.allergens.join(', ')}`}
                          </div>
                          {!d.safe_for_user && (
                            <div style={{ fontSize: 11.5, color: 'var(--red)', marginTop: 4, fontWeight: 600 }}>
                              🛡️ Guardrail Blocked: {d.safety_note}
                            </div>
                          )}
                        </div>
                        <button
                          className="add-dish-btn-3d"
                          disabled={!d.safe_for_user}
                          onClick={() => quickAddDish(d.id)}
                        >
                          {d.safe_for_user ? '+ ADD' : 'Blocked'}
                        </button>
                      </Tilt3DCard>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="side-col-3d">
          <Genie3DGlobe
            activeCity={profile?.city || 'Bengaluru'}
            activeOrder={activeOrder}
            lastTools={recentToolNames}
          />

          <div className="stage-card-3d">
            <div className="section-head-3d">
              <span>🛒 Private Cart</span>
              {cart?.restaurant && <span className="pill-3d">{cart.restaurant.name}</span>}
            </div>
            <div className="section-body">
              {!cart || cart.items.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>
                  Your isolated cart is empty. Use Voice, Genie AI, or 3D Menu Explorer to add safe dishes!
                </p>
              ) : (
                <>
                  <div className="free-deliv-bar-3d">
                    {cart.subtotal >= 500
                      ? '🎉 Free delivery unlocked on this order!'
                      : `Add ₹${Math.round(500 - cart.subtotal)} more for FREE delivery`}
                  </div>

                  {cart.items.map((item) => (
                    <div key={item.dish_id} className="cart-item-3d">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          <span className={`veg-mark ${item.veg_type}`} />
                          {item.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                          ₹{item.unit_price} × {item.quantity} = ₹{item.line_total}
                        </div>
                      </div>
                      <div className="qty-controls-3d">
                        <button
                          className="qty-btn-3d"
                          onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                        >
                          −
                        </button>
                        <span style={{ fontWeight: 800, fontSize: 12.5 }}>{item.quantity}</span>
                        <button
                          className="qty-btn-3d"
                          onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="bill-row">
                    <span>Item Total</span>
                    <span>₹{cart.subtotal}</span>
                  </div>
                  <div className="bill-row">
                    <span>Delivery Fee</span>
                    <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
                  </div>
                  <div className="bill-row">
                    <span>GST & Taxes (5%)</span>
                    <span>₹{cart.taxes}</span>
                  </div>
                  <div className="bill-row total">
                    <span>To Pay (~{cart.eta_minutes}m)</span>
                    <span>₹{cart.total_amount}</span>
                  </div>

                  <button
                    className="btn-send-3d"
                    style={{ width: '100%', marginTop: 12 }}
                    onClick={() => sendMessage('Preview my order')}
                  >
                    Preview & Generate Confirmation ID →
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="stage-card-3d">
            <div className="section-head-3d">
              <span>🛵 3D Live Order Tracker</span>
              <span className="live-pulse-tag">● Live Sync</span>
            </div>
            <div className="section-body">
              {orders.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>
                  No orders in your private session yet.
                </p>
              ) : (
                orders.map((ord) => {
                  const stepIdx = ORDER_STAGES.findIndex((s) => s.key === ord.status);
                  return (
                    <div key={ord.order_id} className="order-card-3d">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{ord.order_id}</strong>
                        <span
                          className={`status-tag-3d ${
                            ord.status === 'DELIVERED'
                              ? 'delivered'
                              : ord.status === 'CANCELLED'
                              ? 'cancelled'
                              : ''
                          }`}
                        >
                          {ord.status.replaceAll('_', ' ')}
                        </span>
                      </div>

                      {ord.status !== 'CANCELLED' && (
                        <div className="iso-tracker-3d">
                          {ORDER_STAGES.map((st, sIdx) => (
                            <div
                              key={st.key}
                              className={`iso-node ${sIdx <= stepIdx ? 'done' : ''} ${
                                sIdx === stepIdx ? 'current' : ''
                              }`}
                            >
                              <div className="iso-orb">{st.icon}</div>
                              <span>{st.label}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
                        ₹{ord.total_amount} • Dynamic ETA ~{ord.eta_minutes} mins
                      </div>
                      {ord.status !== 'DELIVERED' && ord.status !== 'CANCELLED' && (
                        <button className="btn-3d-ghost" onClick={() => cancelOrder(ord.order_id)}>
                          Cancel Order
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </main>

      {showProfileModal && (
        <div className="modal-backdrop-3d" onClick={() => setShowProfileModal(false)}>
          <form className="modal-box-3d" onSubmit={saveProfile} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-3d">
              <h3>🔒 Private Profile & Guardrails</h3>
              <span className="session-pill-mono">Token {sessionTag}</span>
            </div>
            <p className="modal-hint">
              Your profile, cart, and orders are isolated to your private Bearer token session.
            </p>

            <label>Your Display Name</label>
            <input
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              placeholder="Enter your name"
            />

            <label>Delivery City</label>
            <select
              value={editForm.city}
              onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
            >
              <option>Bengaluru</option>
              <option>Mumbai</option>
              <option>Delhi</option>
              <option>Hyderabad</option>
              <option>Chennai</option>
              <option>Pune</option>
            </select>

            <label>Hard-Coded Diet Guardrail</label>
            <select
              value={editForm.diet}
              onChange={(e) => setEditForm({ ...editForm, diet: e.target.value })}
            >
              <option value="veg">Veg (Pure Vegetarian)</option>
              <option value="jain">Jain (No Root Vegetables)</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Veg</option>
            </select>

            <label>Blocked Allergens (comma-separated)</label>
            <input
              value={editForm.allergens}
              onChange={(e) => setEditForm({ ...editForm, allergens: e.target.value })}
              placeholder="e.g., peanut, dairy, gluten"
            />

            <label>Default Budget Limit (₹)</label>
            <input
              type="number"
              value={editForm.budget}
              onChange={(e) => setEditForm({ ...editForm, budget: e.target.value })}
            />

            <div className="modal-actions-3d">
              <button
                type="button"
                className="btn-3d-ghost"
                onClick={startFreshIsolatedSession}
                title="Mint a brand-new isolated user token"
              >
                🔄 New Isolated Session
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-3d-ghost"
                  onClick={() => setShowProfileModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-send-3d">
                  Save Guardrails
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
// END OF APP.JSX
