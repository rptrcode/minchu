/**
 * Thin API client for the Local Image Viewer FastAPI backend.
 */
const API = (() => {
  async function request(url, options = {}) {
    const resp = await fetch(url, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.detail || `Request failed (${resp.status})`);
    }
    return data;
  }

  return {
    getConfig: () => request("/api/config"),
    updateConfig: (payload) =>
      request("/api/config", { method: "POST", body: JSON.stringify(payload) }),
    rescan: () => request("/api/scan", { method: "POST" }),
    openFolder: (folder = "") =>
      request("/api/folders/open", {
        method: "POST",
        body: JSON.stringify({ folder }),
      }),

    listImages: (params = {}) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== null && v !== undefined && v !== "") {
          qs.set(k, String(v));
        }
      }
      return request(`/api/images?${qs.toString()}`);
    },

    thumbUrl: (id) => `/api/images/${id}/thumb`,
    fileUrl: (id) => `/api/images/${id}/file`,

    markDelete: (id, marked) =>
      request(`/api/images/${id}/mark-delete`, {
        method: "POST",
        body: JSON.stringify({ marked }),
      }),

    applyDelete: (mode, imageIds = null) =>
      request("/api/images/apply-delete", {
        method: "POST",
        body: JSON.stringify({ mode, image_ids: imageIds }),
      }),

    moveByTag: (targetBaseDir, items) =>
      request("/api/images/move-by-tag", {
        method: "POST",
        body: JSON.stringify({ target_base_dir: targetBaseDir, items }),
      }),

    listTags: () => request("/api/tags"),
    createTag: (name, color = null, shortcutKey = null) =>
      request("/api/tags", {
        method: "POST",
        body: JSON.stringify({ name, color, shortcut_key: shortcutKey }),
      }),
    updateTag: (tagId, payload) =>
      request(`/api/tags/${tagId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteTag: (tagId) => request(`/api/tags/${tagId}`, { method: "DELETE" }),

    attachTag: (imageId, { tagId = null, tagName = null } = {}) =>
      request(`/api/images/${imageId}/tags`, {
        method: "POST",
        body: JSON.stringify({ tag_id: tagId, tag_name: tagName }),
      }),

    detachTag: (imageId, tagId) =>
      request(`/api/images/${imageId}/tags/${tagId}`, { method: "DELETE" }),
  };
})();
