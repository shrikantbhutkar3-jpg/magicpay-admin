import React, { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc, collection, addDoc, onSnapshot, query, orderBy } from "firebase/firestore";

const TIERS = {
  saving: { label: "Saving", rate: 0.045, text: "4.5%" },
  current: { label: "Current", rate: 0.07, text: "7%" },
  corporate: { label: "Corporate", rate: 0.12, text: "12%" },
};

export default function App() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tier, setTier] = useState("saving");
  const [amount, setAmount] = useState("1000");
  const [qrUrl, setQrUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [messages, setMessages] = useState([]);

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, "magicpay_config", "main")).then((snap) => {
      if (snap.exists()) {
        const d = snap.data();
        if (d.tier) setTier(d.tier);
        if (d.qrUrl) setQrUrl(d.qrUrl);
        if (d.notice) setNotice(d.notice);
      }
    });
    const q = query(collection(db, "live_chat"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      setMessages(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
    });
  }, [user]);

  const handleLogin = async (e) => {
    e.preventDefault();
    await signInWithEmailAndPassword(auth, email, password);
  };

  const saveConfig = async () => {
    await setDoc(doc(db, "magicpay_config", "main"), { tier, qrUrl, notice }, { merge: true });
    alert("सेटिंग्ज Firestore मध्ये सेव्ह झाली!");
  };

  const sendMessage = async (text) => {
    if (!text.trim()) return;
    await addDoc(collection(db, "live_chat"), {
      sender: "Admin",
      text,
      createdAt: Date.now(),
    });
  };

  const commission = (Number(amount || 0) * TIERS[tier].rate).toFixed(2);

  if (!user) {
    return (
      <div style={{ minHeight: "100vh", background: "#140924", color: "#F5D061", display: "grid", placeItems: "center", padding: 16 }}>
        <form onSubmit={handleLogin} style={{ width: "100%", maxWidth: 360, background: "#23103F", padding: 24, borderRadius: 16, border: "1px solid #D4AF37" }}>
          <h2 style={{ marginTop: 0 }}>MagicPay Admin</h2>
          <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%", padding: 10, marginBottom: 10, borderRadius: 8 }} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%", padding: 10, marginBottom: 12, borderRadius: 8 }} />
          <button type="submit" style={{ width: "100%", padding: 12, background: "#D4AF37", color: "#140924", fontWeight: 700, border: 0, borderRadius: 8 }}>Login</button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#140924", color: "#FFF8E1", padding: 16, fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h2 style={{ color: "#F5D061", margin: 0 }}>MagicPay Admin Panel</h2>
        <button onClick={() => signOut(auth)} style={{ background: "#3B1D6E", color: "#F5D061", border: "1px solid #D4AF37", padding: "8px 12px", borderRadius: 8 }}>Logout</button>
      </div>

      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16, marginBottom: 16 }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>3-Tier Commission Calculator</h3>
        <select value={tier} onChange={(e) => setTier(e.target.value)} style={{ padding: 10, borderRadius: 8, marginRight: 8 }}>
          <option value="saving">Saving (4.5%)</option>
          <option value="current">Current (7%)</option>
          <option value="corporate">Corporate (12%)</option>
        </select>
        <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ padding: 10, borderRadius: 8, width: 140 }} />
        <p style={{ marginBottom: 0 }}>कमिशन ({TIERS[tier].text}): <strong>₹{commission}</strong></p>
      </div>

      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16, marginBottom: 16 }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>QR Link & Notice</h3>
        <input placeholder="QR Direct Link (नंतर जोडायची)" value={qrUrl} onChange={(e) => setQrUrl(e.target.value)} style={{ width: "100%", padding: 10, borderRadius: 8, marginBottom: 10 }} />
        <input placeholder="Offer / Notice" value={notice} onChange={(e) => setNotice(e.target.value)} style={{ width: "100%", padding: 10, borderRadius: 8, marginBottom: 10 }} />
        <button onClick={saveConfig} style={{ padding: "10px 16px", background: "#D4AF37", color: "#140924", fontWeight: 700, border: 0, borderRadius: 8 }}>Save to Firestore</button>
      </div>

      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16 }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>Live Chat</h3>
        <QuickChat onSend={sendMessage} />
        <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
          {messages.map((m) => (
            <div key={m.id} style={{ background: "#140924", padding: 10, borderRadius: 8 }}>
              <strong style={{ color: "#F5D061" }}>{m.sender}:</strong> {m.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function QuickChat({ onSend }) {
  const [text, setText] = useState("");
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <input placeholder="मेसेज लिहा..." value={text} onChange={(e) => setText(e.target.value)} style={{ flex: 1, padding: 10, borderRadius: 8 }} />
      <button onClick={() => { onSend(text); setText(""); }} style={{ padding: "10px 14px", background: "#D4AF37", color: "#140924", fontWeight: 700, border: 0, borderRadius: 8 }}>Send</button>
    </div>
  );
}
