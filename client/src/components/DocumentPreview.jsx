import { documentFileUrl } from "../api/documentsApi.js";

export default function DocumentPreview({ document, page, onPageChange }) {
  const isPdf = document.mimeType === "application/pdf";
  const fileUrl = documentFileUrl(document.id);

  return (
    <section className="panel preview-panel" aria-label="Original document preview">
      <div className="panel-heading">
        <div>
          <div className="panel-kicker">SOURCE DOCUMENT</div>
          <h2>Original</h2>
        </div>
        {document.pages?.length > 1 && (
          <label className="page-select">PAGE
            <select value={page} onChange={(event) => onPageChange(Number(event.target.value))}>
              {document.pages.map(({ pageNumber }) => <option key={pageNumber} value={pageNumber}>{pageNumber}</option>)}
            </select>
            <span>OF {document.pages.length}</span>
          </label>
        )}
      </div>
      <div className="document-frame">
        {isPdf
          ? <iframe title="Uploaded PDF" src={`${fileUrl}#page=${page}&toolbar=0&navpanes=0`} />
          : <img src={fileUrl} alt="Uploaded driving licence" />}
      </div>
      <div className="source-caption">
        <span className="file-type-mark">{isPdf ? "PDF" : document.mimeType.split("/")[1].toUpperCase()}</span>
        <span className="source-name" title={document.originalName}>{document.originalName}</span>
        <span className="source-pages">{document.pages?.length ?? 1} {document.pages?.length === 1 ? "PAGE" : "PAGES"}</span>
      </div>
    </section>
  );
}
