
const API_BASE_URL = "http://localhost:8001/api/applications/";

export async function getApplications(token) {
  const response = await fetch(API_BASE_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error("Unable to fetch applications");
  }

  return response.json();
}

export async function getApplicationHistory(id, token) {
  const response = await fetch(`${API_BASE_URL}${id}/history/`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error("Unable to fetch application history");
  }

  return response.json();
}
