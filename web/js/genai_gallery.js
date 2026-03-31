import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

// ---------------------------------------------------------------------------
// Server list helpers
// ---------------------------------------------------------------------------

// Module-level cache so nodes can resolve name → {host, api_key} synchronously
let _serversCache = [];

async function fetchServers() {
    try {
        const res = await fetch("/genai_gallery/servers");
        if (res.ok) {
            _serversCache = await res.json();
            return _serversCache;
        }
    } catch (e) {
        console.error("GenAI Gallery: could not fetch servers", e);
    }
    return _serversCache;
}

async function saveServers(servers) {
    await fetch("/genai_gallery/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(servers),
    });
    _serversCache = servers;
}

function resolveServer(name) {
    return _serversCache.find(s => s.name === name) ?? { host: name, api_key: "" };
}

function authedFetch(url, server, options = {}) {
    const headers = { ...(options.headers ?? {}) };
    if (server?.api_key) headers["Authorization"] = `Bearer ${server.api_key}`;
    return fetch(url, { ...options, headers });
}

// ---------------------------------------------------------------------------
// Settings dialog
// ---------------------------------------------------------------------------

const CSS = `
.genai-gallery-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,0.65);
    display: flex; align-items: center; justify-content: center;
    z-index: 9999; backdrop-filter: blur(4px);
}
.genai-gallery-panel {
    background: #16162a; border: 1px solid #2e2e4a; border-radius: 14px;
    padding: 28px; width: 560px; max-width: 95vw; max-height: 90vh;
    display: flex; flex-direction: column; gap: 18px;
    box-shadow: 0 24px 64px rgba(0,0,0,0.7);
    font-family: 'Segoe UI', system-ui, sans-serif; color: #e0e0e0;
    overflow: hidden;
}
.genai-gallery-panel h2 {
    margin: 0; font-size: 15px; font-weight: 700; color: #fff; flex: 1;
}
.genai-gallery-header { display: flex; align-items: center; gap: 10px; }
.genai-gallery-close-btn {
    background: none; border: none; color: #666; font-size: 18px;
    cursor: pointer; line-height: 1; padding: 0 4px; transition: color 0.15s;
}
.genai-gallery-close-btn:hover { color: #fff; }
.genai-gallery-server-list {
    display: flex; flex-direction: column; gap: 6px;
    overflow-y: auto; flex: 1; min-height: 0;
}
.genai-gallery-server-row {
    display: grid; grid-template-columns: 1fr 1.4fr 1.2fr auto;
    gap: 8px; align-items: center;
    background: #0d0d1a; border: 1px solid #2a2a40;
    border-radius: 8px; padding: 10px 12px;
}
.genai-gallery-server-row span {
    font-size: 12px; color: #ccc; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap;
}
.genai-gallery-server-row .label { color: #e0e0e0; font-weight: 600; }
.genai-gallery-server-row .key { color: #888; font-style: italic; }
.genai-gallery-remove-btn {
    background: none; border: none; color: #555; font-size: 14px;
    cursor: pointer; transition: color 0.15s; line-height: 1; justify-self: end;
}
.genai-gallery-remove-btn:hover { color: #e05c5c; }
.genai-gallery-col-headers {
    display: grid; grid-template-columns: 1fr 1.4fr 1.2fr auto;
    gap: 8px; padding: 0 12px;
}
.genai-gallery-col-headers span { font-size: 11px; color: #555; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
.genai-gallery-divider { border: none; border-top: 1px solid #2a2a40; margin: 0; }
.genai-gallery-add-section { display: flex; flex-direction: column; gap: 10px; }
.genai-gallery-add-section label { font-size: 12px; color: #888; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
.genai-gallery-add-row { display: grid; grid-template-columns: 1fr 1.4fr 1.2fr auto; gap: 8px; align-items: end; }
.genai-gallery-input {
    background: #0d0d1a; border: 1px solid #333; border-radius: 6px;
    color: #e0e0e0; padding: 7px 10px; font-size: 13px; outline: none;
    transition: border-color 0.15s; width: 100%; box-sizing: border-box;
}
.genai-gallery-input:focus { border-color: #7c6af7; }
.genai-gallery-input::placeholder { color: #444; }
.genai-gallery-btn {
    border: none; border-radius: 6px; color: #fff; padding: 7px 14px;
    font-size: 13px; font-weight: 600; cursor: pointer; transition: opacity 0.15s;
    white-space: nowrap;
}
.genai-gallery-btn:hover { opacity: 0.8; }
.genai-gallery-btn-primary { background: linear-gradient(135deg, #7c6af7, #5b4fcf); }
.genai-gallery-btn-secondary { background: #2a2a3e; }
.genai-gallery-footer { display: flex; justify-content: flex-end; gap: 10px; }
.genai-gallery-empty { color: #555; font-size: 13px; text-align: center; padding: 20px 0; }
`;

function injectStyles() {
    if (document.getElementById("genai-gallery-styles")) return;
    const style = document.createElement("style");
    style.id = "genai-gallery-styles";
    style.textContent = CSS;
    document.head.appendChild(style);
}

function buildDialog() {
    injectStyles();

    const overlay = document.createElement("div");
    overlay.className = "genai-gallery-overlay";

    const panel = document.createElement("div");
    panel.className = "genai-gallery-panel";

    // Header
    const header = document.createElement("div");
    header.className = "genai-gallery-header";
    const title = document.createElement("h2");
    title.textContent = "GenAI Gallery — Servers";
    const closeBtn = document.createElement("button");
    closeBtn.className = "genai-gallery-close-btn";
    closeBtn.textContent = "✕";
    header.append(title, closeBtn);

    // Column headers
    const colHeaders = document.createElement("div");
    colHeaders.className = "genai-gallery-col-headers";
    ["Name", "Host", "API Key", ""].forEach(text => {
        const s = document.createElement("span");
        s.textContent = text;
        colHeaders.appendChild(s);
    });

    // Server list
    const listContainer = document.createElement("div");
    listContainer.className = "genai-gallery-server-list";

    const divider = document.createElement("hr");
    divider.className = "genai-gallery-divider";

    // Add new server section
    const addSection = document.createElement("div");
    addSection.className = "genai-gallery-add-section";
    const addLabel = document.createElement("label");
    addLabel.textContent = "Add Server";

    const addRow = document.createElement("div");
    addRow.className = "genai-gallery-add-row";

    const nameInput = document.createElement("input");
    nameInput.className = "genai-gallery-input";
    nameInput.placeholder = "My Server";
    nameInput.type = "text";

    const hostInput = document.createElement("input");
    hostInput.className = "genai-gallery-input";
    hostInput.placeholder = "http://localhost:8000";
    hostInput.type = "text";

    const keyInput = document.createElement("input");
    keyInput.className = "genai-gallery-input";
    keyInput.placeholder = "sk-… (optional)";
    keyInput.type = "password";

    const addBtn = document.createElement("button");
    addBtn.className = "genai-gallery-btn genai-gallery-btn-primary";
    addBtn.textContent = "Add";

    addRow.append(nameInput, hostInput, keyInput, addBtn);
    addSection.append(addLabel, addRow);

    // Footer
    const footer = document.createElement("div");
    footer.className = "genai-gallery-footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "genai-gallery-btn genai-gallery-btn-secondary";
    cancelBtn.textContent = "Cancel";
    const saveBtn = document.createElement("button");
    saveBtn.className = "genai-gallery-btn genai-gallery-btn-primary";
    saveBtn.textContent = "Save";
    footer.append(cancelBtn, saveBtn);

    panel.append(header, colHeaders, listContainer, divider, addSection, footer);
    overlay.appendChild(panel);

    // State
    let servers = [];

    function renderList() {
        listContainer.innerHTML = "";
        if (servers.length === 0) {
            const empty = document.createElement("div");
            empty.className = "genai-gallery-empty";
            empty.textContent = "No servers configured.";
            listContainer.appendChild(empty);
            return;
        }
        servers.forEach((srv, idx) => {
            const row = document.createElement("div");
            row.className = "genai-gallery-server-row";

            const nameSpan = document.createElement("span");
            nameSpan.className = "label";
            nameSpan.textContent = srv.name;
            nameSpan.title = srv.name;

            const hostSpan = document.createElement("span");
            hostSpan.textContent = srv.host;
            hostSpan.title = srv.host;

            const keySpan = document.createElement("span");
            keySpan.className = "key";
            keySpan.textContent = srv.api_key ? "••••••••" : "(no key)";

            const removeBtn = document.createElement("button");
            removeBtn.className = "genai-gallery-remove-btn";
            removeBtn.textContent = "✕";
            removeBtn.title = "Remove";
            removeBtn.onclick = () => {
                servers.splice(idx, 1);
                renderList();
            };

            row.append(nameSpan, hostSpan, keySpan, removeBtn);
            listContainer.appendChild(row);
        });
    }

    addBtn.onclick = () => {
        const name = nameInput.value.trim();
        const host = hostInput.value.trim();
        const api_key = keyInput.value.trim();
        if (!name || !host) return;
        if (servers.some(s => s.name === name)) {
            nameInput.style.borderColor = "#e05c5c";
            setTimeout(() => (nameInput.style.borderColor = ""), 1200);
            return;
        }
        servers.push({ name, host, api_key });
        nameInput.value = "";
        hostInput.value = "";
        keyInput.value = "";
        renderList();
    };

    [nameInput, hostInput, keyInput].forEach(input => {
        input.onkeydown = (e) => { if (e.key === "Enter") addBtn.click(); };
    });

    const dismiss = () => overlay.remove();
    closeBtn.onclick = cancelBtn.onclick = dismiss;
    overlay.onclick = (e) => { if (e.target === overlay) dismiss(); };

    saveBtn.onclick = async () => {
        saveBtn.textContent = "Saving…";
        saveBtn.disabled = true;
        await saveServers(servers);
        dismiss();
    };

    return { overlay, setServers: (list) => { servers = list.map(s => ({ ...s })); renderList(); } };
}

async function openServerManager() {
    const { overlay, setServers } = buildDialog();
    document.body.appendChild(overlay);
    const servers = await fetchServers();
    setServers(servers);
}

// ---------------------------------------------------------------------------
// Settings entry
// ---------------------------------------------------------------------------

function setupSettings() {
    app.ui.settings.addSetting({
        id: "GenAIGallery.Servers",
        name: "GenAI Gallery: Manage Servers",
        defaultValue: null,
        type: (_name, _setter, _value) => {
            injectStyles();
            const btn = document.createElement("button");
            btn.textContent = "Manage Servers…";
            btn.className = "genai-gallery-btn genai-gallery-btn-primary";
            btn.onclick = openServerManager;
            return btn;
        },
    });
}

// ---------------------------------------------------------------------------
// Refresh server combo on node creation
// ---------------------------------------------------------------------------

async function refreshServerCombo(node, widgetName = "server") {
    const widget = node.widgets?.find(w => w.name === widgetName);
    if (!widget) return;
    const servers = await fetchServers();
    const names = servers.map(s => s.name);
    widget.options.values = names;
    if (!names.includes(widget.value)) {
        widget.value = names[0] ?? "";
    }
    app.graph?.setDirtyCanvas(true, true);
}

// ---------------------------------------------------------------------------
// Extension registration
// ---------------------------------------------------------------------------

app.registerExtension({
    name: "GenAIGallery.Integration",

    setup() {
        setupSettings();
        // Warm the cache early
        fetchServers();
    },

    async beforeRegisterNodeDef(nodeType, nodeData, app) {

        // -- SaveToGenAI --
        if (nodeData.name === "SaveToGenAIGallery") {
            const onNodeCreated = nodeType.prototype.onNodeCreated;
            nodeType.prototype.onNodeCreated = function () {
                if (onNodeCreated) onNodeCreated.apply(this, arguments);
                refreshServerCombo(this);
            };

            const onExecuted = nodeType.prototype.onExecuted;
            nodeType.prototype.onExecuted = function (message) {
                if (onExecuted) onExecuted.apply(this, arguments);

                if (message?.genai_previews?.length > 0) {
                    const loadImage = (url) => new Promise((resolve) => {
                        const img = new Image();
                        img.onload = () => resolve(img);
                        img.onerror = () => resolve(null);
                        img.src = url;
                    });

                    Promise.all(message.genai_previews.map(p => loadImage(p.filename))).then(loadedImages => {
                        const validImages = loadedImages.filter(img => img !== null);

                        let galleryWidget = this.widgets?.find(w => w.name === "genai_gallery");

                        if (!galleryWidget) {
                            galleryWidget = {
                                name: "genai_gallery",
                                type: "converted-widget",
                                value: validImages,
                                options: { serialized: false },

                                draw: function (ctx, node, widgetWidth, y) {
                                    if (!this.value?.length) return;

                                    const images = this.value;
                                    const cols = 2;
                                    const gap = 10;
                                    const availableWidth = widgetWidth - (gap * (cols - 1));
                                    const cellFormat = availableWidth / cols;

                                    images.forEach((img, index) => {
                                        const colIndex = index % cols;
                                        const rowIndex = Math.floor(index / cols);
                                        const drawX = 10 + (colIndex * (cellFormat + gap));
                                        const drawY = y + (rowIndex * (cellFormat + gap));

                                        const ratio = img.naturalWidth / img.naturalHeight;
                                        let destW = cellFormat;
                                        let destH = cellFormat / ratio;
                                        if (destH > cellFormat) { destH = cellFormat; destW = cellFormat * ratio; }

                                        const centerX = drawX + (cellFormat - destW) / 2;
                                        const centerY = drawY + (cellFormat - destH) / 2;
                                        ctx.drawImage(img, centerX, centerY, destW, destH);
                                        ctx.strokeStyle = "#333";
                                        ctx.strokeRect(drawX, drawY, cellFormat, cellFormat);
                                    });
                                },
                            };

                            if (!this.widgets) this.widgets = [];
                            this.widgets.push(galleryWidget);
                        } else {
                            galleryWidget.value = validImages;
                        }

                        this.setDirtyCanvas(true, true);
                    });
                }
            };
        }

        // -- LoadFromGenAI --
        if (nodeData.name === "LoadFromGenAIGallery") {
            const onNodeCreated = nodeType.prototype.onNodeCreated;
            nodeType.prototype.onNodeCreated = function () {
                if (onNodeCreated) onNodeCreated.apply(this, arguments);

                const node = this;
                const getWidget = (name) => node.widgets.find(w => w.name === name);

                this.currentPage = 1;
                this.totalPages = 1;

                const updateSelection = (path) => {
                    const targetWidget = node.widgets.find(w => w.name === "selected_image");
                    if (targetWidget) targetWidget.value = path;

                    const gallery = node.widgets.find(w => w.name === "results_gallery");
                    if (gallery?.value) gallery.value.selected = path;

                    const combo = node.widgets.find(w => w.name === "Select Image");
                    if (combo && combo.value !== path) combo.value = path;

                    app.graph.setDirtyCanvas(true, true);
                };

                const performSearch = async (page) => {
                    const serverWidget = getWidget("server");
                    const queryWidget = getWidget("search_query");
                    const pageWidget = getWidget("page_info");

                    if (!serverWidget) return;

                    // Resolve server name → host + api_key
                    const srv = resolveServer(serverWidget.value);
                    const query = queryWidget ? queryWidget.value : "";
                    const baseAddr = srv.host.replace(/\/$/, "");

                    const limit = 12;
                    const apiUrl = `${baseAddr}/api/browse?q=${encodeURIComponent(query)}&page=${page}&limit=${limit}&sort=desc`;

                    if (pageWidget) pageWidget.value = "Loading...";
                    app.graph.setDirtyCanvas(true, true);

                    let res
                    try {
                        res = await authedFetch(apiUrl, srv)
                    } catch (err) {
                        console.error("GenAI Gallery Search Error:", err);
                        if (pageWidget) pageWidget.value = "Error";
                        app.graph.setDirtyCanvas(true, true);
                        return
                    }

                    if (!res.ok) {
                        if (pageWidget) pageWidget.value = 'Error: ' + res.statusText;
                        return
                    }

                    const data = await res.json()
                    node.currentPage = data.page;
                    node.totalPages = data.pages;
                    if (pageWidget) pageWidget.value = `Page ${node.currentPage} / ${node.totalPages}`;
                    updateGalleryWidget(node, data.images, srv);
                };

                this.addWidget("button", "Search", null, () => {
                    this.currentPage = 1;
                    performSearch(1);
                });

                this.addWidget("text", "page_info", "Ready", () => { }, { serialized: false });

                this.addWidget("button", "Prev Page", null, () => {
                    if (this.currentPage > 1) performSearch(this.currentPage - 1);
                });

                this.addWidget("button", "Next Page", null, () => {
                    if (this.currentPage < this.totalPages) performSearch(this.currentPage + 1);
                });

                this.addWidget("combo", "Select Image", "", (value) => {
                    updateSelection(value);
                }, { values: [] });

                refreshServerCombo(this);
            };

            function updateGalleryWidget(node, imagesData, srv) {
                const combo = node.widgets.find(w => w.name === "Select Image");
                if (combo) {
                    combo.options.values = imagesData.map(d => d.path.split('?')[0]);
                    if (combo.value && !combo.options.values.includes(combo.value)) {
                        combo.value = "";
                    }
                }

                const baseAddr = srv.host.replace(/\/$/, "");

                const loadImage = (path) => new Promise((resolve) => {
                    const url = `${baseAddr}${path}`;
                    const img = new Image();
                    img.onload = () => resolve({ img, path });
                    img.onerror = () => resolve(null);
                    img.src = url;
                });

                Promise.all(imagesData.map(d => loadImage(d.path))).then(loaded => {
                    const validItems = loaded.filter(x => x !== null);

                    let galleryWidget = node.widgets.find(w => w.name === "results_gallery");

                    if (!galleryWidget) {
                        galleryWidget = {
                            name: "results_gallery",
                            type: "genaigallery_selector",
                            value: { items: validItems, selected: null },
                            options: { serialized: false },

                            draw: function (ctx, node, widgetWidth, y) {
                                this.last_y = y;
                                if (!this.value?.items?.length) return;

                                const items = this.value.items;
                                const cols = 3;
                                const gap = 5;
                                const width = widgetWidth - 20;
                                const cellFormat = (width - ((cols - 1) * gap)) / cols;

                                items.forEach((item, index) => {
                                    const col = index % cols;
                                    const row = Math.floor(index / cols);
                                    const drawX = 10 + (col * (cellFormat + gap));
                                    const drawY = y + (row * (cellFormat + gap));

                                    if (this.value.selected === item.path.split('?')[0]) {
                                        ctx.lineWidth = 3;
                                        ctx.strokeStyle = "#7c6af7";
                                        ctx.strokeRect(drawX - 2, drawY - 2, cellFormat + 4, cellFormat + 4);
                                    }

                                    const img = item.img;
                                    if (img) {
                                        const ratio = img.naturalWidth / img.naturalHeight;
                                        let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
                                        if (ratio > 1) { sw = sh; sx = (img.naturalWidth - sw) / 2; }
                                        else { sh = sw; sy = (img.naturalHeight - sh) / 2; }
                                        ctx.drawImage(img, sx, sy, sw, sh, drawX, drawY, cellFormat, cellFormat);
                                    }
                                });

                                const rows = Math.ceil(items.length / cols);
                                this.last_h = rows * (cellFormat + gap);
                            },
                        };
                        node.widgets.push(galleryWidget);
                    } else {
                        galleryWidget.value.items = validItems;
                    }

                    if (combo?.value) {
                        galleryWidget.value.selected = combo.value;
                    }

                    app.graph.setDirtyCanvas(true, true);
                });
            }

            const onMouseDown = nodeType.prototype.onMouseDown;
            nodeType.prototype.onMouseDown = function (event, pos, graphCanvas) {
                const widget = this.widgets?.find(w => w.name === "results_gallery");
                if (widget?.value?.items && widget.last_y) {
                    const x = pos[0];
                    const y = pos[1];

                    if (y >= widget.last_y && y <= widget.last_y + widget.last_h) {
                        const cols = 3;
                        const gap = 5;
                        const width = this.size[0] - 20;
                        const cellFormat = (width - ((cols - 1) * gap)) / cols;

                        const col = Math.floor((x - 10) / (cellFormat + gap));
                        const row = Math.floor((y - widget.last_y) / (cellFormat + gap));

                        if (col >= 0 && col < cols && row >= 0) {
                            const index = row * cols + col;
                            if (index < widget.value.items.length) {
                                const selectedItem = widget.value.items[index];
                                const selectedItemPath = selectedItem.path.split('?')[0]
                                widget.value.selected = selectedItemPath;

                                const targetWidget = this.widgets.find(w => w.name === "selected_image");
                                if (targetWidget) targetWidget.value = selectedItemPath;

                                const combo = this.widgets.find(w => w.name === "Select Image");
                                if (combo) combo.value = selectedItemPath;

                                app.graph.setDirtyCanvas(true, true);
                                return true;
                            }
                        }
                    }
                }
                if (onMouseDown) return onMouseDown.apply(this, arguments);
            };
        }
    }
});
