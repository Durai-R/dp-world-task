import { useEffect, useMemo, useRef, useState } from "react";
import { downloadReviewedDetails, saveReview, getErrorMessage } from "../api/documentsApi.js";

const fields = [
  ["fullName", "Full name", "Identity"],
  ["licenseNumber", "Driving licence number", "Identity"],
  ["dateOfBirth", "Date of birth", "Identity"],
  ["dateOfIssue", "Date of issue", "Validity"],
  ["dateOfExpiry", "Overall expiry date", "Validity"],
  ["fullAddress", "Full address", "Contact"],
  ["issuingAuthority", "Issuing authority", "Issuing details"],
  ["bloodGroup", "Blood group", "Issuing details"],
  ["relatedPersonName", "Related person's name", "Issuing details"],
  ["restrictions", "Restrictions", "Issuing details"],
  ["endorsements", "Endorsements", "Issuing details"],
  ["additionalValidityDates", "Other validity dates", "Issuing details"],
];
const dateFields = new Set(["dateOfBirth", "dateOfIssue", "dateOfExpiry"]);

function extractionValue(document, key) {
  const value = document.extraction?.fields?.[key];
  return typeof value === "string" ? { value, evidence: null, printedValue: "" } : value ?? { value: "", evidence: null, printedValue: "" };
}

function buildInitial(document) {
  const savedFields = document.review?.fields ?? {};
  const result = {};
  fields.forEach(([key]) => {
    result[key] = Object.hasOwn(savedFields, key) ? savedFields[key] : extractionValue(document, key).value;
  });
  document.extraction?.otherInformation?.forEach((item, index) => {
    const key = `otherInformation.${index}`;
    result[key] = Object.hasOwn(savedFields, key) ? savedFields[key] : item.value;
  });
  return result;
}

export default function LicenceForm({ document, onSaved, setGlobalError }) {
  const [values, setValues] = useState(() => buildInitial(document));
  const [classes, setClasses] = useState(() =>
    document.review?.savedAt
      ? document.review.vehicleClasses
      : (document.extraction?.vehicleClasses ?? []).map((vehicle) => ({
        code: vehicle.code,
        description: vehicle.description,
        qualifiers: vehicle.qualifiers,
        issueDate: vehicle.issueDate?.value ?? "",
        expiryDate: vehicle.expiryDate?.value ?? "",
      })),
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState("");
  const downloadInProgress = useRef(false);
  const downloadMenuRef = useRef(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [downloadFormat, setDownloadFormat] = useState("pdf");
  const hasSavedReview = Boolean(document.review?.savedAt);
  const hasUnsavedChanges = hasSavedReview && (
    JSON.stringify({ fields: values, vehicleClasses: classes })
    !== JSON.stringify({
      fields: document.review.fields ?? {},
      vehicleClasses: document.review.vehicleClasses ?? [],
    })
  );
  const fieldGroups = useMemo(() => {
    const groups = new Map();
    fields.forEach((field) => groups.set(field[2], [...(groups.get(field[2]) ?? []), field]));
    return [...groups];
  }, []);

  useEffect(() => {
    setValues(buildInitial(document));
    setClasses(document.review?.savedAt
      ? document.review.vehicleClasses
      : (document.extraction?.vehicleClasses ?? []).map((vehicle) => ({
        code: vehicle.code, description: vehicle.description, qualifiers: vehicle.qualifiers,
        issueDate: vehicle.issueDate?.value ?? "", expiryDate: vehicle.expiryDate?.value ?? "",
      })));
    setSavedNotice("");
    setDownloadMessage("");
  }, [document.id, document.status, document.review?.savedAt]);

  useEffect(() => {
    if (!downloadMenuOpen) return undefined;
    function closeOnOutsideClick(event) {
      if (!downloadMenuRef.current?.contains(event.target)) setDownloadMenuOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") setDownloadMenuOpen(false);
    }
    window.document.addEventListener("pointerdown", closeOnOutsideClick);
    window.document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.document.removeEventListener("keydown", closeOnEscape);
    };
  }, [downloadMenuOpen]);

  async function save() {
    setSaving(true);
    setGlobalError("");
    setSavedNotice("");
    try {
      const result = await saveReview(document.id, { fields: values, vehicleClasses: classes });
      onSaved(result.review);
      setSavedNotice("Your review has been saved.");
      setDownloadMessage("");
    } catch (error) {
      setGlobalError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function setField(key, value) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function downloadReview(format) {
    if (downloadInProgress.current) return;
    setDownloadMenuOpen(false);
    if (!hasSavedReview) {
      setDownloadMessage("Save your review before downloading.");
      return;
    }
    if (hasUnsavedChanges) {
      setDownloadMessage("Save your changes before downloading.");
      return;
    }

    downloadInProgress.current = true;
    setDownloading(true);
    setDownloadFormat(format);
    setDownloadMessage("");
    try {
      const response = await downloadReviewedDetails(document.id, format === "xlsx" ? "xlsx" : undefined);
      const disposition = response.headers["content-disposition"] ?? "";
      const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1]
        ?? `reviewed-licence-details.${format === "xlsx" ? "xlsx" : "pdf"}`;
      const objectUrl = window.URL.createObjectURL(response.data);
      const link = window.document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      window.document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      }
    } catch (error) {
      setDownloadMessage(error?.response?.data?.error?.message
        ?? "Could not download the reviewed details. Please try again.");
    } finally {
      downloadInProgress.current = false;
      setDownloading(false);
    }
  }

  function renderField([key, label]) {
    const source = extractionValue(document, key);
    const multiline = key === "fullAddress" || key === "restrictions" || key === "endorsements" || key === "additionalValidityDates";
    return (
      <div className="field-row" key={key}>
        <label htmlFor={`field-${key}`}>{label}</label>
        <div className="field-control">
          {multiline
            ? <textarea id={`field-${key}`} rows={key === "fullAddress" ? 3 : 2} value={values[key] ?? ""} onChange={(event) => setField(key, event.target.value)} placeholder="Not found" />
            : <input id={`field-${key}`} type={dateFields.has(key) ? "date" : "text"} value={values[key] ?? ""} onChange={(event) => setField(key, event.target.value)} placeholder="Not found" />}
          {source.ambiguous && <span className="review-flag">Check date format against the source</span>}
        </div>
      </div>
    );
  }

  if (document.status !== "ready") {
    return (
      <section className="panel form-panel">
        <div className="panel-heading"><div><div className="panel-kicker">EXTRACTED INFORMATION</div><h2>Licence details</h2></div></div>
        <div className={`processing-state ${document.status}`}>
          <span className={document.status === "processing" ? "spinner" : "failed-symbol"}>{document.status === "failed" ? "!" : ""}</span>
          <h3>{document.status === "processing" ? "Reading your document" : "We couldn't process this document"}</h3>
          <p>{document.status === "processing" ? "Transcribing pages and checking field evidence. This usually takes a few moments." : document.processingError}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel form-panel">
      <div className="panel-heading">
        <div><div className="panel-kicker">EXTRACTED INFORMATION</div><h2>Review details</h2></div>
        <span className="ready-chip"><span /> READY TO REVIEW</span>
      </div>
      <div className="review-hint"><span>✳</span> Verify every detail against the original. Your edits are saved separately from the source extraction.</div>
      <div className="form-scroll">
        {fieldGroups.map(([group, groupFields]) => (
          <div className="field-group" key={group}>
            <h3>{group}</h3>
            {groupFields.map(renderField)}
          </div>
        ))}
        {(document.extraction?.otherInformation ?? []).length > 0 && (
          <div className="field-group">
            <h3>Other labelled information</h3>
            {document.extraction.otherInformation.map((item, index) => (
              <div className="field-row" key={`${item.label}-${index}`}>
                <label htmlFor={`field-other-${index}`}>{item.label}</label>
                <div className="field-control">
                  <input id={`field-other-${index}`} value={values[`otherInformation.${index}`] ?? ""} onChange={(event) => setField(`otherInformation.${index}`, event.target.value)} />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="field-group vehicle-group">
          <div className="vehicle-heading"><h3>Authorised vehicle classes</h3><button type="button" className="text-button" onClick={() => setClasses((current) => [...current, { code: "", description: "", qualifiers: "", issueDate: "", expiryDate: "" }])}>+ Add class</button></div>
          {classes.length === 0 && <p className="empty-classes">No vehicle classes found. Add one if it appears on the original.</p>}
          {classes.map((vehicle, index) => {
            return (
              <div className="vehicle-card" key={`class-${index}`}>
                <div className="vehicle-card-head"><span>CLASS {String(index + 1).padStart(2, "0")}</span><button type="button" aria-label={`Remove class ${index + 1}`} onClick={() => setClasses((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</button></div>
                <div className="vehicle-grid">
                  {[
                    ["code", "Class code"], ["description", "Description"], ["qualifiers", "Qualifiers"],
                    ["issueDate", "Class issue date"], ["expiryDate", "Class expiry date"],
                  ].map(([key, label]) => (
                    <label className={key === "description" || key === "qualifiers" ? "wide-field" : ""} key={key}>
                      {label}
                      <input type={key === "issueDate" || key === "expiryDate" ? "date" : "text"} value={vehicle[key] ?? ""} onChange={(event) => setClasses((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: event.target.value } : item))} placeholder="Not specified" />
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="form-footer">
        <div className="review-footer-status">
          <span className="saved-at">{savedNotice || (document.review?.savedAt ? `Last saved ${new Date(document.review.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Edits are not saved yet")}</span>
          {downloadMessage && <span className="download-message" role="status">{downloadMessage}</span>}
        </div>
        <div className="form-actions">
          <div className="download-control" ref={downloadMenuRef}>
            <button type="button" className="secondary-button download-main-button" onClick={() => downloadReview("pdf")} disabled={!hasSavedReview || saving || downloading}>
              {downloading ? `Preparing ${downloadFormat === "xlsx" ? "Excel" : "PDF"}…` : "Download"}
            </button>
            <button
              type="button"
              className="secondary-button download-toggle-button"
              aria-label="Choose download format"
              aria-haspopup="menu"
              aria-expanded={downloadMenuOpen}
              onClick={() => setDownloadMenuOpen((open) => !open)}
              disabled={!hasSavedReview || saving || downloading}
            >
              <span aria-hidden="true">▾</span>
            </button>
            {downloadMenuOpen && (
              <div className="download-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => downloadReview("pdf")}>Download as PDF</button>
                <button type="button" role="menuitem" onClick={() => downloadReview("xlsx")}>Download as Excel (.xlsx)</button>
              </div>
            )}
          </div>
          <button type="button" className="primary-button save-button" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save review"} <span>↗</span></button>
        </div>
      </div>
    </section>
  );
}
