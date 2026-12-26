import { useEffect, useRef, useState } from 'react';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

const ORDER_STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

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
  const [profile, setProfile] = useState(null);
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'explore'
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Vanakkam! I am **Twiggy Genie**. Ask me for food in English or Hinglish, or switch to **Explore Restaurants** to browse safe dishes filtered for your diet & allergens!',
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
  const [voiceSpeak, setVoiceSpeak] = useState(false);

  const [editForm, setEditForm] = useState({
    city: 'Bengaluru',
    diet: 'veg',
    allergens: 'peanut',
    budget: 500,
  });

  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    async function initSession() {
      let activeToken = token;
      if (!activeToken) {
        const res = await fetch(`${API_BASE}/api/eval/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            diet: 'veg',
            allergens: ['peanut'],
            city: 'Bengaluru',
            budget: 500,
          }),
        });
        const data = await res.json();
        activeToken = data.token;
        localStorage.setItem('twiggy_token', activeToken);
        setToken(activeToken);
      }
      await refreshAll(activeToken);
    }
    initSession();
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
      return;
    }

    const meData = await meRes.json();
    setProfile(meData);
    setEditForm({
      city: meData.city,
      diet: meData.diet,
      allergens: (meData.allergens || []).join(', '),
      budget: meData.budget,
    });
    setCart(await cartRes.json());
    const ordData = await ordRes.json();
    setOrders(ordData.orders || []);
    setRecs(await recRes.json());
    const restData = await restRes.json();
    setRestaurants(restData.restaurants || []);
  }

  async function fetchOrders(activeToken) {
    const res = await fetch(`${API_BASE}/api/orders`, {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders || []);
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
      alert(err.detail || 'Could not add dish');
    }
  }

  function speakText(text) {
    if (!voiceSpeak || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/[*`#]/g, '');
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  }

  function startVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Voice ordering works in Chrome / Edge browsers.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      setInput(event.results[0][0].transcript);
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  }

  async function sendMessage(overrideText) {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || sending || !token) return;

    setActiveTab('chat');
    const historyPayload = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: textToSend, toolCalls: [] },
      { role: 'assistant', content: '', toolCalls: [] },
    ]);
    setInput('');
    setSending(true);

    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: textToSend, history: historyPayload }),
      });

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
            await fetchOrders(token);
          }
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = {
          role: 'assistant',
          content: `Connection error: ${err.message}. Ensure backend is running on port 8000.`,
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

  const filteredRestaurants = restaurants.filter((r) =>
    !cuisineFilter
      ? true
      : r.name.toLowerCase().includes(cuisineFilter.toLowerCase()) ||
        r.cuisine.toLowerCase().includes(cuisineFilter.toLowerCase())
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-logo">T</div>
          <div className="brand-title">
            <h1>
              Twiggy Genie <span className="mcp-tag">MCP Live</span>
            </h1>
            <div className="brand-sub">AI Commerce & Dietary Guardrail Engine</div>
          </div>
        </div>

        {profile && (
          <div className="profile-bar">
            <span className="pill">📍 {profile.city}</span>
            <span className="pill diet">🥗 {profile.diet.toUpperCase()}</span>
            <span className="pill allergen">
              🛡️ No {profile.allergens?.length ? profile.allergens.join(', ') : 'Allergens'}
            </span>
            <span className="pill">💰 ₹{profile.budget}</span>
            <button className="btn-outline" onClick={() => setVoiceSpeak((v) => !v)}>
              {voiceSpeak ? '🔊 Voice ON' : '🔇 Voice OFF'}
            </button>
            <button className="btn-outline" onClick={() => setShowProfileModal(true)}>
              ⚙️ Profile
            </button>
          </div>
        )}
      </header>

      <main className="main-grid">
        <section className="panel workspace-panel">
          <div className="workspace-header">
            <div className="tab-group">
              <button
                className={`tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
                onClick={() => setActiveTab('chat')}
              >
                ✨ Genie AI Chat
              </button>
              <button
                className={`tab-btn ${activeTab === 'explore' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('explore');
                  setSelectedRestMenu(null);
                }}
              >
                🍽️ Explore Restaurants ({restaurants.length})
              </button>
            </div>
            <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
              120 Restaurants • 3,000 Dishes
            </span>
          </div>

          {activeTab === 'chat' ? (
            <>
              <div className="suggestion-strip">
                <span className="strip-label">⚡ {recs?.meal_period || 'Quick'}:</span>
                {recs?.time_suggestion && (
                  <button className="chip" onClick={() => sendMessage(recs.time_suggestion)}>
                    {recs.time_suggestion}
                  </button>
                )}
                <button
                  className="chip"
                  onClick={() => sendMessage('Order something spicy under 300 in 30 minutes')}
                >
                  🌶️ Spicy under ₹300
                </button>
                <button
                  className="chip"
                  onClick={() => sendMessage('Bhai 350 ke andar kuch tasty dinner bhejo')}
                >
                  🇮🇳 Hinglish Dinner
                </button>
              </div>

              <div className="messages-area">
                {messages.map((m, idx) => {
                  const hasConfirm =
                    m.role === 'assistant' &&
                    /CONF-[A-Z0-9]+/.test(m.content) &&
                    idx === messages.length - 1;

                  return (
                    <div key={idx} className={`msg-wrap ${m.role}`}>
                      <div className={`avatar ${m.role === 'assistant' ? 'ai' : 'usr'}`}>
                        {m.role === 'assistant' ? '✦' : 'U'}
                      </div>
                      <div className="msg-body-col">
                        {m.toolCalls?.length > 0 && (
                          <div className="tool-trace">
                            {m.toolCalls.map((tc, tIdx) => (
                              <span
                                key={tIdx}
                                className={`tool-badge ${tc.is_error ? 'err' : ''}`}
                                title={JSON.stringify(tc.result)}
                              >
                                ⚙ {tc.name} {tc.is_error ? '✕' : '✓'}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="msg-bubble">
                          {m.content ? (
                            <FormattedMessage text={m.content} />
                          ) : (
                            <span>Genie is checking safe menus...</span>
                          )}
                          {hasConfirm && (
                            <div>
                              <button
                                className="btn-confirm"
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
                className="chat-input-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
              >
                <button
                  type="button"
                  className={`mic-btn ${listening ? 'active' : ''}`}
                  onClick={startVoiceInput}
                  title="Voice Ordering"
                >
                  {listening ? '🛑' : '🎤'}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask Genie in English or Hinglish... (e.g., 'spicy veg biryani under 300')"
                />
                <button className="btn-primary" type="submit" disabled={sending || !input.trim()}>
                  {sending ? 'Thinking...' : 'Send ➤'}
                </button>
              </form>
            </>
          ) : (
            <div className="explore-area">
              {!selectedRestMenu ? (
                <>
                  <div className="explore-toolbar">
                    <input
                      value={cuisineFilter}
                      onChange={(e) => setCuisineFilter(e.target.value)}
                      placeholder={`Search open restaurants or cuisines in ${profile?.city || 'your city'}...`}
                    />
                  </div>
                  <div className="rest-grid">
                    {filteredRestaurants.map((r, i) => (
                      <div
                        key={r.id}
                        className="rest-card"
                        onClick={() => openRestaurantMenu(r.id)}
                      >
                        <div className={`rest-banner alt-${i % 3}`}>
                          <div className="rest-emoji">
                            {CUISINE_EMOJI[r.cuisine] || '🍽️'}
                          </div>
                          <span className="rating-badge">★ {r.rating}</span>
                        </div>
                        <div className="rest-info">
                          <div className="rest-name">{r.name}</div>
                          <div className="rest-meta">
                            {r.cuisine} • ~{r.estimated_eta_minutes} mins
                          </div>
                          <div className="rest-meta">
                            {r.matching_safe_dishes_count} safe dishes • Starts ₹{r.starting_price}
                          </div>
                          <div className="rest-footer">
                            <span>View Safe Menu</span>
                            <span>→</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div>
                  <button
                    className="btn-outline"
                    style={{ marginBottom: 12 }}
                    onClick={() => setSelectedRestMenu(null)}
                  >
                    ← Back to Restaurants
                  </button>
                  <div style={{ marginBottom: 14 }}>
                    <h2 style={{ fontSize: 18 }}>{selectedRestMenu.restaurant.name}</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {selectedRestMenu.restaurant.cuisine} • ★ {selectedRestMenu.restaurant.rating} •{' '}
                      {selectedRestMenu.restaurant.open_hours}
                    </div>
                  </div>
                  <div className="dish-list">
                    {selectedRestMenu.dishes.map((d) => (
                      <div
                        key={d.id}
                        className={`dish-card ${!d.safe_for_user ? 'unsafe' : ''}`}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            <span className={`veg-mark ${d.veg_type}`} />
                            {d.name}{' '}
                            {d.jain_friendly && (
                              <span className="pill diet" style={{ fontSize: 10, padding: '1px 6px' }}>
                                JAIN
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                            ₹{d.price} • {'🌶️'.repeat(d.spice_level)} • ~{d.eta_minutes} mins
                            {d.allergens?.length > 0 && ` • Allergens: ${d.allergens.join(', ')}`}
                          </div>
                          {!d.safe_for_user && (
                            <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 3 }}>
                              🛡️ Blocked: {d.safety_note}
                            </div>
                          )}
                        </div>
                        <button
                          className="add-dish-btn"
                          disabled={!d.safe_for_user}
                          onClick={() => quickAddDish(d.id)}
                        >
                          {d.safe_for_user ? '+ ADD' : 'Blocked'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="side-col">
          <div className="panel">
            <div className="section-head">
              <span>🛒 Live Cart</span>
              {cart?.restaurant && <span className="pill">{cart.restaurant.name}</span>}
            </div>
            <div className="section-body">
              {!cart || cart.items.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>
                  Your cart is empty. Ask Genie or browse Explore Restaurants to add safe dishes!
                </p>
              ) : (
                <>
                  <div className="free-deliv-bar">
                    {cart.subtotal >= 500
                      ? '🎉 Free delivery unlocked on this order!'
                      : `Add ₹${Math.round(500 - cart.subtotal)} more for FREE delivery`}
                  </div>

                  {cart.items.map((item) => (
                    <div key={item.dish_id} className="cart-item">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          <span className={`veg-mark ${item.veg_type}`} />
                          {item.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                          ₹{item.unit_price} × {item.quantity} = ₹{item.line_total}
                        </div>
                      </div>
                      <div className="qty-controls">
                        <button
                          className="qty-btn"
                          onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                        >
                          −
                        </button>
                        <span style={{ fontWeight: 700, fontSize: 12 }}>{item.quantity}</span>
                        <button
                          className="qty-btn"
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
                    className="btn-primary"
                    style={{ width: '100%', marginTop: 12 }}
                    onClick={() => sendMessage('Preview my order')}
                  >
                    Preview & Confirm Order →
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="section-head">
              <span>🛵 Live Order Tracker</span>
              <span style={{ fontSize: 11, color: 'var(--green)', fontWeight: 700 }}>● Live</span>
            </div>
            <div className="section-body">
              {orders.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>No orders placed yet.</p>
              ) : (
                orders.map((ord) => {
                  const stepIdx = ORDER_STAGES.indexOf(ord.status);
                  return (
                    <div key={ord.order_id} className="order-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{ord.order_id}</strong>
                        <span
                          className={`status-tag ${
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
                        <div className="stepper">
                          {ORDER_STAGES.map((st, sIdx) => (
                            <div
                              key={st}
                              className={`step-dot ${sIdx <= stepIdx ? 'done' : ''}`}
                              title={st}
                            />
                          ))}
                        </div>
                      )}
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                        ₹{ord.total_amount} • ETA ~{ord.eta_minutes} mins
                      </div>
                      {ord.status !== 'DELIVERED' && ord.status !== 'CANCELLED' && (
                        <button className="btn-outline" onClick={() => cancelOrder(ord.order_id)}>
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
        <div className="modal-backdrop" onClick={() => setShowProfileModal(false)}>
          <form className="modal-box" onSubmit={saveProfile} onClick={(e) => e.stopPropagation()}>
            <h3>⚙️ Dietary & Guardrail Profile</h3>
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

            <label>Diet Preference</label>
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

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="btn-outline" onClick={() => setShowProfileModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save Guardrails
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}