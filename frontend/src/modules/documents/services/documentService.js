
const API_BASE_URL = "/api/documents/";

/**
 * Parse the API response and handle errors.
 */
async function handleResponse(response) {
  const contentType = response.headers.get("content-type");

  let data;

  if (contentType?.includes("application/json")) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const message =
      typeof data === "object"
        ? data.detail || JSON.stringify(data)
        : data || "Something went wrong.";

    throw new Error(message);
  }

  return data;
}

/**
 * Retrieve a CSRF token from Django.
 */
async function getCsrfToken() {
  const response = await fetch(`${API_BASE_URL}csrf/`, {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "application/json",
    },
  });

  const data = await handleResponse(response);

  return data.csrfToken;
}

/**
 * Retrieve all accessible documents.
 */
export async function getDocuments() {
  const response = await fetch(API_BASE_URL, {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "application/json",
    },
  });

  return handleResponse(response);
}

/**
 * Retrieve a particular document.
 */
export async function getDocumentById(id) {
  const response = await fetch(`${API_BASE_URL}${id}/`, {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "application/json",
    },
  });

  return handleResponse(response);
}

/**
 * Upload a new document.
 */
export async function uploadDocument(formData) {
  const csrfToken = await getCsrfToken();

  const response = await fetch(API_BASE_URL, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRFToken": csrfToken,
    },
    body: formData,
  });

  return handleResponse(response);
}

/**
 * Update document verification status and review comments.
 */
export async function verifyDocument(id, verificationData) {
  const csrfToken = await getCsrfToken();

  const response = await fetch(
    `${API_BASE_URL}${id}/verification/`,
    {
      method: "PATCH",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-CSRFToken": csrfToken,
      },
      body: JSON.stringify(verificationData),
    }
  );

  return handleResponse(response);
}
