import axios from "axios";

const apiBaseUrl = (import.meta.env.PROD ? "/api" : import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

const http = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
});

export function getDocument(id) {
  return http.get(`/documents/${id}`).then(({ data }) => data);
}

export function uploadDocument(file) {
  const body = new FormData();
  body.append("file", file);
  return http.post("/documents", body).then(({ data }) => data);
}

export function retryDocument(id) {
  return http.post(`/documents/${id}/retry`).then(({ data }) => data);
}

export function saveReview(id, review) {
  return http.patch(`/documents/${id}/review`, review).then(({ data }) => data);
}

export function downloadReviewedDetails(id, format) {
  const formatQuery = format ? `?format=${encodeURIComponent(format)}` : "";
  return http.get(`/documents/${id}/review/download${formatQuery}`, { responseType: "blob" });
}

export function askDocument(id, question) {
  return http.post(`/documents/${id}/chat`, { question }).then(({ data }) => data);
}

export function deleteDocument(id) {
  return http.delete(`/documents/${id}`);
}

export function documentFileUrl(id) {
  return `${http.defaults.baseURL}/documents/${id}/file`;
}

export function getErrorMessage(error) {
  return error?.response?.data?.error?.message ?? error?.message ?? "Something went wrong.";
}
