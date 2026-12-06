import { useState } from "react";
import { askDocument, getErrorMessage } from "../api/documentsApi.js";

const starters = [
  "What is the licence expiry date?",
  "What vehicles is this person authorised to drive?",
  "What is the licence number?",
];

export default function DocumentChat({ document, setGlobalError }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);

  async function ask(value) {
    const trimmed = value.trim();
    if (!trimmed || sending) return;
    setQuestion("");
    setSending(true);
    setGlobalError("");
    setMessages((items) => [...items, { role: "user", text: trimmed }]);
    try {
      const answer = await askDocument(document.id, trimmed);
      setMessages((items) => [...items, { role: "assistant", ...answer }]);
    } catch (error) {
      setGlobalError(`Question could not be answered: ${getErrorMessage(error)}`);
      setMessages((items) => [...items, { role: "assistant", text: "The document Q&A service is temporarily unavailable.", error: true }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel chat-panel">
      <div className="panel-heading chat-heading">
        <div className="chat-title-icon">✳</div>
        <div><div className="panel-kicker">GROUNDED IN YOUR DOCUMENT</div><h2>Ask the document</h2></div>
        <span className="original-source-tag">ORIGINAL SOURCE</span>
      </div>
      <p className="chat-description">Answers use the original transcription, not your review edits.</p>
      <div className="chat-thread" aria-live="polite">
        {messages.length === 0 && (
          <div className="starter-questions">
            <span>TRY ASKING</span>
            {starters.map((starter) => <button key={starter} type="button" onClick={() => ask(starter)} disabled={sending}>{starter}<span>↗</span></button>)}
          </div>
        )}
        {messages.map((message, index) => (
          <div className={`chat-message ${message.role}`} key={`${message.role}-${index}`}>
            <span className="message-label">{message.role === "user" ? "YOU" : "DOCUMENT AI"}</span>
            <p>{message.text ?? message.answer}</p>
          </div>
        ))}
        {sending && <div className="typing-indicator"><span /><span /><span /> Searching the original document…</div>}
      </div>
      <form className="chat-input" onSubmit={(event) => { event.preventDefault(); ask(question); }}>
        <input aria-label="Ask a question about this document" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about this document…" disabled={sending} />
        <button type="submit" disabled={!question.trim() || sending} aria-label="Send question">↑</button>
      </form>
      <div className="chat-disclaimer">AI answers can be incomplete. Verify important details against the original.</div>
    </section>
  );
}
