import React, { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  collection,
  addDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
} from "firebase/firestore";

const TIERS = {
  saving: { label: "Saving", rate: 0.045, text: "4.5%" },
  current: { label: "Current", rate: 0.07, text: "7%" },
  corporate: { label: "Corporate", rate: 0.12, text: "12%" },
};

function compressImageToBase64(file, maxWidth = 800, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [tier, setTier] = useState("saving");
  const [amount, setAmount] = useState("1000");
  const [qrUrl, setQrUrl] = useState("");
  const [qrImageBase64, setQrImageBase64] = useState("");
  const [notice, setNotice] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);

  const [proofs, setProofs] = useState([]);
  const [selectedProof, setSelectedProof] = useState(null);

  const [messages, setMessages] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("general");
  const [replyText, setReplyText] = useState("");
  const [newCustomerId, setNewCustomerId] = useState("");

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!user) return;

    getDoc(doc(db, "magicpay_config", "main")).then((snap) => {
      if (snap.exists()) {
        const d = snap.data();
        if (d.tier) setTier(d.tier);
        if (d.qrUrl) setQrUrl(d.qrUrl);
        if (d.qrImageBase64) setQrImageBase64(d.qrImageBase64);
        if (d.notice) setNotice(d.notice);
      }
    });

    const proofsQuery = query(collection(db, "payment_proofs"), orderBy("createdAt", "desc"));
    const unsubProofs = onSnapshot(proofsQuery, (snap) => {
      setProofs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const chatQuery = query(collection(db, "live_chat"), orderBy("createdAt", "asc"));
    const unsubChat = onSnapshot(chatQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        customerId: d.data().customerId || "general",
        customerName: d.data().customerName || d.data().customerId || "General Support",
        sender: d.data().sender || "Admin",
        senderRole: d.data().senderRole || "admin",
        text: d.data().text || "",
        imageBase64: d.data().imageBase64 || "",
        createdAt: d.data().createdAt || 0,
      }));
      setMessages(list);
    });

    return () => {
      unsubProofs();
      unsubChat();
    };
  }, [user]);

  const threads = useMemo(() => {
    const map = new Map();
    for (const m of messages) {
      const cid = m.customerId || "general";
      if (!map.has(cid)) {
        map.set(cid, {
          customerId: cid,
          customerName: m.customerName || cid,
          lastMessage: m.text || (m.imageBase64 ? "[Image]" : ""),
          lastAt: m.createdAt || 0,
          items: [],
        });
      }
      const entry = map.get(cid);
      entry.items.push(m);
      if ((m.createdAt || 0) >= entry.lastAt) {
        entry.lastAt = m.createdAt || 0;
        entry.lastMessage = m.text || (m.imageBase64 ? "[Image]" : "");
        if (m.senderRole === "customer" && m.customerName) {
          entry.customerName = m.customerName;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastAt - a.lastAt);
  }, [messages]);

  const activeThreadMessages = useMemo(
    () => messages.filter((m) => (m.customerId || "general") === selectedCustomerId),
    [messages, selectedCustomerId]
  );

  const handleLogin = async (e) => {
    e.preventDefault();
    await signInWithEmailAndPassword(auth, email, password);
  };

  const handleQrFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToBase64(file, 700, 0.75);
      if (compressed.length > 900000) {
        alert("QR image is too large for Firestore. Please choose a smaller image.");
        return;
      }
      setQrImageBase64(compressed);
    } catch {
      alert("Failed to process QR image.");
    }
  };

  const saveConfig = async () => {
    setSavingConfig(true);
    try {
      await setDoc(
        doc(db, "magicpay_config", "main"),
        { tier, qrUrl, qrImageBase64, notice, updatedAt: Date.now() },
        { merge: true }
      );
      alert("Settings saved to Firestore.");
    } finally {
      setSavingConfig(false);
    }
  };

  const deleteScreenshot = async (proof) => {
    const ok = window.confirm(`Delete screenshot from ${proof.customerName || proof.customerId || "customer"}?`);
    if (!ok) return;
    await deleteDoc(doc(db, "payment_proofs", proof.id));
    if (selectedProof?.id === proof.id) setSelectedProof(null);
  };

  const sendReply = async (e) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed) return;
    const cid = selectedCustomerId || "general";
    await addDoc(collection(db, "live_chat"), {
      customerId: cid,
      customerName: threads.find((t) => t.customerId === cid)?.customerName || cid,
      sender: user?.email || "Admin",
      senderRole: "admin",
      text: trimmed,
      createdAt: Date.now(),
    });
    setReplyText("");
  };

  const startCustomerThread = (e) => {
    e.preventDefault();
    const cid = newCustomerId.trim();
    if (!cid) return;
    setSelectedCustomerId(cid);
    setNewCustomerId("");
  };

  const commission = (Number(amount || 0) * TIERS[tier].rate).toFixed(2);

  if (!user) {
    return (
      <div style={{ minHeight: "100vh", background: "#140924", color: "#F5D061", display: "grid", placeItems: "center", padding: 16 }}>
        <form onSubmit={handleLogin} style={{ width: "100%", maxWidth: 360, background: "#23103F", padding: 24, borderRadius: 16, border: "1px solid #D4AF37", boxSizing: "border-box" }}>
          <h2 style={{ marginTop: 0 }}>MagicPay Admin</h2>
          <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%", padding: 10, marginBottom: 10, borderRadius: 8, boxSizing: "border-box" }} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%", padding: 10, marginBottom: 12, borderRadius: 8, boxSizing: "border-box" }} />
          <button type="submit" style={{ width: "100%", padding: 12, background: "#D4AF37", color: "#140924", fontWeight: 700, border: 0, borderRadius: 8 }}>Login</button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#140924", color: "#FFF8E1", padding: 16, fontFamily: "sans-serif", boxSizing: "border-box", overflowX: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <h2 style={{ color: "#F5D061", margin: 0, fontSize: 20 }}>MagicPay Admin Panel</h2>
        <button onClick={() => signOut(auth)} style={{ background: "#3B1D6E", color: "#F5D061", border: "1px solid #D4AF37", padding: "8px 12px", borderRadius: 8, flexShrink: 0 }}>Logout</button>
      </div>

      {/* 3-Tier Commission Calculator */}
      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16, marginBottom: 16, boxSizing: "border-box" }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>3-Tier Commission Calculator</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <select value={tier} onChange={(e) => setTier(e.target.value)} style={{ padding: 10, borderRadius: 8 }}>
            <option value="saving">Saving (4.5%)</option>
            <option value="current">Current (7%)</option>
            <option value="corporate">Corporate (12%)</option>
          </select>
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ padding: 10, borderRadius: 8, width: 140, maxWidth: "100%", boxSizing: "border-box" }} />
        </div>
        <p style={{ marginBottom: 0 }}>Commission ({TIERS[tier].text}): <strong>₹{commission}</strong></p>
      </div>

      {/* QR Upload & Notice */}
      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16, marginBottom: 16, boxSizing: "border-box" }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>QR Code Upload & Notice</h3>
        <input
          placeholder="QR Direct Link (Optional)"
          value={qrUrl}
          onChange={(e) => setQrUrl(e.target.value)}
          style={{ width: "100%", padding: 10, borderRadius: 8, marginBottom: 10, boxSizing: "border-box" }}
        />
        <div style={{ marginBottom: 10 }}>
          <label style={{ display: "block", marginBottom: 6, fontSize: 14 }}>Upload QR Code Image (Stored compressed in Firestore)</label>
          <input type="file" accept="image/*" onChange={handleQrFileChange} style={{ maxWidth: "100%" }} />
        </div>
        {qrImageBase64 && (
          <div style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <img src={qrImageBase64} alt="QR Preview" style={{ width: 120, height: 120, objectFit: "contain", background: "#fff", borderRadius: 8, padding: 4 }} />
            <button
              type="button"
              onClick={() => setQrImageBase64("")}
              style={{ background: "#5C162E", color: "#fff", border: 0, padding: "8px 12px", borderRadius: 8 }}
            >
              Remove QR
            </button>
          </div>
        )}
        <input
          placeholder="Offer / Notice"
          value={notice}
          onChange={(e) => setNotice(e.target.value)}
          style={{ width: "100%", padding: 10, borderRadius: 8, marginBottom: 10, boxSizing: "border-box" }}
        />
        <button
          onClick={saveConfig}
          disabled={savingConfig}
          style={{ padding: "10px 16px", background: "#D4AF37", color: "#140924", fontWeight: 700, border: 0, borderRadius: 8 }}
        >
          {savingConfig ? "Saving..." : "Save to Firestore"}
        </button>
      </div>

      {/* Customer Screenshots Gallery */}
      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16, marginBottom: 16, boxSizing: "border-box" }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>Customer Screenshots ({proofs.length})</h3>
        {proofs.length === 0 ? (
          <p style={{ color: "#D6C7F0", margin: 0 }}>No screenshots submitted yet.</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
            {proofs.map((p) => {
              const imgSrc = p.imageBase64 || p.imageUrl || "";
              return (
                <div key={p.id} style={{ background: "#140924", borderRadius: 10, padding: 10, border: "1px solid #3B1D6E", minWidth: 0 }}>
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt="Customer screenshot"
                      onClick={() => setSelectedProof(p)}
                      style={{ width: "100%", height: 130, objectFit: "cover", borderRadius: 8, cursor: "pointer" }}
                    />
                  ) : (
                    <div style={{ height: 130, display: "grid", placeItems: "center", background: "#23103F", borderRadius: 8, fontSize: 12 }}>
                      No image data
                    </div>
                  )}
                  <div style={{ marginTop: 8, fontSize: 13, wordBreak: "break-word" }}>
                    <strong style={{ color: "#F5D061" }}>{p.customerName || p.customerId || "Customer"}</strong>
                    {p.note && <div style={{ color: "#E8DDFB", fontSize: 12 }}>{p.note}</div>}
                  </div>
                  <button
                    onClick={() => deleteScreenshot(p)}
                    style={{ marginTop: 8, width: "100%", background: "#8B1E3F", color: "#fff", border: 0, padding: "6px 10px", borderRadius: 6, fontWeight: 600 }}
                  >
                    Delete
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Customer-Wise Live Chat (Mobile-safe stacked layout) */}
      <div style={{ background: "#23103F", border: "1px solid #D4AF37", borderRadius: 14, padding: 16, boxSizing: "border-box" }}>
        <h3 style={{ color: "#F5D061", marginTop: 0 }}>Customer Support Inbox</h3>

        <form onSubmit={startCustomerThread} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <input
            placeholder="Open Customer ID / Phone"
            value={newCustomerId}
            onChange={(e) => setNewCustomerId(e.target.value)}
            style={{ flex: "1 1 180px", padding: 8, borderRadius: 8, minWidth: 0, boxSizing: "border-box" }}
          />
          <button type="submit" style={{ padding: "8px 12px", background: "#3B1D6E", color: "#F5D061", border: "1px solid #D4AF37", borderRadius: 8 }}>
            Open Chat
          </button>
        </form>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          {/* Customer Threads Strip */}
          <div style={{ background: "#140924", borderRadius: 10, padding: 8, display: "flex", gap: 8, overflowX: "auto" }}>
            <button
              type="button"
              onClick={() => setSelectedCustomerId("general")}
              style={{
                flexShrink: 0,
                textAlign: "left",
                padding: "8px 12px",
                borderRadius: 8,
                border: "1px solid #3B1D6E",
                background: selectedCustomerId === "general" ? "#3B1D6E" : "transparent",
                color: "#FFF8E1",
              }}
            >
              <strong>General Support</strong>
            </button>
            {threads
              .filter((t) => t.customerId !== "general")
              .map((t) => (
                <button
                  key={t.customerId}
                  type="button"
                  onClick={() => setSelectedCustomerId(t.customerId)}
                  style={{
                    flexShrink: 0,
                    maxWidth: 200,
                    textAlign: "left",
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "1px solid #3B1D6E",
                    background: selectedCustomerId === t.customerId ? "#3B1D6E" : "transparent",
                    color: "#FFF8E1",
                  }}
                >
                  <div style={{ fontWeight: 700, color: "#F5D061", fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {t.customerName}
                  </div>
                  <div style={{ fontSize: 11, color: "#D6C7F0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {t.lastMessage}
                  </div>
                </button>
              ))}
          </div>

          {/* Active Chat Box */}
          <div style={{ background: "#140924", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", minHeight: 280, minWidth: 0, boxSizing: "border-box" }}>
            <div style={{ fontWeight: 700, color: "#F5D061", marginBottom: 8, borderBottom: "1px solid #3B1D6E", paddingBottom: 6, wordBreak: "break-word" }}>
              Chat: {selectedCustomerId}
            </div>
            <div style={{ flex: 1, overflowY: "auto", display: "grid", gap: 8, marginBottom: 10, maxHeight: 260 }}>
              {activeThreadMessages.length === 0 ? (
                <div style={{ color: "#B8A6DC", fontSize: 13 }}>No messages in this conversation yet.</div>
              ) : (
                activeThreadMessages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      background: m.senderRole === "admin" ? "#2E1754" : "#1F1038",
                      padding: 10,
                      borderRadius: 8,
                      borderLeft: `3px solid ${m.senderRole === "admin" ? "#D4AF37" : "#7CE8B5"}`,
                      wordBreak: "break-word",
                      minWidth: 0,
                    }}
                  >
                    <strong style={{ color: "#F5D061", fontSize: 12 }}>
                      {m.senderRole === "admin" ? `Admin (${m.sender})` : `Customer (${m.customerName})`}:
                    </strong>{" "}
                    <span>{m.text}</span>
                    {m.imageBase64 && (
                      <img src={m.imageBase64} alt="Chat attachment" style={{ display: "block", marginTop: 6, maxWidth: "100%", borderRadius: 6 }} />
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={sendReply} style={{ display: "flex", gap: 8, minWidth: 0 }}>
              <input
                placeholder="Type a message..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                style={{ flex: 1, padding: 10, borderRadius: 8, minWidth: 0, boxSizing: "border-box" }}
              />
              <button type="submit" style={{ padding: "10px 14px", background: "#D4AF37", color: "#140924", fontWeight: 700, border: 0, borderRadius: 8, flexShrink: 0 }}>
                Send
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Fullscreen Screenshot Modal */}
      {selectedProof && (
        <div
          onClick={() => setSelectedProof(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", display: "grid", placeItems: "center", padding: 16, zIndex: 50 }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#23103F", padding: 16, borderRadius: 12, maxWidth: 520, width: "100%", boxSizing: "border-box" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <strong style={{ color: "#F5D061" }}>{selectedProof.customerName || selectedProof.customerId || "Customer"}</strong>
              <button onClick={() => setSelectedProof(null)} style={{ background: "#3B1D6E", color: "#fff", border: 0, borderRadius: 6, padding: "4px 10px" }}>
                Close
              </button>
            </div>
            <img
              src={selectedProof.imageBase64 || selectedProof.imageUrl}
              alt="Full screenshot"
              style={{ width: "100%", maxHeight: "70vh", objectFit: "contain", borderRadius: 8 }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
