import { useRef, useState } from "react";

const supportedTypes = ".jpg,.jpeg,.png,.webp,.pdf";

export default function UploadPanel({ onUpload, busy, error }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  function chooseFile(file) {
    if (file) onUpload(file);
  }

  return (
    <main className="welcome-shell">
      <header className="brand-row">
        <div className="brand-mark">DP</div>
        <span>DP WORLD <i>/</i> AI DOCUMENT INTELLIGENCE</span>
      </header>
      <section className="welcome-grid">
        <div className="welcome-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> PRIVATE GUEST WORKSPACE</div>
          <h1>Make every document<br />easier to <em>understand.</em></h1>
          <p>Upload a driving licence to review extracted details, verify them against the original, and ask questions in plain language.</p>
          <div className="trust-note">
            <span className="shield-icon">◇</span>
            <span>Your file stays private to this browser session.<br /><strong>AI provider processes the document to read it.</strong></span>
          </div>
        </div>
        <div className="upload-card">
          <div className="card-kicker">START A REVIEW</div>
          <h2>Upload a document</h2>
          <p>We’ll read each page and prepare an editable review.</p>
          <button
            type="button"
            className={`drop-zone ${dragging ? "dragging" : ""}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              chooseFile(event.dataTransfer.files?.[0]);
            }}
            disabled={busy}
          >
            <span className="upload-icon">↑</span>
            <strong>{busy ? "Uploading document…" : "Drop a file here or browse"}</strong>
            <span>JPEG, PNG, WebP or PDF <b>·</b> size limit set by workspace</span>
          </button>
          <input
            ref={inputRef}
            className="visually-hidden"
            type="file"
            accept={supportedTypes}
            onChange={(event) => {
              chooseFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {error && <div role="alert" className="error-banner">{error}</div>}
          <div className="upload-foot"><span>NO ACCOUNT REQUIRED</span><span>ENCRYPTED SESSION ACCESS</span></div>
        </div>
      </section>
      <footer className="welcome-footer"><span>DOCUMENT INTELLIGENCE</span><span>READ CLEARLY. REVIEW CONFIDENTLY.</span></footer>
    </main>
  );
}
