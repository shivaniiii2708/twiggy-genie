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
                    /CONF-[A-Z0-9]+/.test(m.content) &&
                    idx === messages.length - 1;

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
