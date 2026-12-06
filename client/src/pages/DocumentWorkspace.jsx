import { useState } from "react";
import { useDocument } from "../hooks/useDocument.js";
import UploadPanel from "../components/UploadPanel.jsx";
import DocumentPreview from "../components/DocumentPreview.jsx";
import LicenceForm from "../components/LicenceForm.jsx";
import DocumentChat from "../components/DocumentChat.jsx";

export default function DocumentWorkspace() {
  const { document, setDocument, busy, error, setError, upload, retry, remove } = useDocument();
  const [page, setPage] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!document) return <UploadPanel onUpload={upload} busy={busy} error={error} />;

  function updateReview(review) {
    setDocument((current) => ({ ...current, review }));
  }

  return (
    <div className="workspace">
      <header className="workspace-topbar">
        <a className="workspace-brand" href="/" aria-label="DP World Document Intelligence">
          <span className="brand-mark small">DP</span>
          <span>DOCUMENT <b>INTELLIGENCE</b></span>
        </a>
        <div className="workspace-top-actions">
          <span className="private-badge"><span /> PRIVATE SESSION</span>
          {document.status === "failed" && <button className="top-action" type="button" onClick={retry} disabled={busy}>↻ Retry</button>}
          {confirmDelete
            ? <><span className="confirm-delete">Delete this document?</span><button className="top-action danger" type="button" onClick={async () => { await remove(); setConfirmDelete(false); }}>Yes, delete</button><button className="top-action" type="button" onClick={() => setConfirmDelete(false)}>Cancel</button></>
            : <button className="top-action" type="button" onClick={() => setConfirmDelete(true)}>⌫ Delete</button>}
        </div>
      </header>
      <main className="workspace-main">
        <div className="workspace-intro">
          <div>
            <div className="breadcrumb">WORKSPACE <span>/</span> DRIVING LICENCE REVIEW</div>
            <h1>Document review <span className={`status-label ${document.status}`}>{document.status === "ready" ? "READY" : document.status === "processing" ? "PROCESSING" : "FAILED"}</span></h1>
            <p>Confirm what was read against the original before saving your review.</p>
          </div>
          <div className="original-filename"><span className="filename-icon">▤</span><span>{document.originalName}</span></div>
        </div>
        {error && <div role="alert" className="error-banner workspace-error"><span>{error}</span><button type="button" onClick={() => setError("")}>Dismiss</button></div>}
        <div className="document-layout">
          <div className="left-column">
            <DocumentPreview document={document} page={page} onPageChange={setPage} />
            {document.status === "ready" && <DocumentChat document={document} setGlobalError={setError} />}
          </div>
          <div className="right-column">
            <LicenceForm document={document} onSaved={updateReview} setGlobalError={setError} />
            <div className="ai-notice"><span>✳</span><p>Document reading is AI-assisted. Review extracted information against the original before relying on it.</p></div>
          </div>
        </div>
        <footer className="workspace-footer"><span>DP WORLD <i>·</i> DOCUMENT INTELLIGENCE</span><span>GUEST SESSION DATA IS PRIVATE TO THIS BROWSER</span></footer>
      </main>
    </div>
  );
}
