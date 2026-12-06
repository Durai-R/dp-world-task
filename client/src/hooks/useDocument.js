import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteDocument as deleteDocumentRequest,
  getDocument,
  retryDocument as retryDocumentRequest,
  uploadDocument as uploadDocumentRequest,
} from "../api/documentsApi.js";

export function useDocument() {
  const [document, setDocument] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef(null);

  const refresh = useCallback(async (id) => {
    const updated = await getDocument(id);
    setDocument(updated);
    window.sessionStorage.setItem("activeDocumentId", id);
    return updated;
  }, []);

  useEffect(() => {
    const savedId = window.sessionStorage.getItem("activeDocumentId");
    if (!savedId) return;
    getDocument(savedId).then((restored) => {
      setDocument(restored);
    }).catch((requestError) => {
      if (requestError?.response?.status === 404) {
        window.sessionStorage.removeItem("activeDocumentId");
      } else {
        setError("Could not restore the active document. Refresh to try again.");
      }
    });
  }, []);

  useEffect(() => {
    if (!document || document.status !== "processing") return undefined;
    timer.current = window.setTimeout(async () => {
      try {
        await refresh(document.id);
      } catch (requestError) {
        setError(requestError?.response?.status === 404 ? "This document is no longer available in this guest session." : "Couldn't check processing status. Please retry.");
      }
    }, 1400);
    return () => window.clearTimeout(timer.current);
  }, [document, refresh]);

  const upload = useCallback(async (file) => {
    setBusy(true);
    setError("");
    try {
      const { id } = await uploadDocumentRequest(file);
      await refresh(id);
    } catch (requestError) {
      setError(requestError?.response?.data?.error?.message ?? "Upload failed. Check the file and try again.");
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const retry = useCallback(async () => {
    if (!document) return;
    setError("");
    setBusy(true);
    try {
      await retryDocumentRequest(document.id);
      await refresh(document.id);
    } catch (requestError) {
      setError(requestError?.response?.data?.error?.message ?? "Could not retry processing.");
    } finally {
      setBusy(false);
    }
  }, [document, refresh]);

  const remove = useCallback(async () => {
    if (!document) return;
    setBusy(true);
    setError("");
    try {
      await deleteDocumentRequest(document.id);
      window.sessionStorage.removeItem("activeDocumentId");
      setDocument(null);
    } catch (requestError) {
      setError(requestError?.response?.data?.error?.message ?? "Could not delete this document.");
    } finally {
      setBusy(false);
    }
  }, [document]);

  return { document, setDocument, busy, error, setError, upload, retry, remove };
}
